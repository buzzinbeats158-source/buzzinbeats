begin;
create table public.brand_url_price (
  singleton boolean primary key default true check (singleton),
  paise integer check (paise between 100 and 10000000)
);
insert into public.brand_url_price default values;

create table public.brand_urls (
  user_id bigint primary key references public.users(id) on delete cascade,
  order_id text unique not null,
  paise integer not null check (paise between 100 and 10000000),
  payment_id text unique,
  name text unique check (name ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'
    and name not in ('api','dashboard','profile','admin','login','support','www','webhooks','checkout','assets','favicon')),
  page_id bigint,
  created_at timestamptz not null default now(),
  check ((name is null) = (page_id is null)),
  check (name is null or payment_id is not null)
);
alter table public.brand_urls enable row level security;
alter table public.brand_url_price enable row level security;
revoke all on public.brand_urls, public.brand_url_price from public, anon, authenticated, service_role;
grant select, insert, update(payment_id,name,page_id) on public.brand_urls to service_role;
grant select, update(paise) on public.brand_url_price to service_role;

create function public.guard_brand_url() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if old.name is not null or (old.payment_id is not null and old.payment_id is distinct from new.payment_id) then
      raise exception 'Brand URL already finalized';
    end if;
  end if;
  if new.name is not null and not exists (
    select 1 from public.pages where id = new.page_id and user_id = new.user_id
      and is_published and status = 'active' and deleted_at is null
  ) then
    raise exception 'Choose your own published page';
  end if;
  return new;
end $$;
create trigger guard_brand_url before insert or update on public.brand_urls
for each row execute function public.guard_brand_url();
commit;
