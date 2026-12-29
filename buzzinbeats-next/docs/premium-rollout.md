# Premium add-ons and public domains

## Scope and rollout boundary

This branch is for staging. No remote migration, payment, DNS change or deployment was performed. The connected database contains Starter, Growth and Pro. The legacy infrastructure audit covers a PHP deployment. It does not establish the current Next.js ingress or a safe staging database.

The app uses the existing Supabase identity mapping, plan matrix, workspace limits, saved page addresses, public renderer, direct-link tracking and Razorpay webhook. Credits has navigation and a Coming Soon view only.

## Prepare isolated staging

1. Identify the staging database and Next.js deployment independently. Confirm the project reference differs from production. Restore the application's full schema to an isolated instance, including the existing workspace functions, owner session, page address functions and RLS. Repository migrations alone are incomplete. Use synthetic accounts.
2. Back up staging. Review and apply `supabase/migrations/20261229000100_premium.sql` once, in a transaction, before running this app. Refresh the PostgREST schema cache. The migration creates add-ons, orders, grants, creator addresses, domain mappings and page choices. The tables deny browser roles. Only server handlers may call the new functions. Confirm permissions as anon, two authenticated creators and the application server.
3. Set the existing staging Supabase credentials and `NEXT_PUBLIC_SITE_URL` to the canonical HTTPS origin without a trailing slash. Keep the service key, Razorpay secrets and ingress credentials server-side. Set `PLATFORM_HOSTS` to comma-separated lowercase main hostnames, without ports or spaces. Include all legitimate main aliases and no creator hosts. Preserve the incoming Host and replace untrusted forwarded headers at the reverse proxy. Block direct access to the origin. Cache by hostname or disable shared caching.
4. Keep `DOMAIN_ROUTING` off and both add-ons marked Coming Soon until the ingress is prepared. Do not point any creator host at an unrestricted main application. The configured Free active page limit is separate from subscription fees. Unassigned users inherit Starter workspace limits from the existing database function. Set a positive Free limit in Pricing to allow publishing. Existing subscription, bypass and legacy page rules remain in place.
5. Under Pricing → Premium Add-ons, configure eligibility, included plans, limits, fees, tax and duration. An empty eligibility list permits every plan. Existing purchases remain valid after upgrades. Administrative grants use the legacy numeric account ID. The identifier is immutable after creation. Deactivate discontinued services. Adding a new service definition does not implement the service itself.

## Hosting contract

The implemented adapter verifies a single direct IPv4 ingress. It does not call an unconfirmed vendor API. A proxied CDN returning different IPs, IPv6-only service or a provider requiring CNAME onboarding needs a provider-specific adapter before enabling sales.

* Configure the provider or reverse proxy to serve multiple names on this same Next.js deployment, route only public content on creator hosts, and reject unknown names. Ensure TLS termination, certificate renewal and custom hostname onboarding are available. Never enable arbitrary certificate issuance for unverified hosts.
* For a purchased short zone, point a wildcard A record at the staging ingress. Provision a trusted wildcard certificate, typically with DNS-01. Configure the same bare zone under Pricing and in `VERIFIED_WILDCARD` only after testing a fresh label. No example zone is seeded.
* Set `DOMAIN_ORIGIN_IPV4` to the ingress address. Once the ingress has been independently verified, set `DOMAIN_ROUTING=on` and `DOMAIN_INGRESS_VERIFIED=yes` in staging only. Verify unknown hosts and management paths are blocked before clearing Coming Soon. Short domain checkout and activation both verify the actual hostname.
* For a custom domain add an A record for the exact hostname and the unique TXT value shown at `_buzzinbeats.<hostname>`. Remove conflicting records. Use Recheck DNS. After TXT and address verification the hosting operator must attach the hostname and provision its certificate. Recheck again. The server checks the certificate chain and host via SNI at the pinned ingress. No browser callback or admin toggle marks a custom hostname connected. Recheck after DNS or certificate changes. There is no scheduled revalidation.
* Disconnect disables routing and clears the primary flag. Remove the hostname and certificate at the provider, then remove customer DNS. Reservations are retained, including expired addresses. Transfers require ownership review. Suspension blocks traffic until an admin permits rechecking.
* The username root serves the first active published Links or Direct page by ID. Saved username/slug pairs never change. New QR downloads use the platform page ID resolver when routing is enabled. Default choices follow the account primary. An explicit choice pins a page. Expiration after grace uses a temporary redirect to the saved address when configured, otherwise the expired hostname returns 404. Redirects require functioning DNS and TLS. Review duplicate slugs for the same account across historic names before rollout. Ambiguous lookups fail closed.

## Payments

Configure the existing gateway with Razorpay test credentials and the webhook signing secret. Deliver payment.captured, payment.failed, payment.refunded and refund.processed to `/webhooks/razorpay` on the main origin. Configure `INVOICE_SELLER_DETAILS` with legal seller information. Obtain tax review before enabling real billing. The invoice shows configured additive tax, not jurisdiction-specific filing or e-invoicing.

Checkout uses two-decimal INR, USD, EUR or GBP, subject to merchant support. The server snapshots the item, price, tax and term. The database checks eligibility and amounts again. Successful signed captures extend paid time. Failed attempts can retry the same Razorpay order. Reconcile interrupted or stale checkouts against Razorpay before releasing reservations. Review partial refunds and refunds received before capture manually. There are no automatic debits. Renewal opens in the final 30 days or after expiry when enabled.

## Verification and rollback

Run `npm ci`, `npx next typegen`, `npx tsc --noEmit`, `npm run build -- --webpack` and `node --test --test-isolation=none scripts/test-{premium,permanent-page-urls,page-controls,workspace-commerce}.cjs` in Bash with Node 24. The SQL fixture is disposable PGlite. Routing tests use in-memory fixtures. Neither validates a live provider.

Before production, test in staging with two accounts and a verified admin. Publish Free pages and direct links. Buy each add-on using test payments, retry failures, replay webhooks, upgrade and downgrade with and without inclusion, verify grants and price changes, and inspect invoices. Try malformed and duplicate domains, wrong TXT, wrong certificate, recheck, suspension, disconnect, cross-account requests, multiple slugs, preferred address changes, expiration, grace, renewal and historic QR scans. Check both desktop and mobile signed-in pages. Confirm the main site retains all management paths and creator hosts cannot reach them. Record results and obtain release approval separately.

To stop sales, turn off independent purchases. Keep the webhook processing outstanding orders. To isolate routing, remove creator ingress first and then disable routing. Preserve the database and all billing records. Do not drop tables to roll back.
