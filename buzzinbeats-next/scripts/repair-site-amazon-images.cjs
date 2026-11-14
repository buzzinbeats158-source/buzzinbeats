// Discover: node scripts/repair-site-amazon-images.cjs
// Apply verified plan: node scripts/repair-site-amazon-images.cjs --apply-plan <file>
// Only missing legacy Amazon product images are replaced. Plans preserve old paths.
require('dotenv').config({ path: '.env.local', quiet: true });
const { createClient } = require('@supabase/supabase-js');
const { amazonImage } = require('./repair-amazon-images.cjs');
const sharp = require('sharp');
const fs = require('node:fs/promises');
const path = require('node:path');

const api = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(20000) }) },
});
async function get(url) {
  return fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(20000) });
}
function isAmazonLink(link) {
  try { return ['www.amazon.in', 'amazon.in', 'amzn.to'].includes(new URL(link).hostname); }
  catch { return false; }
}
function asinFromUrl(url) {
  return new URL(url).pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?:\/|$)/i)?.[1];
}
async function verifyImage(image) {
  // Reuse the CDN host/protocol validation, including for supplied plan files.
  if (amazonImage(`<img id="landingImage" src="${image}">`) !== image) throw new Error('Invalid image URL');
  const response = await get(image);
  if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) throw new Error('Image download failed');
  const metadata = await sharp(Buffer.from(await response.arrayBuffer())).metadata();
  if (!metadata.width || !metadata.height || metadata.width < 100 || metadata.height < 100) throw new Error('Image too small or invalid');
  return { width: metadata.width, height: metadata.height };
}
async function listProducts() {
  const { data, error } = await api.from('products').select('id,page_id,title,image_path,link').order('id').limit(1000);
  if (error) throw error;
  return data;
}
async function main() {
  const resolveIndex = process.argv.indexOf('--resolve-short-links');
  if (resolveIndex >= 0) {
    const file = process.argv[resolveIndex + 1];
    const plan = JSON.parse(await fs.readFile(file, 'utf8'));
    for (const row of plan.failures) {
      const links = typeof row.link === 'string' ? JSON.parse(row.link) : row.link;
      const link = links.find(isAmazonLink);
      if (!link) continue;
      row.asin = asinFromUrl(link);
      if (!row.asin && new URL(link).hostname === 'amzn.to') {
        try {
          const response = await get(link);
          if (isAmazonLink(response.url)) row.asin = asinFromUrl(response.url);
          await response.body?.cancel();
        } catch (error) { console.log(`Could not resolve ${row.id}: ${error.message}`); }
      }
      if (row.asin) console.log(`${row.id}: ${row.asin}`);
    }
    await fs.writeFile(file, JSON.stringify(plan, null, 2));
    return;
  }
  const applyIndex = process.argv.indexOf('--apply-plan');
  if (applyIndex >= 0) {
    const planPath = process.argv[applyIndex + 1];
    const plan = JSON.parse(await fs.readFile(planPath, 'utf8'));
    const applied = [];
    const errors = [];
    for (const repair of plan.repairs) {
      try {
        if (!repair.oldPath?.startsWith('uploads/users/')) throw new Error('Not a legacy image');
        await verifyImage(repair.newPath);
        const { data, error } = await api.from('products').update({ image_path: repair.newPath })
          .eq('id', repair.id).eq('page_id', repair.pageId).eq('image_path', repair.oldPath).select('id,image_path');
        if (error) throw error;
        if (data.length !== 1 || data[0].image_path !== repair.newPath) throw new Error('Record changed or update not confirmed');
        applied.push(repair.id);
        console.log(`Saved ${repair.id} (page ${repair.pageId})`);
      } catch (error) { errors.push({ id: repair.id, error: error.message }); console.log(`Failed ${repair.id}: ${error.message}`); }
    }
    const current = await listProducts();
    for (const id of applied) {
      const expected = plan.repairs.find(row => row.id === id);
      if (current.find(row => row.id === id)?.image_path !== expected.newPath) throw new Error(`Readback failed for ${id}`);
    }
    await fs.writeFile(`${planPath}.applied.json`, JSON.stringify({ applied, errors }, null, 2));
    console.log(`Saved and verified ${applied.length}; failed ${errors.length}`);
    if (errors.length) process.exitCode = 1;
    return;
  }
  const rows = await listProducts();
  const directory = path.join('.next', 'image-repair-backups');
  await fs.mkdir(directory, { recursive: true });
  const file = path.join(directory, `site-${Date.now()}.json`);
  const plan = { createdAt: new Date().toISOString(), repairs: [], failures: [], skipped: [] };
  console.log(`Plan: ${file}`);
  for (const row of rows) {
    if (!row.image_path?.startsWith('uploads/users/')) continue;
    try {
      const links = typeof row.link === 'string' ? JSON.parse(row.link) : row.link;
      const link = (Array.isArray(links) ? links : []).find(isAmazonLink);
      if (!link) { plan.skipped.push({ id: row.id, reason: 'Not an Amazon product' }); continue; }
      const current = await get(`${process.env.NEXT_PUBLIC_R2_PUBLIC_URL.replace(/\/$/, '')}/${row.image_path}`);
      await current.body?.cancel();
      if (current.ok) { plan.skipped.push({ id: row.id, reason: 'Existing image works' }); continue; }
      if (current.status !== 404) throw new Error(`Storage returned ${current.status}`);
      const response = await get(link);
      if (!response.ok) throw new Error(`Amazon returned ${response.status}`);
      const asin = asinFromUrl(response.url);
      if (!asin || !isAmazonLink(response.url) || new URL(response.url).hostname === 'amzn.to') throw new Error('Could not resolve Amazon listing');
      const html = await response.text();
      const image = amazonImage(html);
      const dimensions = await verifyImage(image);
      plan.repairs.push({ id: row.id, pageId: row.page_id, title: row.title, asin, oldPath: row.image_path, newPath: image, ...dimensions });
      console.log(`Verified ${row.id} (page ${row.page_id}, ${asin})`);
    } catch (error) {
      plan.failures.push({ id: row.id, pageId: row.page_id, title: row.title, oldPath: row.image_path, link: row.link, error: error.message });
      console.log(`Unresolved ${row.id}: ${error.message}`);
    }
    await fs.writeFile(file, JSON.stringify(plan, null, 2));
  }
  await fs.writeFile(file, JSON.stringify(plan, null, 2));
  console.log(`Verified ${plan.repairs.length}; unresolved ${plan.failures.length}; skipped ${plan.skipped.length}`);
}
if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { asinFromUrl, isAmazonLink };
