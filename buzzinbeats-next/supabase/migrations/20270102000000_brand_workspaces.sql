begin;
alter table public.brand_urls add column management_id uuid not null default gen_random_uuid() unique;
alter table public.creator_domains add column management_id uuid not null default gen_random_uuid() unique;

-- The first identity is free even on a plan configured for zero additional brands.
create or replace function public.enforce_brand_capacity()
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
      >= (case when limits.max_brands is not null then greatest(1,limits.max_brands::bigint + coalesce(limits.extra_brands, 0)) end)
    then raise exception 'Brand limit reached'; end if;
  elsif (
    (select count(*) from public.brand_urls where user_id = new.user_id) +
    (select count(*) from public.creator_domains where user_id = new.user_id and state <> 'Disconnected')
  ) >= limits.max_paid_domains then
    raise exception 'Paid domain limit reached';
  end if;
  return new;
end $$;

create function public.ensure_default_brand(owner_id bigint) returns uuid
language plpgsql security definer set search_path='' as $$
declare chosen uuid;
begin
  perform 1 from public.users where id=owner_id for update;
  if not found then raise exception 'Account unavailable'; end if;
  select id into chosen from public.brand_profiles where user_id=owner_id and status='active'
    order by is_default desc,created_at,id limit 1;
  update public.brand_profiles set is_default=false where user_id=owner_id and is_default and status<>'active';
  if chosen is null then
    insert into public.brand_profiles(user_id,is_default,branding)
      values(owner_id,true,'{"name":"My Brand","enabled":false,"social":[],"hidden":[]}')
      returning id into chosen;
  else
    update public.brand_profiles set is_default=true where id=chosen and not is_default;
  end if;
  return chosen;
end $$;
revoke all on function public.ensure_default_brand(bigint) from public,anon,authenticated;
grant execute on function public.ensure_default_brand(bigint) to service_role;

-- All profile creation paths, including OAuth and phone verification, insert users.
create function public.provision_link_identity() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='users' then
    if not coalesce(new.is_blocked,false) then perform public.ensure_default_brand(new.id); end if;
  elsif new.workspace in ('links','direct') and new.deleted_at is null then
    if new.brand_id is null and (tg_op='INSERT' or old.brand_id is null) then
      new.brand_id:=public.ensure_default_brand(new.user_id);
    end if;
    if not exists(select from public.brand_profiles where id=new.brand_id and user_id=new.user_id and status='active')
    then raise exception 'Select an active brand'; end if;
  end if;
  return new;
end $$;
revoke all on function public.provision_link_identity() from public,anon,authenticated;
create trigger provision_account_brand after insert or update of is_blocked on public.users
  for each row execute function public.provision_link_identity();

-- Preserve legacy account-rendered pages until an explicit assignment change.
create table public.legacy_page_branding(
  page_id bigint primary key references public.pages(id) on delete cascade
);
alter table public.legacy_page_branding enable row level security;
revoke all on public.legacy_page_branding from public,anon,authenticated;
grant select on public.legacy_page_branding to service_role;
select public.ensure_default_brand(id) from public.users where not coalesce(is_blocked,false) order by id;
insert into public.legacy_page_branding
  select id from public.pages where workspace='links' and brand_id is null;
update public.pages p set brand_id=b.id from public.brand_profiles b
  where p.user_id=b.user_id and b.is_default and b.status='active' and p.brand_id is null
  and p.workspace in ('links','direct') and p.deleted_at is null;
create trigger provision_page_brand before insert or update of brand_id,workspace,deleted_at on public.pages
  for each row execute function public.provision_link_identity();
create function public.end_legacy_branding() returns trigger language plpgsql security definer set search_path='' as $$
begin
  delete from public.legacy_page_branding where page_id=new.id;
  return new;
end $$;
revoke all on function public.end_legacy_branding() from public,anon,authenticated;
create trigger end_legacy_branding after update of brand_id on public.pages
  for each row when (old.brand_id is distinct from new.brand_id and old.brand_id is not null)
  execute function public.end_legacy_branding();

create function public.require_active_default() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(select from public.users where id=old.user_id and not coalesce(is_blocked,false))
    and not exists(select from public.brand_profiles where user_id=old.user_id and is_default and status='active')
  then raise exception 'Choose another default brand first'; end if;
  return null;
end $$;
revoke all on function public.require_active_default() from public,anon,authenticated;
create constraint trigger require_active_default after update or delete on public.brand_profiles
  deferrable initially deferred for each row when (old.is_default) execute function public.require_active_default();

