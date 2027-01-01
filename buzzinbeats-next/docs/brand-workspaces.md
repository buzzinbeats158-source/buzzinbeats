# Brands and domains rollout

The application expects migration 20270102000000 after the gateway and brand order recovery migrations. Apply to a disposable staging copy first. The migration uses one transaction, assigns persistent domain IDs and backfills active accounts. Allow a maintenance window for table locks. Preserve a snapshot and record the before and after results below.

## Preflight

Review any overlapping legacy homepages and paid hosts. Keep existing identities and reservations. Resolve ambiguous ownership manually before enabling new purchases.

```sql
select d.name, d.user_id, s.user_id as slot_owner, s.payment_status
from public.brand_urls d join public.custom_domain_purchases s on s.hostname=d.name||'.15bzz.com';
select user_id, lower(trim(branding->>'name')), count(*)
from public.brand_profiles where status='active' group by 1,2 having count(*)>1;
select u.id,count(b.id) from public.users u left join public.brand_profiles b
 on b.user_id=u.id and b.is_default and b.status='active'
where not coalesce(u.is_blocked,false) group by u.id having count(b.id)<>1;
select p.id,p.user_id,p.brand_id from public.pages p left join public.brand_profiles b
 on b.id=p.brand_id and p.user_id=b.user_id and b.status='active'
where p.workspace in ('links','direct') and p.deleted_at is null and b.id is null;
select count(*) from public.brand_domain_paths;
select count(*) from public.creator_domain_paths;
```

Blocked accounts provision when unblocked. Existing links to archived identities require individual review. Preserve the legacy rendering marker until an explicit brand change. Check existing platform slugs, QR destinations, homepage IDs, branded paths and paid order counts against the snapshot.

## Local checks

Run from buzzinbeats-next with locked dependencies installed. The fixture uses embedded PostgreSQL with a minimal legacy schema and a stub for underlying page insertion. It never contacts Supabase.

```sh
npm install --prefix /tmp/brand-check @electric-sql/pglite@0.6.4
NODE_PATH=/tmp/brand-check/node_modules node scripts/test-brand-workspaces.mjs
npx next typegen
npx tsc --noEmit
BB_ENV=staging npm run build -- --webpack
```

## Staging checks and rollback

Verify private R2 access, onboarding with branding disabled, concurrent profile retries, draft restoration with a QR logo, payment interruption, duplicate callbacks, refund and activation failure with gateway test credentials. Check homepage and branded path behavior for both product types. Monitor paid orders with unused credits, routing errors and rejected assignments.

Before commit, a failed migration rolls back automatically. After commit retain the new IDs, receipts, legacy markers and assignments. Roll back application traffic only to a compatible build. Older clients offering unbranded pages or unrestricted transfers are incompatible with the new guards. Reconcile new writes and payments before considering a snapshot restore.
