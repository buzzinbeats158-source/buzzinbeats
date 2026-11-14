// Recover original Amazon CDN references from exact-ASIN cached product records.
require('dotenv').config({ path: '.env.local', quiet: true });
const fs = require('node:fs/promises');
const sharp = require('sharp');
const { amazonImage } = require('./repair-amazon-images.cjs');
async function main() {
  const [planFile, sourcesFile] = process.argv.slice(2);
  if (!planFile || !sourcesFile) throw new Error('Pass recovery plan and cached source URL JSON files');
  const original = JSON.parse(await fs.readFile(planFile, 'utf8'));
  const sources = JSON.parse(await fs.readFile(sourcesFile, 'utf8'));
  const plan = { createdAt: new Date().toISOString(), repairs: [], failures: [] };
  const output = process.argv[4] || `${planFile}.cached.json`;
  const visited = new Set();
  for (const source of sources) {
    const sourceUrl = new URL(source);
    if (sourceUrl.protocol !== 'https:' || sourceUrl.hostname !== 'pricehistory.app') throw new Error('Unexpected cached source');
    const key = source.split('-').pop();
    if (visited.has(key)) continue;
    visited.add(key);
    try {
      const response = await fetch(source, { signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error(`Source returned ${response.status}`);
      const html = await response.text();
      const asin = html.match(/phaproduct=([A-Z0-9]{10})&(?:amp;)?phastore=amazon\.in/)?.[1];
      const failure = original.failures.find(row => row.asin === asin || row.link.includes(asin));
      if (!asin || !failure) { console.log(`Skipped unmatched source: ${source}`); continue; }
      // This is the main product image; do not use recommendation images.
      const images = [...html.matchAll(/<img\b[^>]*>/gi)].map(match => match[0]);
      const tag = images.find(tag => /https:\/\/m\.media-amazon\.com\/images\/I\//.test(tag));
      const image = tag?.match(/\bsrc=["'](https:\/\/m\.media-amazon\.com\/images\/I\/[^"']+)["']/i)?.[1];
      if (!image) throw new Error('No original Amazon image reference');
      amazonImage(`<img id="landingImage" src="${image}">`);
      const result = await fetch(image, { signal: AbortSignal.timeout(15000) });
      if (!result.ok || !result.headers.get('content-type')?.startsWith('image/')) throw new Error('Image unavailable');
      const metadata = await sharp(Buffer.from(await result.arrayBuffer())).metadata();
      if (!metadata.width || !metadata.height || metadata.width < 100 || metadata.height < 100) throw new Error('Invalid image dimensions');
      plan.repairs.push({ id: failure.id, pageId: failure.pageId, title: failure.title, asin, oldPath: failure.oldPath, newPath: image, source, width: metadata.width, height: metadata.height });
      console.log(`Recovered ${failure.id}: ${asin} (${metadata.width}x${metadata.height})`);
    } catch (error) { plan.failures.push({ source, error: error.message }); console.log(`Unresolved source: ${error.message}`); }
    await fs.writeFile(output, JSON.stringify(plan, null, 2));
  }
  await fs.writeFile(output, JSON.stringify(plan, null, 2));
  console.log(`Recovered ${plan.repairs.length}; plan ${output}`);
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
