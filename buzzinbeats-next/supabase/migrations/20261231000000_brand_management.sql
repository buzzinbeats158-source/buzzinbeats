begin;
create or replace function public.check_brand_name() returns trigger language plpgsql security definer set search_path='' as $$
declare normalized text := lower(regexp_replace(new.branding->>'name','^[[:space:]]+|[[:space:]]+$','','g'));
begin
 if new.status <> 'active' or (tg_op='UPDATE' and old.status='active' and old.user_id=new.user_id and old.branding->>'name' is not distinct from new.branding->>'name') then return new; end if;
 if coalesce(normalized,'')='' then raise exception 'Enter a brand name'; end if;
 perform 1 from public.users where id=new.user_id for update;
 if exists(select from public.brand_profiles where user_id=new.user_id and status='active' and id<>new.id and lower(regexp_replace(branding->>'name','^[[:space:]]+|[[:space:]]+$','','g'))=normalized)
 then raise exception 'A brand with this name already exists. Please choose a different name.' using errcode='23505'; end if;
 return new;
end $$;
revoke all on function public.check_brand_name() from public,anon,authenticated;
create or replace trigger check_brand_name before insert or update on public.brand_profiles for each row execute function public.check_brand_name();

-- A missing preference follows the account default. A null brand explicitly selects No Brand.
create table if not exists public.creation_brand_preferences (
  user_id bigint primary key references public.users(id) on delete cascade,
  brand_id uuid,
  foreign key (brand_id,user_id) references public.brand_profiles(id,user_id)
);
alter table public.creation_brand_preferences enable row level security;
revoke all on public.creation_brand_preferences from public,anon,authenticated;
grant select on public.creation_brand_preferences to service_role;

create or replace function public.create_with_brand_preference(
  p_owner_id bigint, p_page_limit integer, p_title text, p_slug text, p_description text,
  p_mode text, p_url text, p_remember boolean, p_brand uuid, p_domain text,
  p_follow_primary boolean, p_remember_brand boolean
) returns public.pages language plpgsql security definer set search_path='' as $$
declare created public.pages;
begin
  created := public.create_branded_workspace_page(p_owner_id,p_page_limit,p_title,p_slug,p_description,
    p_mode,p_url,p_remember,p_brand,p_domain,p_follow_primary);
  if p_remember_brand then
    insert into public.creation_brand_preferences values(p_owner_id,p_brand)
      on conflict(user_id) do update set brand_id=excluded.brand_id;
  else
    delete from public.creation_brand_preferences where user_id=p_owner_id;
  end if;
  return created;
end $$;
revoke all on function public.create_with_brand_preference(bigint,integer,text,text,text,text,text,boolean,uuid,text,boolean,boolean) from public,anon,authenticated;
grant execute on function public.create_with_brand_preference(bigint,integer,text,text,text,text,text,boolean,uuid,text,boolean,boolean) to service_role;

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
   update public.pages set brand_id=destination,follows_brand_primary=false where brand_id=source_id and user_id=owner_id;
   update public.brand_urls set brand_id=domain_target,is_primary=false where brand_id=source_id and user_id=owner_id;
   update public.creator_domains set brand_id=domain_target,brand_primary=false where brand_id=source_id and user_id=owner_id;
   delete from public.creation_brand_preferences where user_id=owner_id and brand_id=source_id;
   update public.brand_profiles set status='archived',is_default=false,updated_at=now() where id=source_id;
 else raise exception 'Unknown operation'; end if;
end $$;
revoke all on function public.manage_identity(bigint,text,uuid,uuid,uuid,bigint[],text) from public,anon,authenticated;
grant execute on function public.manage_identity(bigint,text,uuid,uuid,uuid,bigint[],text) to service_role;

create or replace function public.activate_brand_domain(
  owner_id bigint, purchase_id text, label text, selected_brand uuid, new_name text
) returns void language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare term interval;

declare replace_primary boolean;
begin
  perform 1 from public.users where id = owner_id and not coalesce(is_blocked, false) for update;
  if not found then raise exception 'Account unavailable'; end if;
  if exists (select 1 from public.brand_orders where activation->>'label' = label
    and user_id <> owner_id and payment_id is null and not hold_released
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
    and user_id = owner_id and payment_id is not null and used < quantity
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
      update public.brand_urls set disconnected_at = null where name = label;
    else raise exception 'Unknown domain operation';
  end case;
end $$;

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
      update public.creator_domains set homepage_id = homepage, keep_legacy_homepage = false where host = domain;
    else raise exception 'Unknown domain operation';
  end case;
end $$;
create or replace function public.reserve_legacy_premium_paths()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'pages' then
    if new.is_published and new.status = 'active' and new.deleted_at is null
      and new.workspace in ('links','direct') then
      insert into public.creator_domain_paths(host,path,user_id,page_id)
      select d.host,new.slug,new.user_id,new.id from public.creator_domains d
      where d.user_id = new.user_id and d.brand_id is null and d.keep_legacy_homepage and d.state = 'Connected'
      on conflict do nothing;
    end if;
  elsif new.brand_id is null and new.keep_legacy_homepage and new.state = 'Connected' then
    insert into public.creator_domain_paths(host,path,user_id,page_id)
    select distinct on (p.slug) new.host,p.slug,new.user_id,p.id from public.pages p
    where p.user_id = new.user_id and p.workspace in ('links','direct')
      and p.is_published and p.status = 'active' and p.deleted_at is null
    order by p.slug,p.id on conflict do nothing;
  end if;
  return new;
end $$;

-- A retry of the same staging renewal must not extend the term twice.
create table if not exists public.staging_domain_requests(
  user_id bigint references public.users(id) on delete cascade,
  request_id uuid, primary key(user_id,request_id)
);
alter table public.staging_domain_requests enable row level security;
revoke all on public.staging_domain_requests from public,anon,authenticated;
create or replace function public.activate_test_domain_once(owner_id bigint, label text, selected_brand uuid, new_name text, years integer, renewal boolean,request_id uuid,make_primary boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
  if public.new_page_origin() is distinct from 'https://staging.buzzingbeats.com' then raise exception 'Staging only'; end if;
  insert into public.staging_domain_requests values(owner_id,request_id) on conflict do nothing;
  if not found then return; end if;
  perform public.activate_test_subdomain(owner_id,label,selected_brand,new_name,years,renewal);
  if make_primary and not renewal and selected_brand is not null then
    perform public.manage_brand_domain(owner_id,label,'primary',null,null);
  end if;
end $$;
revoke all on function public.activate_test_domain_once(bigint,text,uuid,text,integer,boolean,uuid,boolean) from public,anon,authenticated;
grant execute on function public.activate_test_domain_once(bigint,text,uuid,text,integer,boolean,uuid,boolean) to service_role;
notify pgrst, 'reload schema';
commit;
