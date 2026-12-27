# BuzzingBeats module separation

## Audit and implementation

The existing account connects Supabase Auth to users. Authentication, branding, media, subscriptions, notifications, credits, Studio, analytics and QR generation serve both workspaces. The marketing home and landing route render Modules alongside the existing carousel. Dashboard uses the same cards. Opening a card saves last_workspace and opens the original overview. DashboardSidebar returns to the chooser.

Manage Your Links uses dashboard/pages, create, the page editor, products, redirect links, branding, layouts and analytics. External cards use products and redirect_links. Amazon imports retain the existing ASIN and URL path. Direct redirects and permanent addresses use existing page records.

My Store uses workspace=store, inventory, digital-products, orders and the storefront editor. Existing catalogue, stock, downloads, customer history, fulfilment, refunds and payment callbacks remain in the tree. Checkout initiation, public storefront rendering, seller actions and file delivery check availability. Payment reconciliation remains enabled for outstanding transactions.

System Settings saves both modes and per-module preview user IDs in system_settings. Preview access extends across all modes. Subscription exemptions confer no preview access. The workspace API, page creation, editor, feature checks and seller routes consult the policy.

## Compatibility and rollout

Main migration 20261227155633_module_access.sql applied successfully. The production database recorded active Links and coming_soon Store. Rollback tests before and after installation verified ordinary authenticated access, approval and revocation. Existing page IDs, addresses, QR destinations and published snapshots require no conversion.

The earlier workspace audit reported 75 pages, 99 affiliate products and 13 external links with zero mixed digital pages. Repeat that count against current data. Review null-workspace pages joined to digital_products before republishing. Retain published snapshots and obtain owner review for mixed content. Disabled Store access can interrupt existing downloads. Check outstanding purchases before rollout.

## Release roadmap

1. Validate migration and rollback on a staging copy. Exercise direct database requests, RPCs, owner verification, preview revocation, blocked accounts and both availability settings. Confirm Amazon settings survive module saves.
2. Exercise registration, returning users, stale workspace selections and direct editor URLs. Scan existing printed QR codes before and after destination replacement. Compare public URLs, analytics, legacy layouts and mobile previews.
3. Verify Amazon ASIN and URL fetches with configured credentials, manual external cards, image uploads, draft publication, plan limits and AI credit accounting. Record production error rates and redirect latency before launch.

Local verification covered the production build and the page control, permanent URL and workspace commerce suites. Signed-in browser sessions, live Amazon responses and database deployment require separate verification.

## Main verification

All 75 pages remained after migration. The preflight counted zero Store pages and zero digital products. Two existing published URLs returned HTTP 200 locally using main data. The local home returned both cards. Anonymous workspace and checkout POSTs returned 403. The three regression suites passed all 20 tests. Amazon returned HTTP 400 for the sampled partner tag. A successful import requires a tracking ID associated with the configured Creators API account. Browser verification of owner saves and physical QR scans remains open. Hosting deployment is separate.
