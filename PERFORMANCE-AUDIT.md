# BuzzinBeats performance audit

**Recommendations only.** The strongest measured opportunity is the global icon font. The highest database priorities are repeated Links and Products reads and the redirect path. Database priorities reflect frequency and query structure. Hosted latency remains unknown.

## Measurement scope

The documented staging.buzzingbeats.com failed DNS resolution from this host. Hosted staging, Vercel logs, field vitals, live Postgres plans, authenticated sessions and actual R2 delivery remain unmeasured. Completing that work requires a reachable staging deployment with isolated services, seeded customer and admin accounts and test checkout. No production changes or optimization experiments.

Reviewed the current buzzinbeats-next working tree including pending edits (70 page and 29 route entry files inventoried). Paths below start there. Runtime coverage is sampled. Legacy archives and other deployment variants were outside this Next.js build.

Isolated copy without local env files, BB_ENV=staging, localhost Supabase fallback, Next 16.3.3 build --webpack then next start on 127.0.0.1:4172, Node 24.18, Windows Chrome 159. Compile 63 s, type checking 37.8 s. Webpack differs from the default build script. Lighthouse 13.9.1 mobile simulated throttling, fresh Chrome profiles, external fonts enabled. Small samples, machine load uncontrolled, staging badge present. No field INP or percentile claims.

|Route/run|Performance /100|FCP s|LCP s|TBT ms|CLS|Transfer MB|
|---|---:|---:|---:|---:|---:|---:|
|/landing 1|63|1.51|1.51|7608|0|1.506|
|/landing 2|65|1.25|1.25|6023|0|1.506|
|/login|44|1.50|8.75|3070|.0025|1.454|

Chrome DevTools Protocol via Puppeteer, cache disabled, 390 × 844, sampled 950 ms after load. Encoded JS resource bodies in decimal kB, excluding document and headers. All successful samples had 390 px document width and zero /api/ resource entries during observation. This excludes server calls and later interactions.

|Route|Status|JS kB|Warm median ms to headers|
|---|---:|---:|---:|
|/landing|200|147.6|37|
|/about|200|219.0|30|
|/support|200|225.9|19|
|/login|200|221.7|17|
|/register|200|218.5|13|
|/dashboard guest|307|—|6|
|/api/me guest|401|—|16|

Timing used Node fetch, manual redirects, one discarded request then five sequential GETs per route, rounded milliseconds. Landing returned private, no-store. /pricing failed with “Could not load plan limits” and a separate HEAD took 7.10 s (500). Exclude from normal timings. Its plan lookup requires a working database. Dashboard timing covers only the guard.

## Findings and recommendations

Benefits are projections. Priorities consider frequency, cost and confidence. No critical production incident established.

### High — public payload and responsiveness

* **Icons.** src/app/layout.tsx loads the Google Material Symbols variable stylesheet globally. Lighthouse recorded 1,146,791 bytes from fonts.gstatic.com on each successful Lighthouse page, 76% of landing transfer and 79% of login. Even the staging badge uses an icon. Inventory dynamic names, subset and self-host equivalent glyphs or use matching SVGs. A 50 kB replacement would save about 1.10 MB per cold load. Check variable fills, missing glyphs, text fallback, licensing and visual parity across admin and creator pages.
* **Blocking time needs attribution.** The largest tasks were unattributed (6,905 and 5,365 ms landing, 3,447 ms login). First landing main thread included 8.46 s Other and 2.23 s style/layout. src/app/(marketing)/landing/page.tsx:133 onward runs continuous marquee, glow and orbit animations. Capture traces with font decode, paint and layout events on a real phone, then isolate animation and font costs independently. Pause offscreen animation only if profiling supports it. Preserve visible timing. Potential benefit is less input delay. No evidence assigns the entire task to React, fonts or animation.

### High — repeated and sequential database work

* **Links and Products.** src/app/dashboard/links-products/page.tsx:88–161 issues up to nine exact counts before the list, then resolves preferred addresses per direct item and loads supporting data. src/lib/data/dashboard-rows.ts loops in 1,000-row windows over eligible pages and selected items’ histories. Table.tsx:80 requests up to 120 route refreshes/hour per continuously visible collapsed tab. link-monitor/Monitor.tsx:152 also refreshes every 30 seconds. Batch filter totals under the caller’s RLS, request latest relevant events per ID where sufficient, load picker data on demand and refresh changed rows only. Nine counts could become one. Verify filters, focus, freshness, pagination and expanded edits.
* **Scan and click latency.** src/app/link/track/[linkId]/route.ts:18–34 reads link then page before writes. src/lib/track-redirect-link.ts:11–50 gates the 307 on link, owner, conditional subscription/free eligibility, published listing and two parallel writes. The click update uses a previously read value, risking lost concurrent increments. src/app/api/public-qr/[id]/route.ts:7–11 resolves a page then its destination. Measure each branch. Combine authorized reads and atomic accounting in a transactional operation where equivalent. Expect fewer network round trips. Preserve permanent IDs, HEAD semantics, blocked owners, expiry, URL validation, device destinations, analytics and no-store responses. Test parallel scans and legacy QR fixtures.
* **Public creator pages and domains.** src/app/custom-domain/page.tsx:18,23 resolves the same host for metadata and rendering. src/lib/data/custom-domain.ts:8 queries paid verified assignments. src/components/PublicPageContent.tsx:49–77,120–126 independently resolves branding and awaits subscription then plan. src/lib/premium/public-destination.ts:39–46 checks branding before domain choices. Measure actual duplicate queries and share identical reads within a request keyed by tenant and host. Expect one fewer assignment lookup when both execute. Retest ownership, unpublishing, expiry, fallback, store and canonical metadata. Keep routing decisions current.