-- Use the same per-label lock as reserve_brand_checkout, including legacy slots.
create function public.check_domain_inventory() returns trigger language plpgsql security definer set search_path='' as $$
declare label text;
begin
  if tg_table_name='custom_domain_purchases' then label:=split_part(new.hostname,'.',1);
  elsif tg_table_name='brand_orders' then
    label:=new.activation->>'label';
    if label is null or new.activation->>'renewal'='true' then return new; end if;
  else label:=new.name; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(label,15015));
  if tg_table_name='custom_domain_purchases' then
    if label=any(string_to_array('api dashboard profile admin login support www webhooks checkout assets mail app cdn auth staging dev',' '))
      or label like 'xn--%' or exists(select from public.brand_urls where name=label)
      or exists(select from public.brand_orders where activation->>'label'=label and refunded_at is null and used<quantity
        and (payment_id is not null or (not hold_released and created_at>now()-interval '1 hour')))
    then raise exception 'Domain unavailable' using errcode='23505'; end if;
  elsif exists(select from public.custom_domain_purchases where hostname=label||'.15bzz.com')
  then raise exception 'Domain unavailable' using errcode='23505'; end if;
  return new;
end $$;
revoke all on function public.check_domain_inventory() from public,anon,authenticated;
create trigger check_slot before insert or update of hostname on public.custom_domain_purchases for each row execute function public.check_domain_inventory();
create trigger check_order before insert on public.brand_orders for each row execute function public.check_domain_inventory();
create trigger check_url before insert on public.brand_urls for each row execute function public.check_domain_inventory();

alter table public.custom_domain_purchases add column brand_id uuid,
  add foreign key (brand_id,user_id) references public.brand_profiles(id,user_id);
update public.custom_domain_purchases d set brand_id=p.brand_id from public.pages p
 where p.id=d.page_id and p.user_id=d.user_id and p.workspace in ('links','direct') and p.deleted_at is null;

create function public.change_slot_homepage(owner_id bigint,slot_id bigint,expected_home bigint,destination bigint,confirmed boolean)
returns void language plpgsql security definer set search_path='' as $$
declare slot public.custom_domain_purchases;
begin
  perform 1 from public.users where id=owner_id and not coalesce(is_blocked,false) for update;
  if not found or confirmed is not true then raise exception 'Review the homepage'; end if;
  select * into strict slot from public.custom_domain_purchases where id=slot_id and user_id=owner_id
    and payment_status='paid' and verified_at is not null and expires_at>now() for update;
  if slot.page_id is distinct from expected_home or (destination is not null and not exists(
    select from public.pages where user_id=owner_id and id=destination and deleted_at is null
    and (slot.brand_id is null or brand_id=slot.brand_id)))
  then raise exception 'Review the homepage'; end if;
  update public.custom_domain_purchases set page_id=destination where id=slot_id;
end $$;
revoke all on function public.change_slot_homepage(bigint,bigint,bigint,bigint,boolean) from public,anon,authenticated;
grant execute on function public.change_slot_homepage(bigint,bigint,bigint,bigint,boolean) to service_role;

create function public.transfer_domain(owner_id bigint, hostname text, source uuid, destination uuid,
 expected_pages bigint[], expected_home bigint, policy text, detach boolean) returns void
language plpgsql security definer set search_path='' as $$
declare custom boolean:=position('.' in hostname)>0;
  original uuid;
  home bigint;
  affected bigint[];
  item record;
begin
  perform 1 from public.users where id=owner_id and not coalesce(is_blocked,false) for update;
  if not found then raise exception 'Account unavailable'; end if;
  if hostname like 'slot:%' then
    select brand_id,page_id into strict original,home from public.custom_domain_purchases
      where id=substring(transfer_domain.hostname from 6)::bigint and user_id=owner_id for update;
    if source is distinct from original or home is distinct from expected_home
      or detach is distinct from (destination is null)
      or (destination is not null and (not exists(select from public.brand_profiles where user_id=owner_id and id=destination and status='active')
        or (home is not null and not exists(select from public.pages where user_id=owner_id and id=home and brand_id=destination))))
    then raise exception 'Review the homepage and brand'; end if;
    update public.custom_domain_purchases set brand_id=destination where user_id=owner_id and id=substring(transfer_domain.hostname from 6)::bigint;
    return;
  end if;
  if custom then
    select brand_id,coalesce(homepage_id,case when keep_legacy_homepage then (
      select p.id from public.pages p where p.user_id=owner_id and p.workspace in ('links','direct')
        and p.is_published and p.status='active' and p.deleted_at is null order by p.id limit 1
    ) end) into strict original,home from public.creator_domains
      where user_id=owner_id and host=hostname for update;
  else
    select brand_id into strict original from public.brand_urls where user_id=owner_id and name=hostname for update;
    select coalesce(h.page_id,m.page_id,d.page_id) into home from public.brand_urls d
      left join public.brand_domain_homepages h on h.domain_name=d.name
      left join public.brand_domain_paths m on m.domain_name=d.name and m.path=''
      where d.user_id=owner_id and d.name=hostname;
  end if;
  affected:=array(select p.id from public.pages p where p.user_id=owner_id and p.deleted_at is null
    and p.workspace in ('links','direct') and
    ((custom and exists(select from public.page_domain_choices where page_id=p.id and host=hostname))
    or (not custom and exists(select from public.brand_page_addresses where page_id=p.id and domain_name=hostname)))
    order by p.id for update);
  if source is distinct from original or home is distinct from expected_home or affected is distinct from expected_pages
    or destination is not distinct from original or detach is distinct from (destination is null)
  then raise exception 'Review updated assignments'; end if;
  if cardinality(affected)>0 then
    if policy='move' and destination is not null then
      perform public.manage_identity(owner_id,'assign',null,destination,null,affected);
    elsif policy='free' then
      for item in select id,brand_id from public.pages where id=any(affected) loop
        perform public.assign_brand_pages(owner_id,array[item.id],item.brand_id,null,false);
      end loop;
    else raise exception 'Decide how to move affected pages'; end if;
  end if;
  if detach then perform public.manage_identity(owner_id,'unassign',null,null,null,null,hostname);
  elsif custom then
    perform public.manage_creator_brand(owner_id,hostname,'transfer',destination,null);
    if (select homepage_id from public.creator_domains where host=hostname) is distinct from home
      then raise exception 'Review the current homepage before transfer'; end if;
  else perform public.manage_brand_domain(owner_id,hostname,'transfer',destination,null); end if;
