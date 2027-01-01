# Product link maintenance · development verification

This change targets the staging branch at 0832fb7. The master_links migration was applied only to Buzzing Beat Staging. It contained no product rows. The migration SHA-256 is 0992c3603bd0053318d16bf9dac5dfdebc0c65edbf93167dda2e37be80280d33. Keep production isolated. The premium migration is a prerequisite.

The staging runbook prohibits live mail, scheduled jobs and real provider credentials. Use synthetic data and the test harness in this environment. Do not deploy a second worker or enable the legacy Edge schedule.

## Data and deployment order

1. For a new isolated environment, initialize a schema-only staging copy per staging.md. Compare the actual product, page, subscription and user tables with the migration. The repository migrations assume an existing Laravel schema. Verify that link is text, content_layout accepts JSON, product IDs fit bigint, every product has an owner, and page and product owners match. Investigate any exceptions before migrating.
2. Stop the previous Edge and Node schedules in staging. Apply supabase/migrations/20261229170321_master_links.sql in a maintenance window. It backfills one master per existing ID and takes table locks. No historical imports are inferred from URL, image or title. Independent duplicates stay independent. Reattach a saved product explicitly to establish sharing. Do not delete historical placements to consolidate analytics.
3. Deploy the matching staging application. Test the worker using injected fixtures. Product masters own destinations. Existing products rows serve as placements and retain their IDs, analytics, layout references and a trigger-maintained link projection for legacy reads. Owner RLS protects the new masters and events. Direct public reads of products are removed because public rendering and click tracking use the server client. Review other consumers before rollout.
4. Check master counts and page membership against the backup. Test both records and legacyRecords snapshots. The projection refreshes URL fields only for revised masters. Approved similar items additionally replace their listing metadata. The app invalidates the dashboard and public paths. The cron worker updates the database directly. Validate any upstream CDN caching separately.
5. Roll back in staging by stopping workers and restoring the matching database backup and app version together. Preserve audit data and reconcile changes since the backup first.

## Runtime configuration outside private staging

Use Node 22 or newer. Keep SUPABASE_DB_URL and the app's existing Supabase service role server-side. Use the existing scripts/check-product-links.cron entry once per minute. scripts/check-product-links.mjs processes up to ten masters serially per run. scripts/link-probe.mjs and src/lib/public-address.mjs validate and pin public IPv4 addresses at each hop. scripts/link-worker.mjs uses expiring database leases and conditional result writes. Two consecutive missing responses confirm breakage. The first retry is due after five minutes or the configured check interval if shorter. URL reuse is confined to an exact string within the batch.

Set BREVO_API_KEY and LINK_APP_ORIGIN to an isolated transactional key and the approved HTTPS app origin. Verify the existing Brevo sender and use a test inbox. scripts/link-mail.mjs groups eligible outbox rows by owner and records attempts, provider acceptance time and message ID. Digest boundaries use the database time zone. Delivery is at least once. An interrupted acknowledgement can result in a retry. Inbox delivery and bounce events require separate provider verification.

Configure the existing health feature and monitoring level, then the plan matrix in subscription-settings. Blank product and manual limits are uncapped. The fallback check interval is 1440 minutes. Email and discovery require explicit enablement. The manual recheck allowance is per master per database day. A URL replacement queues its initial verification independently of scheduled plan limits. Configure reminder hours, discovery and API calls per day and credits per discovery. Both discovery quotas count one provider request per reservation. Failed lookups can consume a reservation. Discovery debits studio_usage.credits under the same owner lock as reserve_studio_usage and leaves Studio generation and edit counts unchanged. Active premium_access capacities for link_monitoring and smart_recovery extend the plan limits. No add-on prices or paid rights are seeded.

## Smart Link Recovery

Discovery is off by default. Only configure an approved provider that authorizes this use and the storage of selected listing data. Set LINK_DISCOVERY_URL to its HTTPS endpoint, LINK_DISCOVERY_TOKEN to a server bearer token, LINK_DISCOVERY_HOSTS to comma-separated exact approved hostnames and LINK_OFFER_SECRET to a strong independent signing secret. The worker needs the provider configuration too. The existing Amazon India importer remains restricted to development owner tests. Amazon hosts are excluded from this adapter. No scraping or substitute tracking ID is used.

The adapter receives a POST with a listing URL stripped of query and fragment. It must identify the exact source from that path and return a source object and items array. See src/lib/recovery.mjs and scripts/test-master-links.mjs for the contract. Identifiers are strings. A verified available same-host canonical listing with a matching identifier and portable query may qualify for automatic repair with plan permission and creator opt-in. The worker also checks HTTP reachability. Other offers require approval of a signed five-minute preview. Different-product suggestions require a single destination, matching currency and category and explicit unavailability of the source. This guard avoids retaining other stores for an unrelated product. Unknown stores use manual replacement. Manual same-host edits preserve common affiliate keys. Inspect provider-specific tracking when changing hosts.

## Verification and release gates

Run npm ci, node scripts/test-master-links.mjs, npx next typegen, npx tsc --noEmit and npm run build -- --webpack. The embedded PostgreSQL fixture tests migration, shared attachments, snapshots, isolation, stale writes, status classification, mock Brevo delivery, quotas, recovery decisions, affiliate parameters and metadata. It does not establish compatibility with the actual hosted schema or prove real delivery.