### Medium — authenticated screens and server costs

* **Sessions and flags.** src/proxy.ts:44–51 and src/lib/supabase/proxy.ts perform feature checks on selected paths and auth.getUser on matching requests after exclusions. src/lib/data/current-user.ts uses React cache within rendering. src/lib/data/features.ts can additionally read settings, subscription and plan. Trace proxy and route separately before consolidating repeated identity reads. Keep authoritative validation, cookie rotation, revocation and private responses. Guest timings do not measure token validation.
* **Dashboard.** src/app/dashboard/page.tsx:16–42 runs five parallel reads including two exact counts and an unpaginated views reduction. Row limits can truncate totals. Aggregate by owner and workspace under RLS, keeping top-five lists bounded. Expect constant-size totals and fewer transferred rows. Compare null workspaces, deleted records and accounts above the API cap.
* **Admin.** src/app/manage-*/(protected)/coupons/page.tsx:41–60 combines paged results, exact counts and discount rows. users/[id]/page.tsx:44 loads subscription history beside totals. Measure large histories and summarize where only totals are displayed. Keep admin authorization and verify redemption totals and history access.
* **Brands and Domains.** src/app/dashboard/brands-domains/Dashboard.tsx:160–179,287–297 can call eligiblePremiumHost for each unmatched connected host. Batch entitlement reads to reduce bursts. Verify paid access and ownership per host. Lines 68–83 buffer, resize and upload images. Measure memory and Sharp duration before changing concurrency.
* **Pricing, subscriptions and payments.** src/app/(marketing)/pricing/page.tsx:105–113 serializes plan, user, flags and conditional storage. Overlap independent plan and identity reads after verifying dependencies. src/app/api/payments/create-order/route.ts:9–69 and verify/route.ts:36–175 mix provider calls and database operations. api/premium/route.ts already uses premium_settle. Instrument provider and DB spans separately. Consider transactional settlement only after replay, signature, amount, coupon and webhook race tests. Benefit depends on provider time. Never retry charges for benchmarking.
* **R2.** src/lib/storage/r2.ts:26–29 supplies content type without explicit public CacheControl. Edge rules may override defaults. Inspect actual Age, ETag, cache status and bytes for repeated public images. Use long-lived immutable caching solely for versioned public objects. Test replacement and deletion. Keep private signed downloads and broadcast objects access-controlled. Expected benefit is fewer repeat transfers.
* **Database and Vercel.** No matching CREATE INDEX statements surfaced in the local Supabase migrations search. Live index coverage is unknown. Inspect pg_indexes and pg_stat_statements on staging, then read-only EXPLAIN (ANALYZE, BUFFERS) for representative SELECTs under real roles. Check pages by user_id and descending views for live rows, products by user_id and clicks, link_events by master_id and descending id, and underlying dashboard_link_items relations. Verify existing composite indexes and RLS plans first. Extra indexes increase write cost. Compare Vercel cold/warm function duration, region to Supabase RTT, memory and upstream spans before considering placement changes.

### Low — client profiling and splitting

src/app/dashboard/pages/create/page.tsx:66–189 requests brand options, account context and edit details separately. Slug and QR work already debounce at 350/300 ms with aborts. Check overlap with src/app/api/me/route.ts and api/pages/route.ts before sharing context. Profile typing, QR changes and table refreshes with React Profiler before isolating state. No redundant commit count established. src/components/PageContentManager.tsx already splits forms and RichTextEditor.tsx defers emoji selection. Largest observed emitted root JS chunk was 302,705 bytes raw. Check route coverage before further splitting. Additional chunks can delay first editor use. Test keyboard, focus, form state and narrow devices.

## Approval-gated roadmap

1. Restore hosted staging access and confirm build parity. Seed small and large tenants, expired and active subscriptions, admin, public creator pages, branded hosts and permanent QR fixtures. Record five cold mobile and desktop runs per page plus warm visits and 30+ safe reads per route. Capture p50/p95, query counts, transfer, long tasks, React commits and field LCP/CLS/INP where available.
2. After approval, trial icon subsetting alone and compare identical runs. Target at least 1 MB less cold transfer with visual parity. Profile unresolved blocking independently.
3. Change polling and aggregates separately, then request-scoped public lookups and redirect accounting. Compare DB calls, rows and tail latency per increment. Revert any change that alters authorization, counts or destinations.
4. Validate index candidates, public asset headers and regional latency with staging evidence. Address admin, editor and payment work only against measured traces. Use test-mode payment fixtures. Keep private data out of shared caches and retain RLS throughout.

## Tool provenance

Supabase Postgres best practices already installed via plugin. Installed selected Markdown skills from addyosmani/web-quality-skills afa8da9 and vercel-labs/agent-skills 18e8440 under ~/.agents/skills after checking file types and command references. Used their field/lab distinction, waterfall, splitting and index guidance. Installed Chrome DevTools MCP 1.17.0 in temporary bbaudit72/diagnostics with lifecycle scripts suppressed, Node 24 compatible, npm audit reported zero known vulnerabilities. Verified CLI flags for isolated profiles, disabled usage statistics and CrUX. No persistent global browser access configured. Measurements used direct Chrome DevTools Protocol and Lighthouse. Local Lighthouse JSON files are in the temporary diagnostics directory. No application dependency changes.
