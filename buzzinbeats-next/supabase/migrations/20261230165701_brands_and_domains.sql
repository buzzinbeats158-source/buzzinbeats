begin;
do $brands_and_domains$
begin
  perform pg_advisory_xact_lock(20261230165701);
  if to_regclass('public.brand_profiles') is not null then return; end if;

create table public.brand_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id bigint not null references public.users(id) on delete cascade,
  branding jsonb not null check (jsonb_typeof(branding) = 'object'),
  is_default boolean not null default false,
  status text not null default 'active' check (status in ('active', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create unique index brand_profiles_default on public.brand_profiles(user_id) where is_default;
create index brand_profiles_owner on public.brand_profiles(user_id);

alter table public.pages add column brand_id uuid,
  add column follows_brand_primary boolean not null default false,
  add foreign key (brand_id, user_id) references public.brand_profiles(id, user_id);
alter table public.brand_urls alter column page_id drop not null,
  add column brand_id uuid,
  add column is_primary boolean not null default false,
  add column disconnected_at timestamptz,
  add foreign key (brand_id, user_id) references public.brand_profiles(id, user_id),
  add unique (name, user_id);
alter table public.pages add unique (id, user_id);
create unique index brand_urls_primary on public.brand_urls(brand_id) where is_primary;
create index brand_urls_brand on public.brand_urls(brand_id);
create index brand_urls_expiry on public.brand_urls(expires_at);
create index pages_brand on public.pages(brand_id) where deleted_at is null;

alter table public.creator_domains
  add column brand_id uuid,
  add column brand_primary boolean not null default false,
  add column homepage_id bigint,
  add column keep_legacy_homepage boolean not null default true,
  add foreign key (brand_id, user_id) references public.brand_profiles(id, user_id),
  add foreign key (homepage_id, user_id) references public.pages(id, user_id) on delete set null (homepage_id),
  add unique (host, user_id);
alter table public.page_domain_choices add column brand_managed boolean not null default false, add column branded_path text;
create index creator_domains_brand on public.creator_domains(brand_id);
create unique index creator_domains_brand_primary on public.creator_domains(brand_id) where brand_primary;

create table public.creator_domain_paths (
  host text not null,
  path text not null,
  user_id bigint not null,
  page_id bigint,
  primary key (host, path),
  foreign key (host, user_id) references public.creator_domains(host, user_id) on delete cascade,
  foreign key (page_id, user_id) references public.pages(id, user_id) on delete set null (page_id)
);
create index creator_domain_paths_page on public.creator_domain_paths(page_id);
alter table public.creator_domain_paths enable row level security;
revoke all on public.creator_domain_paths from public, anon, authenticated, service_role;
grant select on public.creator_domain_paths to service_role;

-- A path remains reserved after deletion or reassignment. A soft-deleted page
-- is rejected by the resolver, and a hard-deleted page releases only the FK.
create table public.brand_domain_paths (
  domain_name text not null,
  path text not null,
  user_id bigint not null,
  page_id bigint,
  primary key (domain_name, path),
  foreign key (domain_name, user_id) references public.brand_urls(name, user_id) on delete cascade,
  foreign key (page_id, user_id) references public.pages(id, user_id) on delete set null (page_id)
);
create index brand_domain_paths_page on public.brand_domain_paths(page_id);

create table public.brand_domain_homepages (
  domain_name text primary key,
  user_id bigint not null,
  page_id bigint not null,
  foreign key (domain_name, user_id) references public.brand_urls(name, user_id) on delete cascade,
  foreign key (page_id, user_id) references public.pages(id, user_id) on delete cascade
);

create table public.brand_page_addresses (
  page_id bigint primary key,
  user_id bigint not null,
  domain_name text not null,
  path text not null,
  foreign key (page_id, user_id) references public.pages(id, user_id) on delete cascade,
  foreign key (domain_name, user_id) references public.brand_urls(name, user_id) on delete cascade,
  foreign key (domain_name, path) references public.brand_domain_paths(domain_name, path)
);

alter table public.brand_profiles enable row level security;
alter table public.brand_domain_paths enable row level security;
alter table public.brand_domain_homepages enable row level security;
alter table public.brand_page_addresses enable row level security;
revoke all on public.brand_profiles, public.brand_domain_paths, public.brand_domain_homepages, public.brand_page_addresses from public, anon, authenticated, service_role;
grant select, insert, update on public.brand_profiles to service_role;
grant select on public.brand_domain_paths, public.brand_domain_homepages, public.brand_page_addresses to service_role;

insert into public.brand_profiles(user_id, is_default, branding)
select u.id, true, coalesce(u.brand_settings, '{}'::jsonb) || jsonb_build_object(
  'name', coalesce(nullif(u.business_title,''), u.brand_settings->>'name', u.name),
  'category', coalesce(u.category, u.brand_settings->>'category', ''),
  'bio', coalesce(u.bio, u.brand_settings->>'bio', ''),
  'cover', coalesce(u.brand_settings->>'cover', u.banner_path, ''),
  'logo', coalesce(u.brand_settings->>'logo', case when u.logo_enabled then u.logo_path end, ''),
  'photo', coalesce(u.profile_photo_path, ''),
  'email', coalesce(u.contact_email, ''),
  'phone', concat_ws(' ', u.contact_phone_code, u.contact_phone),
  'whatsapp', coalesce(u.contact_whatsapp, ''),
  'services', coalesce(u.services_text, ''),
  'legacy', case when u.brand_settings is null and u.public_branding_enabled then jsonb_build_object(
    'name', u.name, 'business_title', u.business_title, 'bio', u.bio,
    'logo_enabled', u.logo_enabled, 'logo_path', u.logo_path, 'profile_photo_path', u.profile_photo_path,
    'header_branding_enabled', u.header_branding_enabled, 'public_branding_enabled', true,
    'contact_email', u.contact_email, 'contact_phone', u.contact_phone,
    'contact_phone_code', u.contact_phone_code, 'contact_whatsapp', u.contact_whatsapp,
    'sections', coalesce((select jsonb_agg(jsonb_build_object('section_key', s.section_key))
      from public.user_landing_sections s where s.user_id = u.id and s.is_enabled), '[]'::jsonb)
  ) end,
  'enabled', coalesce(u.public_branding_enabled, false),
  'hidden', coalesce(u.brand_settings->'hidden', '[]'::jsonb) ||
    case when u.brand_settings is not null and not coalesce(u.header_branding_enabled, false)
      and coalesce(nullif(u.business_title,''),u.brand_settings->>'name','') = ''
    then '["name"]'::jsonb else '[]'::jsonb end,
  'social', coalesce((select jsonb_agg(
    jsonb_build_object('id', s.id, 'platform', s.platform, 'label', s.label,
      'url', s.url, 'icon', s.icon, 'is_enabled', s.is_enabled) order by s.sort_order, s.id)
    from public.user_social_media s where s.user_id = u.id), '[]'::jsonb))
from public.users u
where u.public_branding_enabled or u.brand_settings is not null
   or exists (select 1 from public.brand_urls d where d.user_id = u.id)
   or exists (select 1 from public.creator_domains d where d.user_id = u.id)
on conflict (user_id) where is_default do nothing;

-- Preserve legacy section switches and existing page template preferences.
update public.pages p set brand_id = b.id
from public.brand_profiles b join public.users u on u.id = b.user_id
where p.user_id = b.user_id and b.is_default and p.brand_id is null
  and p.workspace = 'links' and p.deleted_at is null
  and u.public_branding_enabled
  and coalesce(p.content_layout->'design'->>'branding', 'true') = 'true';

update public.brand_urls d set brand_id = b.id from public.brand_profiles b
where b.user_id = d.user_id and b.is_default and d.brand_id is null;
-- A single existing active subdomain can be used as the default for future
-- assignments. Existing pages retain their saved choices and follower flags.
update public.brand_urls d set is_primary = true
where d.expires_at > now() and d.brand_id is not null
  and (select count(*) from public.brand_urls other
    where other.brand_id = d.brand_id and other.expires_at > now()) = 1;
insert into public.brand_domain_paths(domain_name, path, user_id, page_id)
select d.name, '', d.user_id, p.id from public.brand_urls d
join public.pages p on p.id = d.page_id and p.user_id = d.user_id
on conflict do nothing;

-- Reserve existing premium paths before the domain can be associated with a
-- brand. Legacy domains retain their previous implicit routing until managed.
insert into public.creator_domain_paths(host,path,user_id,page_id)
select distinct on (d.host, p.slug) d.host,p.slug,d.user_id,p.id from public.creator_domains d
join public.pages p on p.user_id = d.user_id
where (d.activated_at is not null or d.state = 'Connected')
  and p.workspace in ('links','direct') and p.is_published and p.status = 'active' and p.deleted_at is null
order by d.host,p.slug,p.id
on conflict do nothing;

-- Premium hosts previously exposed all eligible pages at their slug. Reserve
-- those addresses while that behavior remains enabled, even across deletion.
create function public.reserve_legacy_premium_paths()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'pages' then
    if new.is_published and new.status = 'active' and new.deleted_at is null
      and new.workspace in ('links','direct') then
      insert into public.creator_domain_paths(host,path,user_id,page_id)
      select d.host,new.slug,new.user_id,new.id from public.creator_domains d
      where d.user_id = new.user_id and d.brand_id is null and d.state = 'Connected'
      on conflict do nothing;
    end if;
  elsif new.brand_id is null and new.state = 'Connected' then
    insert into public.creator_domain_paths(host,path,user_id,page_id)
    select distinct on (p.slug) new.host,p.slug,new.user_id,p.id from public.pages p
    where p.user_id = new.user_id and p.workspace in ('links','direct')
      and p.is_published and p.status = 'active' and p.deleted_at is null
    order by p.slug,p.id on conflict do nothing;
  end if;
  return new;
end $$;
revoke all on function public.reserve_legacy_premium_paths() from public,anon,authenticated;
create trigger pages_reserve_premium_path after insert or update of is_published, status on public.pages
  for each row execute function public.reserve_legacy_premium_paths();
create trigger domains_reserve_premium_paths after insert or update of state on public.creator_domains
  for each row execute function public.reserve_legacy_premium_paths();

-- One indexed lookup resolves the paid hostname and path. The shared
-- renderer enforces the existing subscription and visibility policy.
create function public.resolve_paid_brand_path(label text, branded_path text)
returns table (id bigint,user_id bigint,public_username text,public_origin text,slug text,workspace text)
language sql stable set search_path = '' as $$
  select p.id,p.user_id,p.public_username,p.public_origin,p.slug::text,p.workspace
  from public.brand_urls d
  left join public.brand_domain_paths m on m.domain_name = d.name and m.path = branded_path
  left join public.brand_domain_homepages h on h.domain_name = d.name and branded_path = ''
  join public.pages p on p.user_id = d.user_id and p.id =
    case when h.page_id is not null then h.page_id
         when m.domain_name is not null then m.page_id
         when branded_path = '' then d.page_id end
  join public.users u on u.id = d.user_id and not coalesce(u.is_blocked, false)
  where d.name = label and d.expires_at > now() and d.disconnected_at is null
    and p.is_published and p.status = 'active' and p.deleted_at is null
$$;
revoke all on function public.resolve_paid_brand_path(text,text) from public,anon,authenticated;
grant execute on function public.resolve_paid_brand_path(text,text) to service_role;

create view public.brand_migration_review with (security_invoker = true) as
  select d.user_id, d.name || '.15bzz.com' as hostname, 'Legacy root missing or owner mismatch' as reason
    from public.brand_urls d left join public.pages p on p.id = d.page_id and p.user_id = d.user_id
    where d.page_id is not null and p.id is null
  union all
  select d.user_id, d.name || '.15bzz.com', 'Multiple active subdomains require a primary choice'
    from public.brand_urls d where d.expires_at > now() and d.disconnected_at is null
    and not exists (select 1 from public.brand_urls p where p.brand_id = d.brand_id and p.is_primary)
    and not exists (select 1 from public.creator_domains p where p.brand_id = d.brand_id and p.brand_primary)
    and (select count(*) from public.brand_urls p where p.brand_id = d.brand_id
      and p.expires_at > now() and p.disconnected_at is null) > 1
  union all
  select c.user_id, c.host, 'Legacy premium routing retained until a brand is chosen'
    from public.creator_domains c where c.brand_id is null and c.state <> 'Disconnected';
revoke all on public.brand_migration_review from public,anon,authenticated,service_role;
grant select on public.brand_migration_review to service_role;

create table public.brand_plan_limits (
  plan text primary key,
  max_brands integer check (max_brands >= 0),
  extra_brands integer check (extra_brands >= 0),
  max_paid_domains integer check (max_paid_domains >= 0),
  max_pages_per_domain integer check (max_pages_per_domain >= 0),
  allow_subdomain_purchase boolean not null default true
);
alter table public.brand_plan_limits enable row level security;
revoke all on public.brand_plan_limits from public, anon, authenticated, service_role;
grant select, insert, update on public.brand_plan_limits to service_role;

create function public.account_brand_limits(owner_id bigint)
returns public.brand_plan_limits language sql stable set search_path = '' as $$
  select l from public.brand_plan_limits l where l.plan = coalesce(
    (select s.plan from public.subscriptions s where s.user_id = owner_id
      and s.status = 'active' and (s.started_at is null or s.started_at::date <= current_date)
      and (s.expires_at is null or s.expires_at::date >= current_date) order by s.id desc limit 1), 'free')
$$;
revoke all on function public.account_brand_limits(bigint) from public,anon,authenticated;
grant execute on function public.account_brand_limits(bigint) to service_role;

create function public.enforce_brand_capacity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare limits public.brand_plan_limits;
begin
  perform 1 from public.users where id = new.user_id and not coalesce(is_blocked, false) for update;
  if not found then raise exception 'Account unavailable'; end if;
  limits := public.account_brand_limits(new.user_id);
  if tg_table_name = 'brand_profiles' then
    if not exists (select 1 from public.brand_profiles where user_id = new.user_id and is_default)
    then new.is_default := true; end if;
    if (select count(*) from public.brand_profiles where user_id = new.user_id and status = 'active')
      >= limits.max_brands::bigint + coalesce(limits.extra_brands, 0)
    then raise exception 'Brand limit reached'; end if;
  elsif (
    (select count(*) from public.brand_urls where user_id = new.user_id) +
    (select count(*) from public.creator_domains where user_id = new.user_id and state <> 'Disconnected')
  ) >= limits.max_paid_domains then
    raise exception 'Paid domain limit reached';
  end if;
  return new;
end $$;
revoke all on function public.enforce_brand_capacity() from public,anon,authenticated;
create trigger brand_profile_capacity before insert on public.brand_profiles
  for each row execute function public.enforce_brand_capacity();
create trigger brand_domain_capacity before insert on public.brand_urls
  for each row execute function public.enforce_brand_capacity();

-- Premium connection and reconnection share the same per-owner lock as
-- subdomain activation. Existing connected registrations remain usable.
create function public.enforce_creator_domain_capacity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare maximum integer;
begin
  if new.state = 'Disconnected' then return new; end if;
  if tg_op = 'UPDATE' and old.state <> 'Disconnected' then return new; end if;
  if tg_op = 'INSERT' and exists (select 1 from public.creator_domains where host = new.host)
  then return new; end if;
  perform 1 from public.users where id = new.user_id and not coalesce(is_blocked, false) for update;
  if not found then raise exception 'Account unavailable'; end if;
  maximum := (public.account_brand_limits(new.user_id)).max_paid_domains;
  if (select count(*) from public.brand_urls where user_id = new.user_id) +
     (select count(*) from public.creator_domains where user_id = new.user_id and state <> 'Disconnected') >= maximum
  then raise exception 'Paid domain limit reached'; end if;
  return new;
end $$;
revoke all on function public.enforce_creator_domain_capacity() from public,anon,authenticated;
create trigger creator_domain_capacity before insert or update of state on public.creator_domains
  for each row execute function public.enforce_creator_domain_capacity();


alter table public.brand_url_price add column renewal_fees public.brand_fee[]
  check (cardinality(renewal_fees) = 10 and array_ndims(renewal_fees) = 1 and array_lower(renewal_fees,1) = 1);
grant update(renewal_fees) on public.brand_url_price to service_role;

create table public.brand_credit_renewals (
  request_id uuid primary key,
  user_id bigint not null references public.users(id) on delete cascade,
  domain_name text not null,
  order_id text not null references public.brand_orders(order_id) on delete cascade
);
alter table public.brand_credit_renewals enable row level security;
revoke all on public.brand_credit_renewals from public, anon, authenticated, service_role;

create function public.renew_brand_domain(
  owner_id bigint, purchase_id text, label text, renewal_request uuid
) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.users where id = owner_id and not coalesce(is_blocked, false) for update;
  if not found then raise exception 'Account unavailable'; end if;
  if exists (select 1 from public.brand_credit_renewals where request_id = renewal_request
    and user_id = owner_id and domain_name = label and order_id = purchase_id) then return; end if;
  insert into public.brand_credit_renewals values (renewal_request,owner_id,label,purchase_id);
  perform public.use_brand_credit(owner_id,purchase_id,label,null,true);
end $$;
revoke all on function public.renew_brand_domain(bigint,text,text,uuid) from public, anon, authenticated;
grant execute on function public.renew_brand_domain(bigint,text,text,uuid) to service_role;

alter table public.brand_orders add column activation jsonb,
  add column activated_at timestamptz,
  add column hold_released boolean not null default false;
grant update(hold_released) on public.brand_orders to service_role;
grant insert(activation) on public.brand_orders to service_role;

-- Existing anonymous credit checkouts keep their pending-order recovery key.
-- Named checkouts can recover by the requested label instead.
drop index public.brand_pending;
create unique index brand_pending on public.brand_orders(user_id,years,quantity,paise)
  where payment_id is null and activation is null;
create unique index brand_pending_label on public.brand_orders((activation->>'label'))
  where payment_id is null and activation is not null and not hold_released;

create function public.activate_brand_domain(
  owner_id bigint, purchase_id text, label text, selected_brand uuid, new_name text
) returns void language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare term interval;
declare followers bigint[];
declare primary_domain boolean;
begin
  perform 1 from public.users where id = owner_id and not coalesce(is_blocked, false) for update;
  if not found then raise exception 'Account unavailable'; end if;
  if exists (select 1 from public.brand_orders where activation->>'label' = label
    and user_id <> owner_id and payment_id is null and not hold_released
    and created_at > now() - interval '1 hour')
  then raise exception 'Name is reserved by an active checkout' using errcode = '23505'; end if;
  if selected_brand is null then
    if length(trim(coalesce(new_name, ''))) not between 1 and 150 then raise exception 'Invalid brand name'; end if;
    insert into public.brand_profiles(user_id, branding) values (
      owner_id, jsonb_build_object('name',trim(new_name),'enabled',true,'social','[]'::jsonb,'hidden','[]'::jsonb)
    ) returning id into selected_brand;
  elsif not exists (select 1 from public.brand_profiles where id = selected_brand and user_id = owner_id and status = 'active') then
    raise exception 'Brand unavailable';
  end if;
  update public.brand_orders set used = used + 1 where order_id = purchase_id
    and user_id = owner_id and payment_id is not null and used < quantity
    returning make_interval(years => years) into term;
  if not found then raise exception 'No paid credit'; end if;
  insert into public.brand_urls(name,user_id,brand_id,expires_at,is_primary)
  values(label,owner_id,selected_brand,now()+term,
    not exists (select 1 from public.brand_urls where brand_id = selected_brand and is_primary)
    and not exists (select 1 from public.creator_domains where brand_id = selected_brand and brand_primary))
    returning is_primary into primary_domain;
  if primary_domain then
    select array_agg(id order by id) into followers from public.pages where user_id = owner_id
      and brand_id = selected_brand and follows_brand_primary and deleted_at is null;
    if followers is not null then
      perform public.assign_brand_pages(owner_id,followers,selected_brand,label,true);
    end if;
  end if;
end $$;

create function public.complete_brand_order(owner_id bigint, purchase_id text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare pending public.brand_orders;
begin
  -- Use the same lock order as normal activation.
  perform 1 from public.users where id = owner_id and not coalesce(is_blocked, false) for update;
  if not found then raise exception 'Account unavailable'; end if;
  select * into pending from public.brand_orders where user_id = owner_id and order_id = purchase_id for update;
  if not found or pending.payment_id is null then return false; end if;
  if pending.activation is null or pending.activated_at is not null then return true; end if;
  if pending.used >= pending.quantity then return false; end if;
  if pending.activation->>'renewal' = 'true' then
    perform public.use_brand_credit(owner_id,purchase_id,pending.activation->>'label',null,true);
  else
    perform public.activate_brand_domain(owner_id, purchase_id, pending.activation->>'label',
      (pending.activation->>'brandId')::uuid, pending.activation->>'brandName');
  end if;
  update public.brand_orders set activated_at = now() where order_id = purchase_id;
  return true;
end $$;
revoke all on function public.complete_brand_order(bigint,text) from public, anon, authenticated;
grant execute on function public.complete_brand_order(bigint,text) to service_role;

create function public.current_brand_primary(owner_id bigint, selected_brand uuid)
returns text language sql stable set search_path = '' as $$
  select coalesce(
    (select name from public.brand_urls where user_id = owner_id and brand_id = selected_brand
      and is_primary and disconnected_at is null and expires_at > now()),
    (select d.host from public.creator_domains d
      join public.premium_access(owner_id) r on r.code = d.code and r.usable and r.capacity > 0
      where d.user_id = owner_id and d.brand_id = selected_brand and d.brand_primary and d.state = 'Connected'
        and d.host in (select c.host from public.creator_domains c
          where c.user_id = owner_id and c.code = d.code and c.state = 'Connected'
          order by c.activated_at,c.host limit r.capacity))
  )
$$;
revoke all on function public.current_brand_primary(bigint,uuid) from public, anon, authenticated;
grant execute on function public.current_brand_primary(bigint,uuid) to service_role;

create function public.assign_brand_pages(
  owner_id bigint, ids bigint[], selected_brand uuid, domain text,
  follow_primary boolean default false, branded_path text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare item record;
declare mapped_page bigint;
declare page_limit integer;
declare premium_domain boolean;
begin
  if coalesce(cardinality(ids), 0) = 0 then raise exception 'Select pages'; end if;
  perform 1 from public.users where id = owner_id and not coalesce(is_blocked, false) for update;
  if not found then raise exception 'Account unavailable'; end if;
  if selected_brand is not null and not exists (
    select 1 from public.brand_profiles where id = selected_brand and user_id = owner_id and status = 'active'
  ) then raise exception 'Brand unavailable'; end if;
  if follow_primary and domain is not null
    and domain is distinct from public.current_brand_primary(owner_id,selected_brand)
  then raise exception 'The primary domain changed. Review your selection and retry'; end if;
  if branded_path is not null and cardinality(ids) <> 1 then raise exception 'Select one page for a custom path'; end if;
  premium_domain := position('.' in domain) > 0;
  if premium_domain and not exists (
    select 1 from public.creator_domains d
    join public.premium_access(owner_id) r on r.code = d.code and r.usable and r.capacity > 0
    where d.host = domain and d.user_id = owner_id and d.brand_id = selected_brand and d.state = 'Connected'
      and d.host in (select c.host from public.creator_domains c
        where c.user_id = owner_id and c.code = d.code and c.state = 'Connected'
        order by c.activated_at, c.host limit r.capacity)
  ) then raise exception 'Domain unavailable'; end if;
  if domain is not null and not premium_domain and not exists (
    select 1 from public.brand_urls where name = domain and user_id = owner_id
    and brand_id = selected_brand and disconnected_at is null and expires_at > now()
  ) then raise exception 'Domain unavailable'; end if;
  if (select count(*) from public.pages where id = any(ids) and user_id = owner_id
      and workspace in ('links','direct') and deleted_at is null) <> cardinality(ids)
  then raise exception 'Page unavailable'; end if;

  if domain is not null then
    page_limit := (public.account_brand_limits(owner_id)).max_pages_per_domain;
    if cardinality(ids) + (case when premium_domain then (
      select count(*) from public.page_domain_choices a join public.pages p on p.id = a.page_id
      where a.host = domain and p.deleted_at is null and not (a.page_id = any(ids))
    ) else (
      select count(*) from public.brand_page_addresses a join public.pages p on p.id = a.page_id
      where a.domain_name = domain and p.deleted_at is null and not (a.page_id = any(ids))
    ) end) > page_limit
    then raise exception 'Pages per domain limit reached'; end if;
  end if;

  for item in select id, slug from public.pages where id = any(ids) order by id for update loop
    if domain is not null then
      item.slug := coalesce(branded_path, item.slug);
      if length(item.slug) > 100 or item.slug !~ '^[a-z0-9][a-z0-9-]*$' or item.slug in
        ('admin','api','auth','dashboard','login','logout','profile','product','redirect-link','register','webhooks')
      then raise exception 'Reserved or unsupported branded path: %', item.slug using errcode = '23514'; end if;
      if premium_domain then
        insert into public.creator_domain_paths(host,path,user_id,page_id)
          values(domain,item.slug,owner_id,item.id) on conflict do nothing;
        select page_id into mapped_page from public.creator_domain_paths where host = domain and path = item.slug;
      else
        insert into public.brand_domain_paths(domain_name,path,user_id,page_id)
          values(domain,item.slug,owner_id,item.id) on conflict do nothing;
        select page_id into mapped_page from public.brand_domain_paths where domain_name = domain and path = item.slug;
      end if;
      if mapped_page is distinct from item.id then
        raise exception 'Branded path already reserved: %', item.slug using errcode = '23505';
      end if;
    end if;
    if domain is null or premium_domain then
      delete from public.brand_page_addresses where page_id = item.id;
    else
      insert into public.brand_page_addresses(page_id,user_id,domain_name,path)
        values(item.id,owner_id,domain,item.slug)
        on conflict (page_id) do update set domain_name = excluded.domain_name, path = excluded.path;
    end if;
    insert into public.page_domain_choices(page_id,host,brand_managed,branded_path)
      values(item.id,case when premium_domain then domain else 'standard' end,true,case when premium_domain then item.slug end)
      on conflict (page_id) do update set host = excluded.host, brand_managed = true, branded_path = excluded.branded_path;
    update public.pages set brand_id = selected_brand, follows_brand_primary = follow_primary where id = item.id;
  end loop;
end $$;

create function public.manage_brand_domain(
  owner_id bigint, label text, operation text, target_brand uuid, homepage bigint
) returns void language plpgsql security definer set search_path = '' as $$
declare current_brand uuid;
declare followers bigint[];
begin
  perform 1 from public.users where id = owner_id and not coalesce(is_blocked, false) for update;
  if not found then raise exception 'Account unavailable'; end if;
  select brand_id into strict current_brand from public.brand_urls
    where name = label and user_id = owner_id for update;
  case operation
    when 'primary' then
      if not exists (select 1 from public.brand_urls where name = label and brand_id is not null
        and disconnected_at is null and expires_at > now())
      then raise exception 'Domain unavailable'; end if;
      update public.brand_urls set is_primary = false where brand_id = current_brand and is_primary;
      update public.creator_domains set brand_primary = false where brand_id = current_brand and brand_primary;
      update public.brand_urls set is_primary = true where name = label;
      select array_agg(id order by id) into followers from public.pages where user_id = owner_id
        and brand_id = current_brand and follows_brand_primary and deleted_at is null;
      if followers is not null then
        perform public.assign_brand_pages(owner_id,followers,current_brand,label,true);
      end if;
    when 'transfer' then
      if not exists (select 1 from public.brand_profiles
        where id = target_brand and user_id = owner_id and status = 'active')
      then raise exception 'Brand unavailable'; end if;
      if current_brand is distinct from target_brand then
        update public.brand_urls set brand_id = target_brand, is_primary = false where name = label;
      end if;
    when 'homepage' then
      if homepage is null then
        delete from public.brand_domain_homepages where domain_name = label;
      else
        if not exists (select 1 from public.pages p join public.brand_page_addresses a on a.page_id = p.id
          where p.id = homepage and p.user_id = owner_id and p.brand_id = current_brand
          and a.domain_name = label and p.deleted_at is null and p.status = 'active' and p.is_published)
        then raise exception 'Choose an active published page assigned to this domain'; end if;
        insert into public.brand_domain_homepages(domain_name,user_id,page_id)
          values(label,owner_id,homepage) on conflict (domain_name) do update set page_id = excluded.page_id;
      end if;
    when 'disconnect' then
      update public.brand_urls set disconnected_at = now(), is_primary = false where name = label;
    when 'reconnect' then
      update public.brand_urls set disconnected_at = null where name = label;
    else raise exception 'Unknown domain operation';
  end case;
end $$;
revoke all on function public.manage_brand_domain(bigint,text,text,uuid,bigint) from public, anon, authenticated;
grant execute on function public.manage_brand_domain(bigint,text,text,uuid,bigint) to service_role;

create function public.manage_creator_brand(
  owner_id bigint, domain text, operation text, selected_brand uuid, homepage bigint
) returns void language plpgsql security definer set search_path = '' as $$
declare existing public.creator_domains;
declare followers bigint[];
begin
  perform 1 from public.users where id = owner_id and not coalesce(is_blocked, false) for update;
  if not found then raise exception 'Account unavailable'; end if;
  select * into strict existing from public.creator_domains where host = domain and user_id = owner_id for update;
  case operation
    when 'transfer' then
      if not exists (select 1 from public.brand_profiles where id = selected_brand
        and user_id = owner_id and status = 'active') then raise exception 'Brand unavailable'; end if;
      if existing.brand_id is distinct from selected_brand then
        insert into public.creator_domain_paths(host,path,user_id,page_id)
        select distinct on (p.slug) domain,p.slug,owner_id,p.id from public.pages p
        where p.user_id = owner_id and p.workspace in ('links','direct')
          and p.is_published and p.status = 'active' and p.deleted_at is null
          and existing.brand_id is null and (existing.activated_at is not null or existing.state = 'Connected')
        order by p.slug,p.id on conflict do nothing;
        update public.creator_domains set brand_id = selected_brand, brand_primary = false,
          homepage_id = case when existing.keep_legacy_homepage then (
            select p.id from public.pages p where p.user_id = owner_id and p.workspace in ('links','direct')
              and p.is_published and p.status = 'active' and p.deleted_at is null order by p.id limit 1
          ) else existing.homepage_id end,
          keep_legacy_homepage = false where host = domain;
      end if;
    when 'primary' then
      if existing.brand_id is null or existing.state <> 'Connected' then raise exception 'Domain unavailable'; end if;
      update public.creator_domains set brand_primary = false where brand_id = existing.brand_id and brand_primary;
      update public.brand_urls set is_primary = false where brand_id = existing.brand_id and is_primary;
      update public.creator_domains set brand_primary = true where host = domain;
      select array_agg(id order by id) into followers from public.pages where user_id = owner_id
        and brand_id = existing.brand_id and follows_brand_primary and deleted_at is null;
      if followers is not null then
        perform public.assign_brand_pages(owner_id,followers,existing.brand_id,domain,true);
      end if;
    when 'homepage' then
      if homepage is not null and not exists (
        select 1 from public.pages p join public.page_domain_choices a on a.page_id = p.id
        where p.id = homepage and p.user_id = owner_id and p.brand_id = existing.brand_id
          and a.host = domain and p.deleted_at is null and p.status = 'active' and p.is_published
      ) then raise exception 'Choose an active published page assigned to this domain'; end if;
      update public.creator_domains set homepage_id = homepage, keep_legacy_homepage = false where host = domain;
    else raise exception 'Unknown domain operation';
  end case;
end $$;
revoke all on function public.manage_creator_brand(bigint,text,text,uuid,bigint) from public, anon, authenticated;
grant execute on function public.manage_creator_brand(bigint,text,text,uuid,bigint) to service_role;

create function public.lock_page_brand_assignment() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated','anon') and (
    (tg_op = 'INSERT' and (new.brand_id is not null or new.follows_brand_primary)) or
    (tg_op = 'UPDATE' and (new.brand_id is distinct from old.brand_id
      or new.follows_brand_primary is distinct from old.follows_brand_primary))
  ) then raise exception 'Use the brand assignment workflow'; end if;
  return new;
end $$;
create trigger pages_brand_assignment_guard before insert or update on public.pages
  for each row execute function public.lock_page_brand_assignment();

create function public.create_branded_workspace_page(
  p_owner_id bigint, p_page_limit integer, p_title text, p_slug text, p_description text,
  p_mode text, p_url text, p_remember boolean, p_brand uuid, p_domain text,
  p_follow_primary boolean
) returns public.pages language plpgsql security definer set search_path = '' as $$
declare auth_id uuid;
declare saved_claim text := current_setting('request.jwt.claim.sub', true);
declare created public.pages;
begin
  perform pg_advisory_xact_lock(p_owner_id);
  select auth_user_id into auth_id from public.users where id = p_owner_id
    and not coalesce(is_blocked, false) for update;
  if auth_id is null or p_mode is null or p_mode not in ('links','direct') then
    raise exception 'Account or workspace unavailable';
  end if;
  if p_page_limit is not null and (select count(*) from public.pages
      where user_id = p_owner_id and status = 'active' and deleted_at is null) >= p_page_limit
  then raise exception 'Landing page limit reached'; end if;
  -- Authenticate the existing identity-aware creation routine using the
  -- verified application account supplied by the server-only caller.
  perform set_config('request.jwt.claim.sub',auth_id::text,true);
  created := public.create_workspace_page(p_title,p_slug,p_description,p_mode,p_url,p_remember);
  perform set_config('request.jwt.claim.sub',coalesce(saved_claim,''),true);
  perform public.assign_brand_pages(p_owner_id,array[created.id],p_brand,p_domain,p_follow_primary);
  select * into strict created from public.pages where id = created.id;
  return created;
end $$;
revoke all on function public.create_branded_workspace_page(bigint,integer,text,text,text,text,text,boolean,uuid,text,boolean)
  from public, anon, authenticated;
grant execute on function public.create_branded_workspace_page(bigint,integer,text,text,text,text,text,boolean,uuid,text,boolean)
  to service_role;

revoke all on function public.activate_brand_domain(bigint,text,text,uuid,text),
  public.assign_brand_pages(bigint,bigint[],uuid,text,boolean,text) from public, anon, authenticated;
grant execute on function public.activate_brand_domain(bigint,text,text,uuid,text),
  public.assign_brand_pages(bigint,bigint[],uuid,text,boolean,text) to service_role;
notify pgrst, 'reload schema';
end;
$brands_and_domains$;
commit;
