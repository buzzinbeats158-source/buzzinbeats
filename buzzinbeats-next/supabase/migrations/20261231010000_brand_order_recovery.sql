begin;

alter table public.brand_orders add column refunded_at timestamptz;
grant update(refunded_at,order_id) on public.brand_orders to service_role;

alter table public.brand_url_price
  add column purchase_paused boolean not null default true,
  add column renewal_paused boolean not null default true;
grant update(purchase_paused,renewal_paused) on public.brand_url_price to service_role;

-- A checkout reserves its label before it asks the gateway to create an order.
-- The temporary ID doubles as the deterministic gateway receipt.
create or replace function public.reserve_brand_checkout(
  owner_id bigint, receipt text, term integer, amount integer, intent jsonb
) returns boolean language plpgsql security definer set search_path = '' as $$
declare label text := intent->>'label';
begin
  if label is null or label !~ '^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$'
    or label like 'xn--%' or label = any(string_to_array(
      'api dashboard profile admin login support www webhooks checkout assets mail app cdn auth staging dev',' '))
  then raise exception 'Invalid or reserved name'; end if;
  perform 1 from public.users where id = owner_id and not coalesce(is_blocked,false) for update;
  if not found then raise exception 'Account unavailable'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(label, 15015));
  if intent->>'renewal' <> 'true' and exists (select 1 from public.brand_urls where name=label)
  then raise exception 'Domain unavailable'; end if;
  if exists (select 1 from public.brand_orders where activation->>'label'=label
    and not hold_released and refunded_at is null and used<quantity
    and created_at>now()-interval '1 hour') then return false; end if;
  if exists (select 1 from public.brand_orders where user_id=owner_id
    and activation->>'label'=label and activation->>'renewal'=intent->>'renewal'
    and payment_id is not null and refunded_at is null and activated_at is null and used<quantity)
  then return false; end if;
  insert into public.brand_orders(order_id,user_id,years,paise,quantity,activation)
    values(receipt,owner_id,term,amount,1,intent) on conflict do nothing;
  return found;
end $$;
revoke all on function public.reserve_brand_checkout(bigint,text,integer,integer,jsonb) from public,anon,authenticated;
grant execute on function public.reserve_brand_checkout(bigint,text,integer,integer,jsonb) to service_role;

create or replace function public.activate_brand_domain(
  owner_id bigint, purchase_id text, label text, selected_brand uuid, new_name text
) returns void language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare term interval;

declare replace_primary boolean;
begin
  perform 1 from public.users where id = owner_id and not coalesce(is_blocked, false) for update;
  if not found then raise exception 'Account unavailable'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(label, 15015));
  if exists (select 1 from public.brand_orders where activation->>'label' = label
    and order_id <> purchase_id and not hold_released and refunded_at is null and used<quantity
    and created_at > now() - interval '1 hour')
  then raise exception 'Name is reserved by an active checkout' using errcode = '23505'; end if;
  if selected_brand is null and coalesce(new_name,'') <> '' then
    if length(trim(coalesce(new_name, ''))) not between 1 and 150 then raise exception 'Invalid brand name'; end if;
    insert into public.brand_profiles(user_id, branding) values (
      owner_id, jsonb_build_object('name',trim(new_name),'enabled',true,'social','[]'::jsonb,'hidden','[]'::jsonb)
    ) returning id into selected_brand;
  elsif selected_brand is not null and not exists (select 1 from public.brand_profiles where id = selected_brand and user_id = owner_id and status = 'active') then
    raise exception 'Brand unavailable';
  end if;
  update public.brand_orders set used = used + 1 where order_id = purchase_id
    and user_id = owner_id and payment_id is not null and refunded_at is null and used < quantity
    returning make_interval(years => years), coalesce(activation->>'makePrimary','false')='true' and activation->>'label'=label into term,replace_primary;
  if not found then raise exception 'No paid credit'; end if;
  if selected_brand is not null and (replace_primary or public.current_brand_primary(owner_id,selected_brand) is null) then
    update public.brand_urls set is_primary=false where brand_id=selected_brand and is_primary;
    update public.creator_domains set brand_primary=false where brand_id=selected_brand and brand_primary;
  end if;
  insert into public.brand_urls(name,user_id,brand_id,expires_at,is_primary)
  values(label,owner_id,selected_brand,now()+term,
    selected_brand is not null and not exists (select 1 from public.brand_urls where brand_id = selected_brand and is_primary)
    and not exists (select 1 from public.creator_domains where brand_id = selected_brand and brand_primary));
end $$;

create or replace function public.manage_brand_domain(
  owner_id bigint, label text, operation text, target_brand uuid, homepage bigint
) returns void language plpgsql security definer set search_path = '' as $$
declare current_brand uuid;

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
      if not exists (select 1 from public.brand_urls where name = label and user_id = owner_id and expires_at > now())
      then raise exception 'Renew this domain before reconnecting'; end if;
      update public.brand_urls set disconnected_at = null where name = label;
    else raise exception 'Unknown domain operation';
  end case;
end $$;

alter table public.creator_domains add column original_root jsonb;

