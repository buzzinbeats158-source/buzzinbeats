alter table public.custom_domain_purchases alter column page_id drop not null;
alter table public.custom_domain_purchases drop constraint custom_domain_purchases_page_id_fkey;
alter table public.custom_domain_purchases add foreign key(page_id) references public.pages(id) on delete set null;
