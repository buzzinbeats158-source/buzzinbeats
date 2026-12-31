# Brands & Domains rollout

The dashboard sidebar opens `/dashboard/brands-domains`. The old
`/profile/branding` URL redirects to it. Apply
`20261230165701_brands_and_domains.sql` after the permanent-address, premium,
master-link, subdomain, and term migrations. Keep the application and schema
versions together during rollout. The migration uses one transaction and
skips a repeat application after that transaction commits.

The migration copies public branding into independent default profiles.
It attaches eligible Link Management pages without changing their template
preferences and captures the switches used by the older section-based
renderer. Store pages and account profile settings stay outside the migration. Legacy paid subdomain roots and existing premium
choices remain usable. Premium hosts retain their previous routing until
their owner associates them with a brand.

Run this report with a staging database role authorized to inspect accounts.
It lists legacy roots without a matching owned page, brands with multiple
active subdomains and no primary, and premium hosts awaiting association.

```sql
select user_id, hostname, reason
from public.brand_migration_review
order by user_id, hostname;
```

## Addresses and payment recovery

The original address comes from `public_origin`, `public_username`, and
`slug`. Downloads encode `/api/public-qr/[id]` on that saved platform origin.
QR previews for unsaved pages are provisional. The preferred sharing address
can change independently. Path reservations stay attached to their original
page after reassignment. Deleting a page keeps the reservation, which prevents
a later page from inheriting an existing address.

The existing Razorpay order and credit records still hold the payment and
balance. A named checkout holds the name for one hour. Verify payment from
the checkout or from the pending order in Brands & Domains. Activation and
credit consumption commit together. A capture that arrives after the name
becomes unavailable remains a paid credit. Retry activation or apply the
credit to another available domain. An old Razorpay checkout can still
settle after its reservation expires.

Brand limits live under Premium Add-ons in Subscription Settings. Empty
limits retain unrestricted capacity for the new controls. Lowering a limit
applies to new writes. Existing domains continue to use the existing
premium entitlement checks and expiration rules. Separate renewal pricing
falls back to the configured purchase price for the same term.

## Validation and rollback

Use `BB_ENV=staging` for a feature deployment. Staging domain routing is
disabled by default. For isolated routing tests, set
`STAGING_DOMAIN_ROUTING=on` with the verified staging Supabase configuration,
Razorpay test keys, and authorized test ingress. Retain the staging access
gate. Route tests can supply the test hostname directly to an isolated local
ingress without changing public DNS.

Run the five focused regression scripts and the transaction-wrapped SQL
checks before rollout. Measure cold and warm requests for the original URL,
branded URL, and QR resolver on the authorized staging ingress. Record the
response status and redirect destination alongside timings. The route
resolver reads current publication and domain authorization on each request.

If rollout stops before customers write new assignments, roll back the
application release and leave the additive schema and existing address
triggers in place. Once customers use new addresses, retain the new resolver
while pausing branding and new checkout writes through the feature and
pricing settings. Rolling the resolver back further would make newly issued
paths unavailable. Export the new tables and reconcile those paths before
any future schema removal. Keep the QR entry point available during a
rollback.

## Staging preflight for brand management

The active-name report found one group of four on staging. Run this again before
finalizing uniqueness. Compare connected pages, domains and default flags in
each detail view. Rename each distinct identity or explicitly archive unwanted
profiles after reviewing transfers. Never merge IDs by matching names.

    select user_id, lower(btrim(branding->>'name')), array_agg(id)
    from public.brand_profiles where status='active' group by 1,2 having count(*)>1;

The migration guards new names under the account lock while legacy duplicates
remain editable. Once the report is empty, add a unique index on the same
expressions for active rows.

Current QR downloads use saved public_origin + /api/public-qr/{numeric page id}.
The 307 resolver checks publication and delegates to qrDestination, including
Direct Link behavior. Earlier printed payloads cannot be inventoried from code
alone. Preserve /{public_username}/{slug}, legacy roots, creator hosts and
paid host/path reservations even when branding changes. Staging test links
use /test-subdomains/{label}/{path}. Expiry can suspend host access. Never
recycle the hostname. Existing primary-switch and activation RPCs migrate
followers, and ordinary assignment clears address choices. Pin existing
addresses before changing primary and keep identity-only writes separate.

## Staging checkout and reminders

Apply `20261231010000_brand_order_recovery.sql` to the isolated staging
database before deploying the matching application. Re-run the duplicate-brand
and migration-review queries above. Existing allocated hostnames and
historical paths remain reserved.

New paid orders require a staging build, `BRAND_PAID_CHECKOUT=on`, Razorpay
test credentials and the corresponding purchase or renewal pause cleared in
Premium Add-ons. Keep the flag unset in ordinary staging to exercise free
test activation. Existing test orders can be checked and activated independently
of whether new checkout is paused. A checkout reference beginning with
`brand_` is a reserved request awaiting a provider order. Check Payment uses
its provider receipt to recover an order if the create request returned an
ambiguous result. If it remains unresolved, reconcile that receipt with the
test gateway before releasing or replacing the request.

`scripts/brand-expiry-reminders.mjs` exposes the staging capture job. Supply an
isolated database pool, staging app origin, a controlled email address and a
capture adapter that writes to the harness using the provided transaction client.
Use the same adapter and database when rerunning the job to verify deduplication.
The job produces Brevo-shaped messages for review and does not call Brevo.
