begin;
drop policy if exists "public read of products on visible pages" on public.products;
create table public.product_masters(
 id bigint primary key, user_id bigint not null, link text, revision int not null default 0,
 status text not null default 'unchecked', results jsonb not null default '[]',
 checked_at timestamptz, success_at timestamptz, failures int not null default 0,
 due timestamptz, manual boolean default false, lease uuid, expires timestamptz,
 alert_open boolean default false, notified_at timestamptz,
 unique(id,user_id)
);
insert into public.product_masters(id,user_id,link)
 select id,user_id,link from public.products;
alter table public.products add column master_id bigint, add column link_revision integer not null default 0;
update public.products set master_id=id;
alter table public.products alter column master_id set not null,
 add foreign key(master_id,user_id) references public.product_masters(id,user_id);
create unique index product_placement on public.products(master_id,page_id);
create table public.link_events(
 id bigint generated always as identity primary key, master_id bigint, user_id bigint,
 happened timestamptz default now(), source text, previous text, replacement text,
 affected integer, status text, results jsonb,
 foreign key(master_id,user_id) references public.product_masters(id,user_id)
);
insert into link_events(master_id,user_id,source,status,happened,results)
 select id,user_id,'legacy',health_status,last_checked_at,jsonb_build_object('code',last_http_code)
 from products where last_checked_at is not null;
create index link_history on public.link_events(user_id,master_id,id desc);
create table public.link_preferences(user_id bigint primary key, alerts boolean default true,
 warnings boolean default false, recovery boolean default false, digest text default 'immediate'
 check(digest in ('immediate','daily','weekly')));
create table public.link_mail(id bigint generated always as identity primary key,
 master_id bigint references public.product_masters, revision int, kind text, result jsonb,
 detected timestamptz default now(), due timestamptz default now(), attempts int default 0, sent timestamptz, receipt text);
alter table public.link_mail enable row level security;
alter table public.link_preferences enable row level security;
alter table public.product_masters enable row level security;
alter table public.link_events enable row level security;
create policy own_preferences on public.link_preferences for all to authenticated using(user_id=public.current_app_user_id()) with check(user_id=public.current_app_user_id());
create policy own_master on public.product_masters for select to authenticated using(user_id=public.current_app_user_id());
create policy own_events on public.link_events for select to authenticated using(user_id=public.current_app_user_id());
alter table public.subscription_plan_features add column link_rules jsonb not null default '{}';

-- Existing product rows retain analytics, placement and a read-compatible projection.
create function public.guard_placement() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare m product_masters;
begin
 if tg_op='INSERT' and current_app_user_id() is distinct from new.user_id and current_setting('role',true) in ('authenticated','anon') then raise exception 'Invalid owner'; end if;
 if new.page_id is not null and not exists(select from pages where id=new.page_id and user_id=new.user_id) then raise exception 'Invalid placement'; end if;
 if tg_op='UPDATE' and (old.user_id<>new.user_id or old.id<>new.id or old.master_id<>new.master_id) then raise exception 'Immutable placement'; end if;
 if new.master_id is null and tg_op='INSERT' then
   new.master_id:=new.id;
   insert into product_masters(id,user_id,link,due) values(new.id,new.user_id,new.link,now());
 end if;
 select * into strict m from product_masters where id=new.master_id and user_id=new.user_id for share;
 if tg_op='UPDATE' and new.link is distinct from old.link and new.link is distinct from m.link then raise exception 'Update the shared destination'; end if;
 new.link:=m.link;
 new.link_revision:=m.revision;
 return new;
end $$;
create trigger guard_placement before insert or update of id,user_id,page_id,master_id,link,link_revision on public.products for each row execute function public.guard_placement();

create function public.attach_product(source_id bigint,target_id bigint) returns bigint language plpgsql security definer set search_path=public,pg_temp as $$
declare uid bigint:=current_app_user_id(); placed bigint;
begin
 insert into products(user_id,page_id,master_id,title,link,image_path,description,starting_price,currency_code,currency_symbol,
 serial_number,action_text,store_platform,show_price,primary_country_id,primary_country_name,health_status,last_checked_at,last_http_code,clicks,created_at,updated_at)
 select uid,target_id,master_id,title,link,image_path,description,starting_price,currency_code,currency_symbol,
 next_serial_number('products',uid),action_text,store_platform,show_price,primary_country_id,primary_country_name,health_status,last_checked_at,last_http_code,0,now(),now()
 from products where id=source_id and user_id=uid and target_id is not null returning id into strict placed;
 return placed;
