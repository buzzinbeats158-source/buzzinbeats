-- Some staging baselines predate the editor's optional redirect icon column.
alter table public.redirect_links add column if not exists icon_name text;

-- Additional redirect monitoring capacity is separate from product allowances.
create table public.redirect_health (
  redirect_id bigint primary key references public.redirect_links(id) on delete cascade,
  user_id bigint not null,
  destination text not null,
  revision integer not null default 0,
  status text not null default 'unchecked',
  result jsonb,
  checked_at timestamptz,
  due timestamptz not null default now(),
  manual boolean not null default false,
  manual_day date,
  manual_count integer not null default 0,
  lease uuid,
  expires timestamptz,
  failures integer not null default 0,
  alert_open boolean not null default false,
  notified_at timestamptz
);
create index redirect_health_due on public.redirect_health(due, redirect_id);
create table public.redirect_health_events (
  id bigint generated always as identity primary key,
  redirect_id bigint not null references public.redirect_links(id) on delete cascade,
  revision integer not null,
  status text not null,
  result jsonb not null,
  happened timestamptz not null default now(),
  mail_kind text,
  mail_due timestamptz,
  attempts integer not null default 0,
  sent timestamptz,
  receipt text
);
alter table public.redirect_health enable row level security;
alter table public.redirect_health_events enable row level security;
revoke all on public.redirect_health, public.redirect_health_events from public, anon, authenticated;
grant select, insert, update on public.redirect_health, public.redirect_health_events to service_role;

