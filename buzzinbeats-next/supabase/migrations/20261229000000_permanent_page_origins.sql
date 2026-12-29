-- Confirm the historical origin before applying. For future domain changes,
-- replace ONLY new_page_origin() in a migration after configuring DNS and TLS.
-- Keep every previous domain serving the public routes.
create function public.new_page_origin() returns text
language sql stable set search_path = '' as $$
  select 'https://buzzinbeats.com'::text
$$;

alter table public.pages add column public_origin text not null
  default 'https://buzzinbeats.com'
  check (public_origin ~ '^https://[a-z0-9-]+([.][a-z0-9-]+)+$');
alter table public.pages alter column public_origin drop default;

create function public.lock_page_origin() returns trigger
language plpgsql set search_path = '' as $$
begin
  if TG_OP = 'INSERT' then
    NEW.public_origin := public.new_page_origin();
  elsif NEW.public_origin is distinct from OLD.public_origin then
    raise exception 'Page domains are permanent and cannot be changed';
  end if;
  return NEW;
end;
$$;

create trigger pages_lock_origin before insert or update on public.pages
for each row execute function public.lock_page_origin();
notify pgrst, 'reload schema';