Before production, repeat all acceptance scenarios with authenticated staging creators and a signed-out visitor. Check page and QR routing, custom domains, click history, unpublished editor changes, concurrent saves, job restarts, rate limits, real email delivery and digest timing, approved provider licensing, credit billing and plan changes. Test restoration and inspect the existing admin and client policies under Supabase roles. Keep production deployment blocked until verified.

## Implementation map

- Dashboard routes in src/app/dashboard/link-monitor, layout.tsx, pages/page.tsx and pages/[id]/page.tsx handle account totals, page references, search, filters and repair deep links. PageContentManager, PagesTable, ProductForm and saved-products.ts distinguish intentional reuse from duplication.
- src/lib/data/products.ts, commit-links.ts and master-links.ts perform placement and repair actions. src/lib/recovery.mjs gates proposals, preserves tracking and rejects ambiguous automatic selection.
- src/app/dashboard/settings/page.tsx manages notifications and recovery consent. The protected subscription-settings page, PlanMatrixForm and src/lib/data/subscription-settings.ts expose and validate plan rules.
- The migration adds product_masters, link_events, link_preferences, link_mail, the link_schedule view, placement ownership constraints, snapshot triggers, an attachment RPC, revision-checked replacement and quota reservations. scripts/test-master-links.mjs uses the PGlite development dependency in package.json and package-lock.json.
- The existing Node cron entry runs the rewritten check-product-links.mjs. The old supabase/functions/check-product-links/index.js returns HTTP 410 in this branch to avoid concurrent legacy writes after rollout.

## Local acceptance evidence

| Scenario | Result and scope |
|---|---|
| One master on four pages | Passed in embedded PostgreSQL. A separate React fixture showed one row and four page references. |
| Repair and publication preservation | Passed for snapshot destinations, original published title, unpublished draft fields, slug, QR field, publication flag and click count. Real QR scanning, domains and click routing remain staging checks. |
| Editor and monitor | Verified the shared transactional editor path. Interactive Chromium fixtures at 320, 390 and 1440 pixels opened the page list and repair dialog, changed one of two destinations and checked both outgoing URLs using a mock action. |
| Broken and restricted links | Mocked repeated 404 responses triggered one simulated Brevo acceptance. Two 410 incidents grouped into one daily digest. HTTP 403 remained access restricted. A later successful redirect queued recovery. |
| Recovery | Fixture assertions covered matching identifier, creator opt-in, query preservation, similar item exclusion from automatic repair, approved metadata projection and quotas. No live marketplace calls. |
| Concurrency and isolation | A second worker skipped a leased product. A stale probe and stale edit could not overwrite a newer URL. Cross-owner attachments failed, owner reads were scoped and equal historical URLs stayed separate. |

The local Next.js webpack build passed with dummy loopback Supabase settings and a cached local font fixture after an initial missing Supabase URL stopped prerendering. The fixture build is for verification only. TypeScript and targeted ESLint passed. Live email, marketplace and authenticated hosted browser sessions remain separate checks. The staging build uses BB_ENV=staging and its locked loopback fallback.

## Hosted staging results

The Supabase ledger records master_links as 20261229170321. Schema checks verified RLS on all four new tables and the service-role restriction on replacement. In a rolled-back transaction using the existing synthetic reviewer, create_workspace_page and create_product created four published pages and a product. Three saved attachments produced one scheduled master. A two-store repair changed all four snapshots, retained the draft marker, slugs, publication state and click counts, and recorded four affected pages. The manual queue rejected duplicate and over-limit requests. A synthetic two-credit plan allowed one two-credit discovery, rejected the second, and consumed zero editor uses. The post-test query found zero fixture pages, masters, plans, messages or ledger entries. These are database integration checks. They do not verify a browser login or live delivery.

## Links & Products dashboard

The dashboard uses the owner-filtered `dashboard_link_items` view from
`20261231120000_links_products.sql`. Apply that migration before running the
matching app or cron. The staging schema and ledger were inspected read-only.
The hosted ledger uses some different timestamps for brand changes. Compare
the target definitions and ledger before applying the new migration, and
avoid replaying earlier migrations.

Product destination updates still use `replace_links`. Shared title,
description and image edits are separate transactions. They compare the
placement metadata token, require explicit confirmation when existing values
differ for the edited field, and write the prior values to
`product_metadata_events`. The snapshot update affects only the edited
field of existing records. New attachments go into the page draft. The
dashboard can detach draft-only placements without click history. Published
or historical placements are managed in the existing editor.

Redirect health is independent of product capacity. The worker monitors the
first 10 eligible active, published direct or external links per owner, in
redirect ID order, on plans with monitoring enabled. This is an additional
fixed allowance. A redirect check uses the plan check interval and a separate
per-redirect daily manual allowance derived from the plan manual setting.
Product capacity, premium product add-ons and product manual quotas are
unaffected. Redirects outside the automatic allowance show Not monitored.
The existing cron reserves up to three additional redirect jobs per run,
after the existing product batch. It uses the same probe and classification
rules and honors shared alert, reminder and digest preferences. Redirect
email is delivered through the existing Brevo transport.

Run `node scripts/test-links-products.mjs` and
`node scripts/test-master-links.mjs` locally. They use synthetic databases,
probes and email delivery. Keep scheduled workers and live delivery disabled
on private staging.
