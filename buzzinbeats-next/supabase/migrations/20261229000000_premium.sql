begin;
create table public.premium_addons(
 code text primary key check(code ~ '^[a-z][a-z0-9_]{1,48}$'),
 name text not null, description text not null, icon text not null default 'language',
 price numeric(10,2) not null check(price>0), currency text not null default 'INR' check(currency ~ '^[A-Z]{3}$'),
 tax numeric(5,2) not null default 0 check(tax between 0 and 100),
 months int not null default 12 check(months between 1 and 120),
 enabled boolean not null default true, soon boolean not null default true,
 independent boolean not null default true, visible boolean not null default true,
 renewable boolean not null default true, position int not null default 0,
 quantity int not null default 1 check(quantity between 1 and 100),
 grace int not null default 0 check(grace between 0 and 365),
 eligible text[] not null default '{}', included text[] not null default '{}',
 limits jsonb not null default '{}', zone text, reserved text[] not null default '{admin,www,api,mail,app}',
 lock_name boolean not null default true, fallback boolean not null default true
);
insert into public.premium_addons(code,name,description,price,position,icon) values
('short','Personalized short domain','One address for your pages and direct links.',299,1,'alternate_email'),
('custom','Connect your own domain','Use a domain you already own.',599,2,'language');

create table public.premium_orders(
 id uuid primary key default gen_random_uuid(), user_id bigint not null references public.users,
 code text not null references public.premium_addons, amount bigint not null check(amount>0),
 currency text not null, tax_amount bigint not null, months int not null, item text not null,
 provider_order text unique, payment text unique, created_at timestamptz not null default now(),
 status text not null default 'pending' check(status in ('pending','failed','paid','refunded')),
 paid_at timestamptz, expires_at timestamptz
);
create unique index premium_checkout on public.premium_orders(user_id,code) where status='pending' or (status='failed' and provider_order is not null);
create table public.premium_grants(
 user_id bigint references public.users, code text references public.premium_addons, expires_at timestamptz not null,
 primary key(user_id,code)
);
create table public.creator_domains(
 host text primary key check(length(host)<=253 and host ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$'),
 user_id bigint not null references public.users, code text not null references public.premium_addons check(code in ('short','custom')),
 challenge uuid not null default gen_random_uuid(), state text not null default 'DNS configuration required'
 check(state in ('DNS configuration required','Verification pending','Verification failed','SSL provisioning','Connected','Suspended','Disconnected')),
 activated_at timestamptz, preferred boolean not null default false,
 check(not preferred or state='Connected')
);
create unique index preferred_address on public.creator_domains(user_id) where preferred;
create table public.page_domain_choices(page_id bigint primary key references public.pages on delete cascade,host text not null);
create table public.creator_addresses(username text primary key,user_id bigint unique not null references public.users);
create unique index normalized_address on public.creator_addresses(lower(username));

-- The API uses the server role only. No browser writes, including authenticated users.
do $$ declare t text; begin
 foreach t in array array['page_domain_choices','premium_addons','premium_orders','premium_grants','creator_domains','creator_addresses'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 execute format('grant select,insert,update,delete on public.%I to service_role',t);
 end loop;
end $$;
revoke delete on public.premium_addons from service_role;

create function public.premium_access(uid bigint)
returns table(code text,plan text,included boolean,paid_until timestamptz,granted_until timestamptz,capacity int,allowed boolean,usable boolean)
language sql stable set search_path=public as $$
 with account as (
 select coalesce((select s.plan from subscriptions s where user_id=uid and status='active'
 and (started_at is null or started_at::date<=current_date) and (expires_at is null or expires_at::date>=current_date)
 order by id desc limit 1),'free') as tier),
 rights as (
 select a.*,tier,tier=any(a.included) as bundled,
 (select max(o.expires_at) from premium_orders o where o.user_id=uid and o.code=a.code and status='paid') as paid,
 (select g.expires_at from premium_grants g where g.user_id=uid and g.code=a.code) as gift
 from premium_addons a cross join account)
 select r.code,tier::text,bundled,paid,gift,coalesce((limits->>tier)::int,quantity),
 independent and (cardinality(eligible)=0 or tier=any(eligible)),
 enabled and (bundled or coalesce(paid+make_interval(days=>grace)>now(),false) or coalesce(gift>now(),false))
 from rights r
$$;

-- Serialize checkout with capture and reject stale price or eligibility snapshots.
create function public.check_premium_order() returns trigger language plpgsql set search_path=public as $$
declare a premium_addons; r record; cents bigint;
begin
 perform pg_advisory_xact_lock(new.user_id);
 select * into strict a from premium_addons where code=new.code for share;
 select * into strict r from premium_access(new.user_id) where code=new.code;
 cents=round(a.price*100);
 if not a.enabled or not a.visible or a.soon or not r.allowed or r.included or r.capacity<=0 or r.granted_until>now()
 or (r.paid_until is not null and (not a.renewable or r.paid_until>now()+interval '30 days'))
 or new.currency<>a.currency or new.months<>a.months or new.tax_amount<>round(cents*a.tax/100)
 or new.amount<>cents+new.tax_amount then raise exception 'Checkout unavailable'; end if;
 return new;
end $$;
create trigger premium_order_check before insert on public.premium_orders for each row execute function public.check_premium_order();

create function public.premium_settle(oid text,pid text,total bigint,iso text,outcome text)
returns boolean language plpgsql set search_path=public as $$
declare o premium_orders; until_date timestamptz;
begin
 select * into o from premium_orders where provider_order=oid for update;
 if not found then return false; end if;
 if o.amount<>total or o.currency<>iso then raise exception 'Payment mismatch'; end if;
 if outcome='failed' then
 update premium_orders set status='failed' where id=o.id and status='pending';
 elsif outcome='paid' and o.status in ('pending','failed') then
 perform pg_advisory_xact_lock(o.user_id);
 select greatest(now(),max(expires_at)) into until_date from premium_orders where user_id=o.user_id and code=o.code and status='paid';
 update premium_orders set status='paid',payment=pid,paid_at=now(),expires_at=until_date+make_interval(months=>months) where id=o.id;
 end if;
 return true;
end $$;

create function public.domain_change(uid bigint,action text,address text,kind text)
returns void language plpgsql set search_path=public as $$
declare cap int;
begin
 perform pg_advisory_xact_lock(uid);
 if action='standard' then update creator_domains set preferred=false where user_id=uid; return; end if;
 if action='disconnect' then
 update creator_domains set preferred=false,state='Disconnected',challenge=gen_random_uuid()
 where user_id=uid and host=address and state<>'Suspended'; return;
 end if;
 select capacity into cap from premium_access(uid) where code=kind and usable;
 if cap is null or cap<1 then raise exception 'Not entitled'; end if;
 if action='primary' then
 update creator_domains set preferred=false where user_id=uid;
 update creator_domains set preferred=true where user_id=uid and host=address and code=kind and state='Connected';
 if not found then raise exception 'Unavailable'; end if;
 elsif action='connect' then
 if (select count(*) from creator_domains where user_id=uid and code=kind and state<>'Disconnected')>=cap then raise exception 'Limit reached'; end if;
 insert into creator_domains(host,user_id,code,state,activated_at)
 values(address,uid,kind,case when kind='short' then 'Connected' else 'DNS configuration required' end,case when kind='short' then now() end)
 on conflict(host) do update set state=excluded.state,activated_at=excluded.activated_at
 where creator_domains.user_id=uid and creator_domains.state='Disconnected' and creator_domains.code=kind;
 if not found then raise exception 'Reserved'; end if;
 end if;
end $$;
revoke all on function public.premium_access(bigint),public.premium_settle(text,text,bigint,text,text),public.domain_change(bigint,text,text,text) from public,anon,authenticated;
grant execute on function public.premium_access(bigint),public.premium_settle(text,text,bigint,text,text),public.domain_change(bigint,text,text,text) to service_role;
create function public.keep_short_address() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.creator_domains d join public.premium_addons a on a.code=d.code
 where d.user_id=old.id and d.code='short' and a.lock_name and d.state<>'Disconnected')
 and new.username is distinct from old.username then raise exception 'Disconnect your short address before changing username'; end if;
 return new;
end $$;
create trigger keep_short_address before update of username on public.users for each row execute function public.keep_short_address();
commit;
