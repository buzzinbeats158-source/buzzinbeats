# BuzzinBeats landing page audit

Local staging preview, January 1, 2027. Open either screen width for a full-page capture. The sample page uses the platform logo, sample creator copy and a common product set. Measurements cover a 1440 × 900 desktop and 390 × 900 phone viewport.

| Template | Desktop | Mobile | Cover and identity height, desktop / mobile | Proposed refinement |
|---|---|---|---|---|
| Signature | [Desktop](signature-1440.png) | [Phone](signature-390.png) | 112 / 160 px | Keep horizontal cards. Let social icons wrap below the identity before they squeeze the bio. |
| Storefront | [Desktop](storefront-1440.png) | [Phone](storefront-390.png) | 112 / 116 px | Align catalogue actions at the bottom of each row and allow long prices to wrap. |
| Spotlight | [Desktop](spotlight-1440.png) | [Phone](spotlight-390.png) | 112 / 118 px | Keep the first product prominent. Promote the next visible item if the lead item is hidden. |
| Monochrome | [Desktop](monochrome-1440.png) | [Phone](monochrome-390.png) | 112 / 116 px | Keep the high contrast palette and give keyboard focus a visible outline on both surfaces. |
| Editorial | [Desktop](editorial-1440.png) | [Phone](editorial-390.png) | 112 / 121 px | Preserve alternating features on desktop and align reading and keyboard order on phones. |
| Bento | [Desktop](bento-1440.png) | [Phone](bento-390.png) | 108 / 137 px | Keep the sage tiles. Collapse unused grid tracks when links or imagery are absent. |
| Luxe | [Desktop](luxe-1440.png) | [Phone](luxe-390.png) | 112 / 158 px | Retain the boutique typography. Reduce padding around stacked identity details before reducing text size. |
| Vibrant | [Desktop](vibrant-1440.png) | [Phone](vibrant-390.png) | 112 / 116 px | Keep the bold palette and test button contrast with custom brand colours. |
| Compact | [Desktop](compact-1440.png) | [Phone](compact-390.png) | See captures | Preserve directory density with at least 44 px tall primary actions. |
| Horizon | [Desktop](horizon-1440.png) | [Phone](horizon-390.png) | See captures | Keep panoramic crops and test portrait uploads with a focal point near the edge. |

## Changes applied locally

The shared header now groups brand details together. A separate H1 and description follow the cover. The gallery action reads Preview and opens a new tab. Demo branding uses BuzzinBeats. Sample products and social destinations are illustrative. Creator data remains the source for published pages.

## Recommendations awaiting approval

1. **Disclosure and ordering.** PageTemplate inserts CommissionNotice above products and PublicLandingPageFooter repeats it. Staging flags every referenced product. The workspace checks tagged Amazon links. Confirm the intended affiliate rule across providers, then render one notice immediately before the first qualifying visible product, including row layouts.
2. **Sharing and contacts.** Move PageShare beside the H1 and the contact navigation beside the social icons. Preserve share, contact, contactIds, social and selected social IDs. Allow the title to wrap with a keyboard-accessible share control. Keep the footer attribution, privacy, terms and report links. Respect explicit footerName choices and suppress implicit name repetition.
3. **Visibility and missing data.** Test brand.hidden, templatePreferences, hidden blocks and individual page overrides together. The cover container renders even without an image. Keep intentional decorative backgrounds but remove empty identity space when all identity content is absent. The staging all-hidden branch bypasses the styled heading. Use the same page heading there. Keep the existing trimmed address and hours checks and group visible details before the footer.
4. **Copy.** The renderer compares bio and description directly, so whitespace variations can duplicate text. Suppress repeated demo or brand copy after trimming and normalizing whitespace. Preserve each page's own title and description even when the same brand has multiple pages.
5. **Cards and images.** Keep each layout's arrangement. Share focus styles, minimum target sizes and wrapping rules across product and external link actions. Product images already use lazy loading. Reserve image space, serve responsive sizes and prioritize only the visible lead image. Compare load performance with real uploads before changing fetch priority.
6. **Preview fidelity.** TemplateDemo wraps the whole page in inert, so preview links and share controls cannot receive keyboard focus. Keep thumbnails inert and provide a separate interactive preview with safe sample actions. Verify custom thumbnails reflect the updated header.

## Verification limits

Playwright captured all ten public demos. The dashboard required sign-in. Authenticated editing, keyboard traversal through gallery controls, real creator settings, custom domains, permanent QR redirects and live affiliate destinations were outside the verified flows. The screenshots use sample data with no uploaded cover photo. The layout proposals above include stress tests for unverified content combinations. No production deployment.
