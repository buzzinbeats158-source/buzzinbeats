# Page templates

The Links workspace uses the Templates panel. Template previews hold a temporary ID in the editor. Apply Template updates only the design's template field through the existing draft flow. Publishing uses the existing page ID and record snapshot. Legacy designs without a template continue through BuilderView's original rendering path. Direct links and Store pages keep their dedicated flows.

The registry in src/lib/templates.ts defines stable IDs. The component map in src/components/PageTemplate.tsx and the scoped rules in src/components/templates.css define presentation. Keep old IDs renderable even after retiring them from selection. The admin Template Library stores metadata as JSON in system_settings under page_template_library. Version is a metadata label. It does not load code or pin a historical renderer. No schema migration or page backfill is needed.

The existing layouts feature flag gates selection. Free templates are available to eligible users, and Pro selections additionally require an active pro subscription. All ten start Free. The default must be available and Free. Existing selections continue to render when disabled. The original landing-layouts route redirects to My Pages.

The current snapshot includes one optional starting price, rich product descriptions, configured CTA labels and marketplace destinations. Use description lists for highlights. No dedicated original price, promotion, verification or badge field exists in the snapshot. Demo graphics and data are isolated to the chooser and admin previews.

## Local checks

Run from buzzinbeats-next with project dependencies installed. The matrix uses esbuild, Python Playwright and Chromium at /usr/bin/chromium as development tools.

```sh
npx next typegen
npx tsc --noEmit
node --test scripts/test-page-controls.cjs scripts/test-permanent-page-urls.cjs scripts/test-workspace-commerce.cjs
npx esbuild scripts/template-matrix.tsx --platform=node --bundle --jsx=automatic --outfile=/tmp/matrix.cjs
node /tmp/matrix.cjs
python scripts/template-widths.py
npm run build
```

## Staging checks before release

1. Use a staging copy of an existing published page. Record the ID, public username, slug, QR destination, SEO, publication state, view and click counts, social visibility, hidden records, order and affiliate destinations.
2. Preview every template and reload without applying. Verify no draft change. Apply one and reload. Verify the draft selection persists while the public snapshot is unchanged.
3. Publish and compare with the editor. Scan the original QR, open one marketplace action and one external link, then verify attribution, event counts and destination URLs. Compare the recorded values, allowing for these test events.
4. Verify the owner-only admin library with a verified admin session. Test Free and Pro selection, blocked access, disabling a published selection, a new-page default and a metadata edit. Verify that a disabled selection still renders on existing pages.
5. Check old pages without a template, Store pages and direct redirects. Keep published snapshots and the previous settings value for rollback.

## Comparison photos

The sample comparison and admin previews share four local WebP photographs, cropped from [Unsplash](https://unsplash.com/license). In order, they show a [mug](https://images.unsplash.com/photo-1514228742587-6b1558fcca3d), [headphones](https://images.unsplash.com/photo-1505740420928-5e560c06d30e), a [watch](https://images.unsplash.com/photo-1523275335684-37898b6baf30) and a [running shoe](https://images.unsplash.com/photo-1542291026-7eec264c27ff). These assets never populate page records. The text-free CSS background is the default cover. Custom cover images sit beneath the social controls.
