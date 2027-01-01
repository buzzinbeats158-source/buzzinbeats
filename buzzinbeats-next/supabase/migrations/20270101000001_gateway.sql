create table public.gateway_credentials (
  environment text primary key check (environment in ('production','staging')),
  key_id text not null,
  key_secret text not null,
  webhook_secret text,
  checked_at timestamptz,
  connected boolean
);
alter table public.gateway_credentials enable row level security;
revoke all on public.gateway_credentials from public, anon, authenticated;
grant select, insert, update on public.gateway_credentials to service_role;

alter table public.custom_domain_purchases add column checkout_id text, add column capture_id text;
create index domain_checkout_idx on public.custom_domain_purchases(checkout_id);
update public.custom_domain_purchases set expires_at=now() where payment_provider='demo' and payment_status='pending';