end $$;

-- Patch just records[0] in both snapshot formats, including concurrent publish writes.
create function public.sync_snapshot() returns trigger language plpgsql set search_path=public,pg_temp as $$
declare k text; items jsonb;
begin
 foreach k in array array['records','legacyRecords'] loop
 if jsonb_typeof(new.content_layout::jsonb#>array[k,'0'])='array' then
 select jsonb_agg(case when p.master_id::text=current_setting('app.replacement_master',true) then
 item||jsonb_build_object('title',p.title,'description',p.description,'image_path',p.image_path,'starting_price',p.starting_price,'link',p.link)
 when p.link_revision>0 then jsonb_set(item,'{link}',to_jsonb(p.link)) else item end order by ord)
 into items from jsonb_array_elements(new.content_layout::jsonb#>array[k,'0']) with ordinality t(item,ord)
 left join products p on p.id::text=item->>'id' and p.page_id=new.id and p.user_id=new.user_id;
 if items is not null then new.content_layout:=jsonb_set(new.content_layout::jsonb,array[k,'0'],items); end if;
 end if;
 end loop;
 return new;
end $$;
create trigger sync_snapshot before update of content_layout on public.pages for each row execute function public.sync_snapshot();

create function public.project_links() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 update products set link=new.link,health_status=case when new.status in ('healthy','redirected') then 'healthy'
 when new.status='broken' then 'broken' when new.status in ('unchecked','checking') then 'unchecked' else 'warning' end,
 last_checked_at=new.checked_at,last_http_code=(new.results->0->>'code')::int
 where master_id=new.id and user_id=new.user_id;
 if old.revision<>new.revision then
 update pages set content_layout=content_layout where user_id=new.user_id and id in (select page_id from products where master_id=new.id);
 end if;
 return new;
end $$;
create trigger project_links after update of revision,status on public.product_masters for each row execute function public.project_links();

create function public.replace_links(mid bigint,expected int,dest text,origin text,owner_id bigint,metadata jsonb default null,placement jsonb default null) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare m product_masters;
begin
 select * into strict m from product_masters where id=mid and user_id=owner_id and revision=expected for update;
 if jsonb_typeof(dest::jsonb) is distinct from 'array' or jsonb_array_length(dest::jsonb)=0 or exists(
 select from jsonb_array_elements_text(dest::jsonb) u where u is null or length(u)>4096 or u !~* '^https?://[a-z0-9.-]+\.[a-z]{2,}([/?#]|$)' or u ~ '[[:space:]]') then raise exception 'Invalid URL'; end if;
 if placement is not null then
   update products p set title=d.title,description=d.description,starting_price=d.starting_price,
   show_price=d.show_price,currency_code=d.currency_code,currency_symbol=d.currency_symbol,
   primary_country_id=d.primary_country_id,primary_country_name=d.primary_country_name,
   action_text=d.action_text,store_platform=d.store_platform,updated_at=now(),image_path=coalesce(d.image_path,p.image_path)
   from jsonb_populate_record(null::products,placement) d
   where p.id=d.id and p.master_id=mid and p.user_id=owner_id and origin='editor';
   if not found then raise exception 'Invalid editor placement'; end if;
 end if;
 if metadata is not null then
   if origin<>'similar' or exists(select from products where master_id=mid and currency_code is distinct from metadata->>'currency') then raise exception 'Invalid product replacement'; end if;
   update products set title=metadata->>'title',description=metadata->>'description',image_path=metadata->>'image',starting_price=(metadata->>'price')::numeric where master_id=mid;
   perform set_config('app.replacement_master',mid::text,true);
 end if;
 insert into link_events(master_id,user_id,source,previous,replacement,affected)
 select mid,m.user_id,origin,m.link,dest,count(distinct pr.page_id) from products pr join pages pg on pg.id=pr.page_id where pr.master_id=mid and pg.deleted_at is null;
 update product_masters set link=dest,manual=false,revision=revision+1,results='[]',status='unchecked',due=now(),checked_at=null,success_at=null,failures=0,lease=null,expires=null,alert_open=false,notified_at=null where id=mid;
end $$;
revoke all on function public.replace_links(bigint,int,text,text,bigint,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.replace_links(bigint,int,text,text,bigint,jsonb,jsonb) to service_role;
create view public.link_schedule with(security_invoker=true) as
 select m.*,coalesce(f.link_rules,'{}'::jsonb) ||
 case when extra.capacity>0 then jsonb_build_object('maximum',coalesce((f.link_rules->>'maximum')::int,0)+extra.capacity) else '{}'::jsonb end ||
 case when extra.discovery>0 then jsonb_build_object('smart',1,'discoveries',coalesce((f.link_rules->>'discoveries')::int,0)+extra.discovery) else '{}'::jsonb end rules,
 case when extra.capacity>0 then 'addon' else f.link_monitoring_level end level,
 not exists(select from system_settings where key in ('feature_health','access_'||p.id||'_health') and value='off') enabled,
 row_number() over(partition by m.user_id order by m.id) position_in_plan
 from product_masters m
 left join lateral(select plan from subscriptions where user_id=m.user_id and status='active'
 and (started_at is null or started_at<=current_date) and (expires_at is null or expires_at>=current_date)
 order by id desc limit 1) s on true
 left join subscription_plans p on p.slug=coalesce(s.plan,'starter')
 left join lateral(select max(capacity) filter(where code='link_monitoring') capacity,
 max(capacity) filter(where code='smart_recovery') discovery from premium_access(m.user_id) where usable and allowed) extra on true
 left join subscription_plan_features f on f.plan_id=p.id
 where exists(select from products pr join pages pg on pg.id=pr.page_id and pg.user_id=pr.user_id
 where pr.master_id=m.id and pg.deleted_at is null);
revoke all on public.link_schedule from anon,authenticated;
grant select on public.link_schedule to service_role;
grant select on public.product_masters,public.link_events to authenticated;
grant select,insert,update,delete on public.link_preferences to authenticated;
grant select on public.product_masters,public.link_events,public.link_preferences to service_role;
create function public.request_checks(mid bigint) returns int language plpgsql security definer set search_path=public,pg_temp as $$
declare uid bigint:=current_app_user_id(); remaining int; n int;
begin
 perform pg_advisory_xact_lock(uid);
 select (rules->>'manual')::int into remaining from link_schedule where user_id=uid and enabled limit 1;
 if not found then return 0; end if;
 remaining:=remaining-(select count(*) from link_events where user_id=uid and source='manual' and happened>=current_date);
 with queued as (
 update product_masters set due=now(),manual=true where user_id=uid and id in (
 select id from link_schedule where user_id=uid and enabled and not manual and (expires is null or expires<now())
 and ((mid is null and status not in ('healthy','redirected','unchecked','checking')) or id=mid)
 order by id limit greatest(coalesce(remaining,2147483647),0)) returning id)
 insert into link_events(master_id,user_id,source) select id,uid,'manual' from queued;
 get diagnostics n=row_count;
 return n;
end $$;
alter table public.link_preferences add column auto_exact boolean not null default false;
create function public.reserve_discovery(mid bigint,owner_id bigint,automatic boolean) returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
declare limits jsonb; used int; cost int; allowance int;
 billing_month date:=date_trunc('month',now() at time zone 'utc')::date;
begin
 perform pg_advisory_xact_lock(owner_id);
 select rules into limits from link_schedule where user_id=owner_id and id=mid and enabled and status='broken';
 if (limits->>'smart')::int is distinct from 1 then return false; end if;
 if automatic and ((limits->>'auto')::int is distinct from 1 or not exists(select from link_preferences where user_id=owner_id and auto_exact)) then return false; end if;
 select count(*) into used from link_events where user_id=owner_id and source='discovery' and happened>=current_date;
 if used>=coalesce((limits->>'discoveries')::int,0) or used>=coalesce((limits->>'api')::int,0) then return false; end if;
 cost:=coalesce((limits->>'credits')::int,0);
 if cost>0 then
 -- Use the shared credit ledger without consuming a Studio edit.
 allowance:=coalesce((public.owner_limits(owner_id)->>'ai_credits')::int,0);
 if cost>allowance then return false; end if;
 insert into public.studio_usage(user_id,period,credits) values(owner_id,billing_month,cost)
 on conflict(user_id,period) do update set credits=studio_usage.credits+excluded.credits
 where studio_usage.credits<=allowance-cost;
 if not found then return false; end if;
 end if;
 insert into link_events(master_id,user_id,source) values(mid,owner_id,'discovery');
 return true;
end $$;
revoke all on function public.reserve_discovery(bigint,bigint,boolean) from public,anon,authenticated;
grant execute on function public.reserve_discovery(bigint,bigint,boolean) to service_role;
commit;
