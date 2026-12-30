begin;
create table public.brand_url_price (
  singleton boolean primary key default true check (singleton),
  annual integer check (annual between 100 and 10000000),
  biennial integer check (biennial between 100 and 10000000)
);
insert into public.brand_url_price default values;

create table public.brand_orders (
  order_id text primary key,
  user_id bigint not null references public.users(id) on delete cascade,
  years integer not null check (years in (1,2)),
  quantity integer not null check (quantity > 0),
  used integer not null default 0 check (used between 0 and quantity),
  paise integer not null check (paise >= 100),
  payment_id text unique,
  created_at timestamptz not null default now()
);
create index brand_orders_owner on public.brand_orders(user_id,created_at desc);
create unique index brand_pending on public.brand_orders(user_id,years,quantity,paise) where payment_id is null;

create table public.brand_urls (
  name text primary key check (name ~ '^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$'
    and name not like 'xn--%' and name not in ('api','dashboard','profile','admin','login','support','www','webhooks','checkout','assets','mail','app','cdn','auth','staging','dev')),
  user_id bigint not null references public.users(id) on delete cascade,
  page_id bigint not null,
  expires_at timestamptz not null
);
create index brand_urls_owner on public.brand_urls(user_id);
alter table public.brand_urls enable row level security;
alter table public.brand_orders enable row level security;
alter table public.brand_url_price enable row level security;
revoke all on public.brand_urls, public.brand_orders, public.brand_url_price from public, anon, authenticated, service_role;
grant select on public.brand_urls to service_role;
grant select, insert, update(payment_id) on public.brand_orders to service_role;
grant select, update(annual,biennial) on public.brand_url_price to service_role;

-- Lock the paid balance and apply one activation or renewal in the same transaction.
create function public.use_brand_credit(owner_id bigint, purchase_id text, label text, target_id bigint, renewal boolean)
returns void language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare term interval;
begin
  update public.brand_orders set used = used + 1 where order_id = purchase_id
    and user_id = owner_id and payment_id is not null and used < quantity
    returning make_interval(years => years) into term;
  if not found then raise exception 'No paid credit'; end if;
  if renewal then
    update public.brand_urls set expires_at = greatest(now(),expires_at) + term
      where name = label and user_id = owner_id;
    if not found then raise exception 'Unknown subdomain'; end if;
  else
    if not exists (select 1 from public.pages where id = target_id and user_id = owner_id
      and is_published and status = 'active' and deleted_at is null) then
      raise exception 'Choose your own published page';
    end if;
    insert into public.brand_urls(name,user_id,page_id,expires_at)
      values(label,owner_id,target_id,now()+term);
  end if;
end $$;
revoke all on function public.use_brand_credit(bigint,text,text,bigint,boolean) from public,anon,authenticated;
grant execute on function public.use_brand_credit(bigint,text,text,bigint,boolean) to service_role;
commit;