end $$;
revoke all on function public.transfer_domain(bigint,text,uuid,uuid,bigint[],bigint,text,boolean) from public,anon,authenticated;
grant execute on function public.transfer_domain(bigint,text,uuid,uuid,bigint[],bigint,text,boolean) to service_role;
create function public.archive_unused_brand(owner_id bigint,identity_id uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.users where id=owner_id and not coalesce(is_blocked,false) for update;
  if not found or exists(select from public.pages where brand_id=identity_id)
    or exists(select from public.brand_urls where brand_id=identity_id)
    or exists(select from public.creator_domains where brand_id=identity_id)
    or exists(select from public.custom_domain_purchases where brand_id=identity_id)
  then raise exception 'Move connected records before archiving'; end if;
  perform public.manage_identity(owner_id,'archive',identity_id);
end $$;
revoke all on function public.archive_unused_brand(bigint,uuid) from public,anon,authenticated;
grant execute on function public.archive_unused_brand(bigint,uuid) to service_role;
-- A retry of the same creation draft must never create a second page,
-- including when the user changes its slug in a second tab.
create table public.page_creation_receipts (
  owner_id bigint not null references public.users(id) on delete cascade,
  draft_id uuid not null,
  page_id bigint references public.pages(id) on delete set null,
  primary key(owner_id,draft_id)
);
alter table public.page_creation_receipts enable row level security;
revoke all on public.page_creation_receipts from public,anon,authenticated;
create function public.create_from_link_draft(
  p_draft_id uuid,p_owner_id bigint,p_page_limit integer,p_title text,p_slug text,p_description text,
  p_mode text,p_url text,p_remember boolean,p_brand uuid,p_domain text,p_follow_primary boolean
) returns public.pages language plpgsql security definer set search_path='' as $$
declare created public.pages;
begin
  perform pg_advisory_xact_lock(p_owner_id);
  insert into public.page_creation_receipts(owner_id,draft_id) values(p_owner_id,p_draft_id)
    on conflict do nothing;
  if not found then raise exception 'This draft has already been created. Check My Pages.'; end if;
  created:=public.create_branded_workspace_page(p_owner_id,p_page_limit,p_title,p_slug,p_description,
    p_mode,p_url,p_remember,p_brand,p_domain,p_follow_primary);
  update public.page_creation_receipts set page_id=created.id where owner_id=p_owner_id and draft_id=p_draft_id;
  return created;
end $$;
revoke all on function public.create_from_link_draft(uuid,bigint,integer,text,text,text,text,text,boolean,uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.create_from_link_draft(uuid,bigint,integer,text,text,text,text,text,boolean,uuid,text,boolean) to service_role;

-- A brand-only page edit cannot leave the current address on a different brand.
-- Evaluate at commit so the reviewed transfer can update both sides atomically.
create function public.check_page_brand_host() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.workspace in ('direct','links') and new.deleted_at is null and (
   exists(select from public.brand_page_addresses a join public.brand_urls d on d.name=a.domain_name
     where a.page_id=new.id and d.brand_id is distinct from new.brand_id)
   or exists(select from public.page_domain_choices a join public.creator_domains d on d.host=a.host
     where a.page_id=new.id and d.brand_id is distinct from new.brand_id)
   or exists(select from public.custom_domain_purchases d where d.page_id=new.id and d.brand_id is not null and d.brand_id<>new.brand_id))
 then raise exception 'Review the current domain before changing brands'; end if;
 return null;
end $$;
revoke all on function public.check_page_brand_host() from public,anon,authenticated;
create constraint trigger check_page_brand_host after update of brand_id on public.pages
 deferrable initially deferred for each row when (old.brand_id is distinct from new.brand_id and old.brand_id is not null)
 execute function public.check_page_brand_host();
commit;