create or replace function public.manage_creator_brand(
  owner_id bigint, domain text, operation text, selected_brand uuid, homepage bigint
) returns void language plpgsql security definer set search_path = '' as $$
declare existing public.creator_domains;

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
          and existing.brand_id is null and existing.keep_legacy_homepage and (existing.activated_at is not null or existing.state = 'Connected')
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
    when 'homepage' then
      if homepage is not null and not exists (
        select 1 from public.pages p join public.page_domain_choices a on a.page_id = p.id
        where p.id = homepage and p.user_id = owner_id and p.brand_id = existing.brand_id
          and a.host = domain and p.deleted_at is null and p.status = 'active' and p.is_published
      ) then raise exception 'Choose an active published page assigned to this domain'; end if;
      if homepage is null then
        if existing.original_root is not null then
          update public.creator_domains set
            homepage_id = (existing.original_root->>'pageId')::bigint,
            keep_legacy_homepage = (existing.original_root->>'legacy')::boolean,
            original_root = null where host = domain;
        end if;
      else
        update public.creator_domains set
          original_root = coalesce(existing.original_root,
            jsonb_build_object('pageId',existing.homepage_id,'legacy',existing.keep_legacy_homepage)),
          homepage_id = homepage, keep_legacy_homepage = false where host = domain;
      end if;
    else raise exception 'Unknown domain operation';
  end case;
end $$;

create or replace function public.use_brand_credit(owner_id bigint, purchase_id text, label text, target_id bigint, renewal boolean)
returns void language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare term interval;
begin
  update public.brand_orders set used = used + 1 where order_id = purchase_id
    and user_id = owner_id and payment_id is not null and refunded_at is null and used < quantity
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

create or replace function public.complete_brand_order(owner_id bigint, purchase_id text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare pending public.brand_orders;
begin
  -- Use the same lock order as normal activation.
  perform 1 from public.users where id = owner_id and not coalesce(is_blocked, false) for update;
  if not found then raise exception 'Account unavailable'; end if;
  select * into pending from public.brand_orders where user_id = owner_id and order_id = purchase_id for update;
  if not found or pending.payment_id is null then return false; end if;
  if pending.activation is null or pending.activated_at is not null then return true; end if;
  if pending.refunded_at is not null or pending.used >= pending.quantity then return false; end if;
  if pending.activation->>'renewal' = 'true' then
    perform public.use_brand_credit(owner_id,purchase_id,pending.activation->>'label',null,true);
  else
    perform public.activate_brand_domain(owner_id, purchase_id, pending.activation->>'label',
      (pending.activation->>'brandId')::uuid, pending.activation->>'brandName');
  end if;
  update public.brand_orders set activated_at = now() where order_id = purchase_id;
  return true;
end $$;

create or replace function public.manage_identity(owner_id bigint, operation text, source_id uuid default null, destination uuid default null, domain_target uuid default null, ids bigint[] default null, hostname text default null)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.users where id=owner_id and not coalesce(is_blocked,false) for update;
 if not found then raise exception 'Account unavailable'; end if;
 if exists(select from unnest(array[source_id,destination,domain_target]) t(b) where b is not null and not exists(select from public.brand_profiles where id=b and user_id=owner_id and status='active'))
 then raise exception 'Brand unavailable'; end if;
 if operation='assign' then
   update public.pages set brand_id=destination,follows_brand_primary=false where id=any(ids) and user_id=owner_id and workspace in ('direct','links') and deleted_at is null;
   declare affected integer;
   begin
     get diagnostics affected=row_count;
     if affected is distinct from cardinality(ids) then raise exception 'Selection changed'; end if;
   end;
 elsif operation='unassign' then
   if position('.' in hostname)>0 then
     update public.creator_domains set brand_id=null,brand_primary=false where user_id=owner_id and host=hostname;
   else
     update public.brand_urls set brand_id=null,is_primary=false where user_id=owner_id and name=hostname;
   end if;
   if not found then raise exception 'Domain unavailable'; end if;
 elsif source_id is null then raise exception 'Select a brand';
 elsif operation='default' then
   update public.brand_profiles set is_default=false where user_id=owner_id and is_default;
   update public.brand_profiles set is_default=true where id=source_id;
 elsif operation='archive' then
   if source_id in (destination,domain_target) then raise exception 'Choose another brand'; end if;
   if exists (select 1 from public.brand_profiles where id=source_id and is_default) then
     if not exists (select 1 from public.brand_profiles where id=nullif(hostname,'')::uuid
       and id<>source_id and user_id=owner_id and status='active')
     then raise exception 'Choose a replacement default brand'; end if;
     update public.brand_profiles set is_default=false where id=source_id;
     update public.brand_profiles set is_default=true where id=hostname::uuid;
   end if;
   update public.pages set brand_id=destination,follows_brand_primary=false where brand_id=source_id and user_id=owner_id;
   update public.brand_urls set brand_id=domain_target,is_primary=false where brand_id=source_id and user_id=owner_id;
   update public.creator_domains set brand_id=domain_target,brand_primary=false where brand_id=source_id and user_id=owner_id;
   delete from public.creation_brand_preferences where user_id=owner_id and brand_id=source_id;
   update public.brand_profiles set status='archived',is_default=false,updated_at=now() where id=source_id;
 else raise exception 'Unknown operation'; end if;
end $$;

-- The staging harness captures delivery payloads without accessing customer email.
create table public.brand_expiry_reminders (
  domain_name text not null references public.brand_urls(name),
  expires_at timestamptz not null,
  days_before integer not null check (days_before in (0,1,7,30)),
  captured_at timestamptz not null default now(),
  primary key (domain_name, expires_at, days_before)
);
alter table public.brand_expiry_reminders enable row level security;
revoke all on public.brand_expiry_reminders from public, anon, authenticated;
grant select, insert on public.brand_expiry_reminders to service_role;

notify pgrst, 'reload schema';
commit;
