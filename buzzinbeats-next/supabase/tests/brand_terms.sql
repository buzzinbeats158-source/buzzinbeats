-- Run against a disposable migrated database with one active published page.
begin;
set local timezone = 'UTC';
do $$
declare
  owner_id bigint;
  target_id bigint;
  term integer;
  ref text;
  label text;
  expiry timestamptz;
  selected_brand uuid;
  renewal_request uuid := gen_random_uuid();
begin
  select user_id,id into strict owner_id,target_id from public.pages
    where is_published and status='active' and deleted_at is null limit 1;
  foreach term in array array[0,11] loop
    begin
      insert into public.brand_orders(order_id,user_id,years,quantity,paise)
        values('invalid-term',owner_id,term,1,100);
      raise exception 'Accepted invalid term %',term;
    exception when check_violation then null;
    end;
  end loop;
  for term in 1..10 loop
    label := 'test-' || gen_random_uuid();
    ref := 'order-' || label;
    insert into public.brand_orders(order_id,user_id,years,quantity,paise,payment_id)
      values(ref,owner_id,term,2,200*term,'payment-'||label);
    perform public.use_brand_credit(owner_id,ref,label,target_id,false);
    select expires_at into strict expiry from public.brand_urls where name=label;
    if expiry <> now()+make_interval(years=>term) then
      raise exception 'Activation failed for % years',term;
    end if;
    perform public.use_brand_credit(owner_id,ref,label,null,true);
    if not exists (select from public.brand_urls where name=label
      and expires_at=expiry+make_interval(years=>term)) then
      raise exception 'Renewal failed for % years',term;
    end if;
  end loop;
  label := 'brand-only-' || gen_random_uuid();
  ref := 'order-' || label;
  insert into public.brand_profiles(user_id, branding)
    values(owner_id, '{"name":"Test brand","enabled":true,"social":[],"hidden":[]}') returning id into selected_brand;
  insert into public.brand_orders(order_id,user_id,years,quantity,paise,payment_id)
    values(ref,owner_id,1,2,200,'payment-'||label);
  perform public.activate_brand_domain(owner_id,ref,label,selected_brand,null);
  if not exists (select from public.brand_urls where name=label and page_id is null and brand_id=selected_brand)
  then raise exception 'Page-free activation failed'; end if;
  perform public.renew_brand_domain(owner_id,ref,label,renewal_request);
  perform public.renew_brand_domain(owner_id,ref,label,renewal_request);
  if not exists (select from public.brand_orders where order_id=ref and used=2)
    then raise exception 'Renewal retry consumed a second credit'; end if;
end $$;
rollback;
