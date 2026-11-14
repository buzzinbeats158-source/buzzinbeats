# Amazon image recovery across existing pages

The earlier purifier repair affected only page 55. The remaining imported products
still referenced absent Laravel files under `uploads/users/1/products/` in R2.

Recovered **82 additional images across 21 pages**. All updates changed only
`products.image_path`, with a conditional match on ID, page ID and original path.
Every replacement was downloaded and checked as a real image before saving.
Database readback and a final check of all 82 image-server responses passed.
Browser checks confirmed all six monitor images and all five sewing images loaded.
This is a live data repair; it does not require a Vercel deployment.

`site-image-recovery-backup.json` preserves each original path and replacement URL
for audit or targeted rollback. Its entries contain only public product metadata.
Images came from Amazon product pages (including direct browser inspection) or
cached product records matched against the exact Amazon ASIN. New Amazon imports
already store external image URLs; this recovery repairs legacy records.

## Unresolved products

| Product ID | Page ID | Product | Amazon ASIN | Reason |
| --- | --- | --- | --- | --- |
| 18 | 51 | Fenton Brush Cutter 50CC | B0FV8L8462 | Amazon listing returns Page Not Found |
| 55 | 60 | Travel Soft Flower Design Paper Soap | B0FQBGTMD6 | Amazon listing returns Page Not Found |
| 69 | 64 | ISIXA Spiral Rotating Desk Lamp | B0FPRQCG54 | Amazon listing returns Page Not Found |
| 74 | 65 | Novium Hoverpen Interstellar — Space Black | B09DKZZNKY | Amazon redirects to a different colour; original image not recovered |

These four records remain unchanged. Restore their original photos or supply
verified replacement images for the exact product/variant.

## Maintenance tools

- `repair-site-amazon-images.cjs`: discover missing legacy Amazon images, resolve
  short links, or apply a verified plan with `--apply-plan <file>`.
- `recover-cached-amazon-images.cjs`: recover Amazon CDN references from a list of
  cached source URLs whose primary ASIN matches an unresolved product.

Recovery plans are written under `.next/image-repair-backups/`. The committed-format
backup alongside this document preserves the successful repairs independently of
that temporary build directory. Scripts do not overwrite working uploads or use
photos from a different product when an original listing is unavailable.
