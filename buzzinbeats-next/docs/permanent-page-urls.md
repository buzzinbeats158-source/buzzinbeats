# Permanent page URLs

Each page stores its HTTPS origin, public username and slug at creation.
The database locks all three fields and the owner. Profile renames and domain assignments never change those saved fields.
Page titles, content, publishing, QR appearance and analytics remain editable.

## Changing domains

Apply `20261229000000_permanent_page_origins.sql` once before deploying the
origin-aware application. The historical origin for Buzzinbeats is
`https://buzzinbeats.com`. For a new domain, configure DNS, TLS and public
routes first. Then replace `public.new_page_origin()` in a new migration
with the new lowercase HTTPS origin without a trailing slash. Keep previous
hosts serving the same public routes. Changing NEXT_PUBLIC_SITE_URL alone
does not change the page creation domain.

The original platform address uses the saved fields and never falls back to
the owner’s current name. URL segments are encoded individually to support
spaces, Unicode and punctuation.

New downloads encode the stable `/api/public-qr/[id]` endpoint on the saved
platform origin. An unsaved page’s QR preview is provisional because the page
does not have an ID yet. The saved page preview and download use the same
destination.

The preferred sharing address can be a branded hostname and path. An eligible
original landing URL temporarily redirects to that address. When the domain
expires or disconnects, the original address and permanent QR still reach
eligible content. Previously distributed original URLs, tracking links and
subdomain roots remain valid under their original authorization rules. See
[Brands & Domains rollout](brands-and-domains.md).

## Rollout

Apply `supabase/migrations/0007_permanent_page_urls.sql` **before** deploying this
application version. Use the project's established SQL runner from this folder:

```powershell
node scripts/apply-migration.js supabase/migrations/0007_permanent_page_urls.sql
```

The migration runs in one transaction, captures each existing page's current
address without changing its slug, and installs an insert/update trigger. The
trigger also covers the existing `create_page` RPC and direct database writes.
It captures the current owner name on insert and rejects later changes to the
name, slug or owner. A partial unique index prevents collisions across current
pages while retaining the legacy duplicates among soft-deleted pages. An
ambiguous address among current pages aborts the entire migration instead of
silently renaming an existing link. Coordinate the schema/application rollout
with profile and page writes paused until both are ready.

This freezes the addresses that exist at migration time. A name removed before
this feature was installed cannot be reconstructed from the current users/pages
records; recovering an already broken historical URL requires its original name
and a verified page mapping.

## Verification

```powershell
node --test scripts/test-permanent-page-urls.cjs
npx --no-install tsc --noEmit
```

The application regression tests cover renamed accounts, new addresses, name
reuse by another account, QR destinations, special characters, public visibility
rules, immutable edit requests and ownership checks.

With the migration applied, run `supabase/tests/permanent_page_urls.sql` to
verify the real insert trigger, name snapshots, uniqueness and immutable
columns. Tests use negative fixture IDs and roll back every test row and
mutation without advancing sequences.

On 2026-10-27, the live database connection became available. The migration
and database regression checks passed in a rolled-back dry run before the
migration was applied. All 61 existing pages retained their original addresses.
The legacy duplicates involving soft-deleted rows were preserved. The API
confirmed page 64 has `public_username = 'ballu'`, and the original public URL
`https://buzzinbeats.com/ballu/the-gift-of-wonder` returned HTTP 200 with the
page's content. The accidental `/undefined/the-gift-of-wonder` URL returned 404.
