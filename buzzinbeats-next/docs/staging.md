# Private staging runbook

The only deployment branch is `staging` in buzzinbeats158-source/buzzinbeats. Vercel already reports preview builds for this branch under buzzinbeat/buzzinbeats-next. Keep production on main. Use Vercel's Git integration for every push, without a second deployment job or deploy token. Set the project root to buzzinbeats-next. Preview deployments need the Vercel Git system variables. Explicitly set BB_ENV=staging in Preview for the staging branch only. Do not put staging secrets in Production or shared Preview settings.

## Access and DNS

The requested host is staging.buzzingbeats.com. Its parent uses GoDaddy nameservers. Production uses a different spelling, buzzinbeats.com, and Cloudflare. Confirm control before assigning any hostname. Assign the exact hostname to the staging Git branch under Vercel Domains, never to Production. Add the CNAME for staging and verification TXT values shown by Vercel at the authorized DNS provider. Wait for HTTPS and verify the branch assignment. Enable Vercel deployment protection on previews, including aliases and historical builds. The app also guards pages, APIs and static files with HTTP Basic auth, username review, and sends noindex headers. Missing setup returns 503. Never use a shared production account or password.

Configure these branch-only values via encrypted settings. Redeploy after changing build-time variables.

- STAGING_ACCESS_PASSWORD (unique, at least 24 characters), STAGING_SUPABASE_REF, STAGING_SUPABASE_ANON_KEY (public), STAGING_SUPABASE_SERVICE_ROLE_KEY (secret).
- STAGING_RAZORPAY_KEY_ID (rzp_test_ only), STAGING_RAZORPAY_KEY_SECRET, STAGING_RAZORPAY_WEBHOOK_SECRET. Use a separate test-mode gateway. Basic auth blocks unsolicited callbacks. Replay signed test events through an authenticated staging client or configure a separately reviewed webhook ingress before end-to-end checkout.
- STAGING_R2_ENDPOINT, STAGING_R2_PUBLIC_BUCKET, STAGING_R2_PRIVATE_BUCKET, STAGING_R2_PUBLIC_URL, STAGING_R2_ACCESS_KEY_ID, STAGING_R2_SECRET_ACCESS_KEY. Use isolated buckets with bucket-scoped keys. Never reuse production buckets.
- Remove inherited production secrets, workers, Studio and Amazon credentials from previews. No live SMTP, Brevo, OAuth social or scheduled jobs. Disable Supabase signups and route Auth SMTP into an isolated test mailbox with no external delivery. Set Site URL to https://staging.buzzingbeats.com and allow exactly /auth/callback and /reset-password on this origin. The app blocks registration, password emails and invitations in staging.

## Database initialization

Use an approved separate project with the same PostgreSQL major version. Never restore records from production. Use a recent reviewed schema-only export (PostgreSQL 17 pg_dump --schema-only --schema=public --no-owner). Do not restore Supabase-managed auth or storage tables. Review functions, defaults, role grants, extensions and policies for embedded production identifiers, credentials or network destinations before restoring. Enable the matching extensions first. Recreate application-owned storage policies separately and compare their definitions. No auth.users trigger was found. Do not copy Vault secrets, customers, payments, logs, storage objects or cron schedules. The historical migration directory cannot bootstrap this schema by itself.

Compare schema-only dumps for tables, constraints, indexes, functions, triggers, RLS and grants before seeding. Production inventory at inspection was 48 public tables and 37 policies across public and storage. The bootstrap counts are drift checks, not a full schema comparison.

On a trusted workstation set STAGING_DB_PASSWORD, STAGING_REVIEW_PASSWORD (24+ characters) and CONFIRM_EMPTY_STAGING equal to the staging project ref, plus the staging Supabase variables above. Run node scripts/staging-bootstrap.mjs from buzzinbeats-next with direct TLS DB access. This is a one-time script for a fresh project. It checks the empty target, applies the premium migration, overrides new_page_origin, creates public-uploads and digital-products buckets and seeds reviewer@example.invalid. It tests password login, profile ownership and the origin RPC. If interrupted inspect the target before retrying. No production connection or production DB password is used. Configure synthetic plans via the existing plan seeder after provisioning a separate authorized test admin. The existing owner check pins the production identity and needs a staging-specific owner policy before admin testing.

Deploy the checked-in check-product-links Edge Function to the staging ref only, with its existing x-monitor-token validation and a freshly generated 64-character product_monitor_token in staging Vault. Do not enable a schedule or copy real URLs. Compare its version to production. Use synthetic links only.

## Release approval

1. Assign a unique timestamp to each schema change. Compare the migration ledger to the target. Record checksums and the tested Git SHA. The unapplied premium migration is 20261229000100. The earlier 20261229000000 is for permanent origins only. Never replay the full legacy directory.
2. Apply reviewed migrations on staging only. Exclude bootstrap SQL, test users, environment settings and sample content. Run tests, verify unauthenticated denial on aliases, noindex, the orange banner, password login, page creation, publication, QR destinations, RLS, storage and test payments. Record results.
3. Require owner approval of the exact migration checksums and commit after staging validation. Verify a recoverable production backup, compatibility and rollback steps. A separate authorized operator applies only the approved forward migrations transactionally and records them in the production migration ledger. No production credentials belong in staging CI. No automatic database promotion or branch merge.
4. Verify schema and RLS, then release application code via the approved main merge. Smoke-test the main site. On failure stop the release and roll back the application or use a reviewed corrective migration. Never overwrite production with the staging database.
