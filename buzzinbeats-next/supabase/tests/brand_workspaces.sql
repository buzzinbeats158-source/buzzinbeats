-- Run in the isolated fixture only, after the workspace migration.
begin;
do $$
declare first_id uuid; second_id uuid;
begin
  insert into public.users(id) values(2);
  select id into strict first_id from public.brand_profiles where user_id=2 and is_default;
  if public.ensure_default_brand(2)<>first_id then raise exception 'Duplicate default'; end if;
  insert into public.pages(id,user_id,workspace) values(103,2,'direct');
  if (select brand_id from public.pages where id=103) is distinct from first_id then raise exception 'Missing assignment'; end if;
  if exists(select from public.pages where id=102 and brand_id is not null) then raise exception 'Store changed'; end if;
  if not exists(select from public.legacy_page_branding where page_id=101) then raise exception 'Legacy rendering lost'; end if;
  insert into public.brand_urls(name,user_id) values('demo',2);
  begin
    insert into public.custom_domain_purchases(hostname) values('demo.15bzz.com');
    raise exception 'Duplicate domain allowed';
  exception when unique_violation then null; end;
  perform public.transfer_domain(2,'demo',null,first_id,'{}',null,'',false);
  if (select brand_id from public.brand_urls where name='demo') is distinct from first_id then raise exception 'Connection failed'; end if;
  select public.ensure_default_brand(1) into second_id;
  begin
    perform public.transfer_domain(2,'demo',first_id,second_id,'{}',null,'',false);
    raise exception 'Cross-account transfer allowed';
  exception when raise_exception then if sqlerrm='Cross-account transfer allowed' then raise; end if; end;
  perform public.transfer_domain(2,'demo',first_id,null,'{}',null,'',true);
  insert into public.custom_domain_purchases(id,user_id,hostname,payment_status,verified_at,expires_at)
    values(10,2,'slot.15bzz.com','paid',now(),now()+interval '1 year');
  perform public.transfer_domain(2,'slot:10',null,first_id,'{}',null,'',false);
  perform public.change_slot_homepage(2,10,null,103,true);
  if (select page_id from public.custom_domain_purchases where id=10) is distinct from 103 then raise exception 'Homepage assignment failed'; end if;
  perform public.create_from_link_draft('00000000-0000-4000-8000-000000000001',2,null,'A','a',null,'links',null,false,first_id,null,false);
  begin
    perform public.create_from_link_draft('00000000-0000-4000-8000-000000000001',2,null,'B','b',null,'links',null,false,first_id,null,false);
    raise exception 'Duplicate creation allowed';
  exception when raise_exception then if sqlerrm not like 'This draft has already%' then raise; end if; end;
  update public.brand_plan_limits set max_brands=3;
  begin
    insert into public.brand_profiles(user_id,branding) values(2,'{"name":" my brand "}'::jsonb);
    raise exception 'Normalized duplicate allowed';
  exception when unique_violation then null; end;
  insert into public.brand_profiles(user_id,branding) values(2,'{"name":"Second"}') returning id into second_id;
  perform public.transfer_domain(2,'demo',null,first_id,'{}',null,'',false);
  insert into public.brand_page_addresses(page_id,user_id,domain_name) values(999,2,'demo');
  begin
    perform public.transfer_domain(2,'demo',first_id,second_id,'{}',null,'move',false);
    raise exception 'Stale review accepted';
  exception when raise_exception then if sqlerrm<>'Review updated assignments' then raise; end if; end;
  perform public.transfer_domain(2,'demo',first_id,second_id,array[999::bigint],null,'move',false);
  if (select brand_id from public.pages where id=999) is distinct from second_id then raise exception 'Move failed'; end if;
  perform public.manage_identity(2,'default',second_id);
  if public.ensure_default_brand(2)<>second_id then raise exception 'Changed active default'; end if;
end $$;
set constraints all immediate;
rollback;
