begin;
-- Array position is the term in years. NULL pauses sales for that term.
create domain public.brand_fee as integer check (value between 100 and 10000000);
alter table public.brand_url_price add column fees public.brand_fee[];
update public.brand_url_price set fees =
  array[annual,biennial,null,null,null,null,null,null,null,null]::public.brand_fee[];
alter table public.brand_url_price
  alter column fees set not null,
  add constraint ten_brand_terms check (
    cardinality(fees) = 10 and array_ndims(fees) = 1 and array_lower(fees,1) = 1
  ),
  drop column annual, drop column biennial;
grant update(fees) on public.brand_url_price to service_role;
alter table public.brand_orders drop constraint brand_orders_years_check,
  add constraint brand_orders_years_check check (years between 1 and 10);
commit;
