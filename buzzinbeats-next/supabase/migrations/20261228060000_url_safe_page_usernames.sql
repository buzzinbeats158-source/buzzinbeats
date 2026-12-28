begin;

-- Safe names keep their spelling. The owner suffix separates display names
-- that normalize to the same string. A double hyphen is reserved for aliases.
create function public.page_address_username(account_name text, account_id bigint)
returns text
language sql immutable strict
set search_path = ''
as $$
  select case
    when account_name collate "C" ~ '^[A-Za-z0-9]+(-[A-Za-z0-9]+)*$' then account_name
    else coalesce(
      nullif(trim(both '-' from left(regexp_replace(lower(account_name collate "C"), '[^a-z0-9]+', '-', 'g'), 48)), ''),
      'creator'
    ) || '--' || account_id::text
  end;
$$;

revoke all on function public.page_address_username(text, bigint) from public;
grant execute on function public.page_address_username(text, bigint) to authenticated, service_role;

-- Keep the installed trigger's reservation and immutability logic intact.
-- Stop deployment if an installation has a different address assignment.
do $$
declare
  original text := pg_get_functiondef('public.lock_page_public_address()'::regprocedure);
  updated text;
begin
  updated := regexp_replace(
    original,
    'select[[:space:]]+u[.]name[[:space:]]+into[[:space:]]+NEW[.]public_username',
    'select public.page_address_username(u.name, u.id) into NEW.public_username',
    'i'
  );
  if updated = original then
    raise exception 'Unsupported permanent address trigger; review its insert-time username assignment.';
  end if;
  execute updated;
end;
$$;

comment on column public.pages.public_username is
  'Permanent owner address captured when the page is created. Earlier addresses retain their original spelling.';

notify pgrst, 'reload schema';
commit;
