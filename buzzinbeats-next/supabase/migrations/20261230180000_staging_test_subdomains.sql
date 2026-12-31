begin;

create or replace function public.activate_test_subdomain(
  owner_id bigint, label text, selected_brand uuid, new_name text, years integer, renewal boolean
) returns void language plpgsql security definer set search_path = '' as $$
declare ref text := 'staging-test-' || gen_random_uuid();
begin
  if public.new_page_origin() is distinct from 'https://staging.buzzingbeats.com' then
    raise exception 'Test activation requires the staging database';
  end if;
  insert into public.brand_orders(order_id,user_id,years,quantity,paise,payment_id)
    values(ref,owner_id,years,1,100,ref);
  if renewal then
    perform public.renew_brand_domain(owner_id,ref,label,gen_random_uuid());
  else
    perform public.activate_brand_domain(owner_id,ref,label,selected_brand,new_name);
  end if;
  -- The temporary credit is transaction-local. Test activations leave no billing record.
  delete from public.brand_orders where order_id = ref;
end $$;
revoke all on function public.activate_test_subdomain(bigint,text,uuid,text,integer,boolean) from public,anon,authenticated;
grant execute on function public.activate_test_subdomain(bigint,text,uuid,text,integer,boolean) to service_role;
notify pgrst, 'reload schema';
commit;