create function public.dashboard_redirect_destination(r public.redirect_links, layout jsonb)
returns text language sql immutable set search_path=pg_catalog,pg_temp as $$
  select coalesce(
    (select v->>'destination_url'
      from jsonb_array_elements(case when jsonb_typeof(snapshot)='array' then snapshot else '[]'::jsonb end) v
      where v->>'id'=r.id::text limit 1),
    r.destination_url
  )
  from (select layout #> array[case when layout->'design' is not null and layout->'design'<>'null'::jsonb then 'records' else 'legacyRecords' end,'1'] snapshot) source
$$;
revoke all on function public.dashboard_redirect_destination(public.redirect_links,jsonb) from public, anon, authenticated;
grant execute on function public.dashboard_redirect_destination(public.redirect_links,jsonb) to service_role;

create view public.redirect_check_schedule with (security_invoker=true) as
select candidate.* from (
  select r.id,r.user_id, public.dashboard_redirect_destination(r,pg.content_layout::jsonb) destination,
    coalesce(f.link_rules,'{}'::jsonb) rules,
    row_number() over(partition by r.user_id order by r.id) position
  from public.redirect_links r
  join public.pages pg on pg.id=r.page_id and pg.user_id=r.user_id and pg.deleted_at is null
    and pg.is_published and pg.status='active'
  join public.users u on u.id=r.user_id
  left join lateral (
    select plan from public.subscriptions where user_id=r.user_id and status='active'
      and (started_at is null or started_at<=current_date) and (expires_at is null or expires_at>=current_date)
      order by id desc limit 1
  ) s on true
  join public.subscription_plans p on p.slug=coalesce(s.plan,'starter')
  join public.subscription_plan_features f on f.plan_id=p.id and f.link_monitoring_level<>'off'
  where r.deleted_at is null and r.status='active' and not coalesce(u.is_blocked,false)
    and pg.workspace in ('links','direct')
    and not (coalesce(pg.content_layout::jsonb->'hidden','[]'::jsonb) ? ('1-'||r.id))
    and (not (coalesce(pg.content_layout::jsonb,'{}'::jsonb) ?| array['design','legacyRecords']) or exists (
      select from jsonb_array_elements(case when jsonb_typeof(pg.content_layout::jsonb #>
        array[case when pg.content_layout::jsonb->'design' is not null and pg.content_layout::jsonb->'design'<>'null'::jsonb then 'records' else 'legacyRecords' end,'1'])='array'
        then pg.content_layout::jsonb #> array[case when pg.content_layout::jsonb->'design' is not null and pg.content_layout::jsonb->'design'<>'null'::jsonb then 'records' else 'legacyRecords' end,'1']
        else '[]'::jsonb end) record where record->>'id'=r.id::text
    ))
    and not exists (select from public.system_settings where
      (key='module_links_mode' and value<>'active') or
      (key in ('feature_health','feature_redirects','feature_pages','access_'||p.id||'_health',
      'access_'||p.id||'_redirects','access_'||p.id||'_pages') and value='off'))
) candidate where position<=10;
revoke all on public.redirect_check_schedule from public, anon, authenticated;
grant select on public.redirect_check_schedule to service_role;

create function public.queue_redirect_check(owner_id bigint,rid bigint)
returns boolean language sql set search_path=public,pg_temp as $$
  with queued as (
    insert into redirect_health as h (redirect_id,user_id,destination,manual,manual_day,manual_count)
    select id,user_id,destination,true,current_date,1 from redirect_check_schedule
      where id=rid and user_id=owner_id and coalesce((rules->>'manual')::integer,2147483647)>0
    on conflict (redirect_id) do update set manual=true, due=now(),
      manual_day=current_date,manual_count=case when h.manual_day=current_date then h.manual_count+1 else 1 end,
      revision=h.revision+case when h.destination is distinct from excluded.destination then 1 else 0 end,
      status=case when h.destination is distinct from excluded.destination then 'unchecked' else h.status end,
      result=case when h.destination is distinct from excluded.destination then null else h.result end,
      checked_at=case when h.destination is distinct from excluded.destination then null else h.checked_at end,
      failures=case when h.destination is distinct from excluded.destination then 0 else h.failures end,
      alert_open=case when h.destination is distinct from excluded.destination then false else h.alert_open end,
      notified_at=case when h.destination is distinct from excluded.destination then null else h.notified_at end,
      destination=excluded.destination
    where h.user_id=owner_id and not h.manual and (h.expires is null or h.expires<now()) and
      (h.manual_day is distinct from current_date or h.manual_count <
        coalesce((select (rules->>'manual')::int from redirect_check_schedule where id=rid),2147483647))
    returning 1
  ) select exists(select from queued)
$$;
revoke all on function public.queue_redirect_check(bigint,bigint) from public, anon, authenticated;
grant execute on function public.queue_redirect_check(bigint,bigint) to service_role;

-- The table is a read model over existing master and placement identities.
create view public.dashboard_link_items with (security_invoker = true) as
select 'product:' || m.id as item_key, m.id, m.user_id, 'products'::text as kind,
  case when count(distinct p.title) = 1 then min(p.title) else 'Product #' || m.id end as title,
  case when count(distinct coalesce(p.image_path,'')) = 1 then min(p.image_path) end as image_path,
  case when count(distinct coalesce(p.description,'')) = 1 then min(p.description) end as description,
  null::text as icon_name, m.link as destinations, m.revision,
  concat_ws(' ',m.link,string_agg(distinct p.title,' '),string_agg(distinct pg.title,' ')) as search_text,
  md5(jsonb_agg(jsonb_build_array(p.id,p.title,p.description,p.image_path) order by p.id)::text) as edit_token,
  (count(distinct p.title)>1 or count(distinct coalesce(p.description,''))>1 or count(distinct coalesce(p.image_path,''))>1) as metadata_conflict,
  min(p.created_at)::timestamptz as created_at, sum(coalesce(p.clicks,0))::bigint as clicks,
  count(distinct pg.id) as page_count, m.status as health,
  (m.manual or m.expires > now()) as checking,
  case when m.status='broken' then 4 when m.status in ('healthy','redirected') then 1
    when m.status in ('unchecked','checking') then 2 else 3 end as health_rank,
  m.checked_at, coalesce(m.results,'[]'::jsonb) as results, null::text as activation,
  case when count(distinct pg.brand_id)>1 then 'Multiple Brands'
    else max(b.branding->>'name') end as brand,
  jsonb_agg(jsonb_build_object('id',pg.id,'title',pg.title,'is_published',pg.is_published,'public_origin',pg.public_origin,
    'public_username',pg.public_username,'slug',pg.slug,'placement',p.id,'brand',b.branding->>'name','live',pg.is_published and
    (not (coalesce(pg.content_layout::jsonb,'{}'::jsonb) ?| array['design','legacyRecords']) or exists(
      select from jsonb_path_query(coalesce(pg.content_layout::jsonb,'{}'::jsonb),
        case when jsonb_typeof(pg.content_layout::jsonb->'design')='object'
          then '$.records[0][*].id'::jsonpath else '$.legacyRecords[0][*].id'::jsonpath end) id
      where id#>>'{}'=p.id::text)), 'has_clicks',coalesce(p.clicks,0)>0) order by pg.title,pg.id,p.id) as pages
from public.product_masters m
join public.products p on p.master_id=m.id and p.user_id=m.user_id
join public.pages pg on pg.id=p.page_id and pg.user_id=m.user_id and pg.deleted_at is null
left join public.brand_profiles b on b.id=pg.brand_id and b.user_id=m.user_id
group by m.id
union all
select 'redirect:' || r.id, r.id, r.user_id,
  case when pg.workspace='direct' then 'direct' else 'external' end,
  case when pg.workspace='direct' then pg.title else r.title end, r.image_path, r.description,
  to_jsonb(r)->>'icon_name',
  jsonb_build_array(public.dashboard_redirect_destination(r,pg.content_layout::jsonb))::text,
  0, concat_ws(' ', pg.title,r.title,public.dashboard_redirect_destination(r,pg.content_layout::jsonb)),
  md5(jsonb_build_array(r.updated_at,pg.title,public.dashboard_redirect_destination(r,pg.content_layout::jsonb))::text), false, r.created_at::timestamptz,
  coalesce(r.clicks,0), case when pg.id is null then 0 else 1 end,
  case when s.id is null then 'not monitored' else coalesce(h.status,'unchecked') end,
  (h.manual or h.expires>now()),
  case when s.id is null then 0 when h.status='broken' then 4 when h.status in ('healthy','redirected') then 1
    when h.status is null or h.status in ('unchecked','checking') then 2 else 3 end,
  h.checked_at, case when h.result is null then '[]'::jsonb else jsonb_build_array(h.result) end, r.status, b.branding->>'name',
  case when pg.id is null then '[]'::jsonb else jsonb_build_array(jsonb_build_object('id',pg.id,'title',pg.title,
    'is_published',pg.is_published,'public_origin',pg.public_origin,'public_username',pg.public_username,'slug',pg.slug,
    'placement',r.id,'brand',b.branding->>'name')) end
from public.redirect_links r
left join public.pages pg on pg.id=r.page_id and pg.user_id=r.user_id
left join public.brand_profiles b on b.id=pg.brand_id and b.user_id=r.user_id
left join public.redirect_check_schedule s on s.id=r.id and s.user_id=r.user_id
left join public.redirect_health h on h.redirect_id=s.id and h.user_id=r.user_id and h.destination=s.destination
where r.deleted_at is null and (r.page_id is null or (pg.id is not null and pg.deleted_at is null));

revoke all on public.dashboard_link_items from public, anon, authenticated;
grant select on public.dashboard_link_items to service_role;

create table public.product_metadata_events (
  id bigint generated always as identity primary key,
  user_id bigint not null,
  master_id bigint not null,
  field text not null,
  previous jsonb not null,
  replacement text,
  happened_at timestamptz not null default now()
);
alter table public.product_metadata_events enable row level security;
revoke all on public.product_metadata_events from public, anon, authenticated;

-- Patch only an existing published record. Missing records remain draft-only.
create function public.patch_listing_snapshot(layout jsonb, section text, changes jsonb)
returns jsonb language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare snapshot text; rows jsonb;
begin
  foreach snapshot in array array['records','legacyRecords'] loop
    if jsonb_typeof(layout #> array[snapshot,section])='array' then
      select jsonb_agg(item || coalesce(changes->(item->>'id'),'{}'::jsonb) order by ordinal)
        into rows from jsonb_array_elements(layout #> array[snapshot,section]) with ordinality r(item,ordinal);
      if rows is not null then layout := jsonb_set(layout,array[snapshot,section],rows); end if;
    end if;
  end loop;
  return layout;
end
$$;
revoke all on function public.patch_listing_snapshot(jsonb,text,jsonb) from public, anon, authenticated;
grant execute on function public.patch_listing_snapshot(jsonb,text,jsonb) to service_role;

create function public.edit_master_metadata(owner_id bigint, mid bigint, expected text, field_name text, value text, resolve_conflict boolean)
returns void language plpgsql set search_path = public, pg_temp as $$
declare actual text; prior jsonb;
begin
  if field_name not in ('title','description','image_path') then raise exception 'Invalid field'; end if;
  perform 1 from product_masters where id=mid and user_id=owner_id for update;
  if not found then raise exception 'Unknown master'; end if;
  perform 1 from products where master_id=mid and user_id=owner_id order by id for update;
  select edit_token into strict actual from dashboard_link_items where item_key='product:'||mid and user_id=owner_id;
  if actual is distinct from expected then raise exception 'Stale metadata'; end if;
  select jsonb_agg(jsonb_build_object('placement',p.id,'value',to_jsonb(p)->field_name) order by p.id)
    into prior from products p where p.master_id=mid and p.user_id=owner_id;
  if not resolve_conflict and (select count(distinct r->'value') from jsonb_array_elements(prior) r)>1 then
    raise exception 'Conflicting placement values';
  end if;
  update products set
    title=case when field_name='title' then value else title end,
    description=case when field_name='description' then value else description end,
    image_path=case when field_name='image_path' then value else image_path end,
    updated_at=now()
    where master_id=mid and user_id=owner_id;
  update pages pg set content_layout=patch_listing_snapshot(pg.content_layout::jsonb,'0',patch.changes)
    from (select page_id, jsonb_object_agg(id::text,jsonb_build_object(field_name,value)) changes from products
          where master_id=mid and user_id=owner_id group by page_id) patch
    where pg.id=patch.page_id and pg.user_id=owner_id and pg.deleted_at is null;
  insert into product_metadata_events(user_id,master_id,field,previous,replacement)
    values (owner_id,mid,field_name,prior,value);
end
$$;
revoke all on function public.edit_master_metadata(bigint,bigint,text,text,text,boolean) from public, anon, authenticated;
grant execute on function public.edit_master_metadata(bigint,bigint,text,text,text,boolean) to service_role;

create function public.edit_dashboard_redirect(owner_id bigint, rid bigint, expected text, field_name text, value text)
returns void language plpgsql set search_path = public, pg_temp as $$
declare item redirect_links; pg pages;
begin
  if field_name not in ('title','description','image_path','destination_url','status','icon_name') then raise exception 'Invalid field'; end if;
  -- Keep page then redirect lock order consistent with publication.
  select * into strict item from redirect_links where id=rid and user_id=owner_id and deleted_at is null;
  if item.page_id is not null then
    select * into strict pg from pages where id=item.page_id and user_id=owner_id and deleted_at is null for update;
  end if;
  select * into strict item from redirect_links where id=rid and user_id=owner_id and deleted_at is null for update;
  if md5(jsonb_build_array(item.updated_at,pg.title,dashboard_redirect_destination(item,pg.content_layout::jsonb))::text) is distinct from expected then
    raise exception 'Stale redirect';
  end if;
  if field_name='status' and (pg.workspace is distinct from 'direct' or value not in ('active','inactive')) then raise exception 'Invalid status'; end if;
  if field_name='destination_url' and value is distinct from dashboard_redirect_destination(item,pg.content_layout::jsonb) then
    insert into redirect_health_events(redirect_id,revision,status,result)
      values (rid,coalesce((select revision from redirect_health where redirect_id=rid),0),'destination changed',
        jsonb_build_object('previous',dashboard_redirect_destination(item,pg.content_layout::jsonb),'url',value));
  end if;
  if pg.workspace='direct' and field_name='title' then
    update pages set title=value, updated_at=now() where id=pg.id;
  else
    update redirect_links set
      title=case when field_name='title' then value else title end,
      description=case when field_name='description' then value else description end,
      image_path=case when field_name='image_path' then value when field_name='icon_name' then null else image_path end,
      icon_name=case when field_name='icon_name' then value else icon_name end,
      destination_url=case when field_name='destination_url' then value else destination_url end,
      status=case when field_name='status' then value else status end,
      updated_at=now()
      where id=rid and user_id=owner_id;
    if pg.id is not null then
      update pages set content_layout=patch_listing_snapshot(content_layout::jsonb,'1',
        jsonb_build_object(rid::text,jsonb_build_object(field_name,value) ||
          case when field_name='icon_name' then '{"image_path":null}'::jsonb else '{}'::jsonb end)) where id=pg.id and user_id=owner_id;
    end if;
  end if;
end
$$;
revoke all on function public.edit_dashboard_redirect(bigint,bigint,text,text,text) from public, anon, authenticated;
grant execute on function public.edit_dashboard_redirect(bigint,bigint,text,text,text) to service_role;

grant insert on public.product_metadata_events to service_role;

create function public.detach_draft_product(owner_id bigint, pid bigint)
returns boolean language plpgsql set search_path=public,pg_temp as $$
declare item products; pg pages;
begin
  select * into strict item from products where id=pid and user_id=owner_id;
  perform 1 from product_masters where id=item.master_id and user_id=owner_id for update;
  select * into strict item from products where id=pid and user_id=owner_id for update;
  select * into strict pg from pages where id=item.page_id and user_id=owner_id and deleted_at is null for update;
  if coalesce(item.clicks,0)>0 or exists(select from analytics_events where product_id=pid)
    or (pg.is_published and not (coalesce(pg.content_layout::jsonb,'{}'::jsonb) ?| array['design','legacyRecords']))
    or exists(select from jsonb_path_query(coalesce(pg.content_layout::jsonb,'{}'::jsonb),
      '$.records[0][*].id') id where id#>>'{}'=pid::text)
    or exists(select from jsonb_path_query(coalesce(pg.content_layout::jsonb,'{}'::jsonb),
      '$.legacyRecords[0][*].id') id where id#>>'{}'=pid::text)
  then return false; end if;
  delete from products where id=pid and user_id=owner_id;
  return found;
end
$$;
revoke all on function public.detach_draft_product(bigint,bigint) from public, anon, authenticated;
grant execute on function public.detach_draft_product(bigint,bigint) to service_role;
