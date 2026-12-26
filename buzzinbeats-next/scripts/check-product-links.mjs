import dotenv from "dotenv";
import { Pool } from "pg";
import { resolve4 } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import databaseCA from "../src/lib/broadcast/database-ca.mjs";

dotenv.config({ path: [".env.local", ".env"], quiet: true });
if (!process.env.SUPABASE_DB_URL) throw new Error("Missing SUPABASE_DB_URL");
const db = new Pool({
  connectionString: process.env.SUPABASE_DB_URL,
  ssl: { rejectUnauthorized: true, ca: process.env.BROADCAST_DB_CA || databaseCA },
  max: 1,
});

function publicAddress(address) {
  const [a,b,c] = address.split(".").map(Number);
  return a > 0 && a < 224 && ![10,127].includes(a)
    && !(a === 100 && b >= 64 && b <= 127)
    && !(a === 169 && b === 254)
    && !(a === 172 && b >= 16 && b <= 31)
    && !(a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99)))
    && !(a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100)))
    && !(a === 203 && b === 0 && c === 113);
}

async function check(raw) {
  try {
    let url = new URL(raw);
    const signal = AbortSignal.timeout(8000);
    for (let hop = 0; hop <= 5; hop++) {
      if (!["https:", "http:"].includes(url.protocol) || url.port || url.username || url.password) return 0;
      const address = (await resolve4(url.hostname)).find(publicAddress);
      if (!address) return 0;
      const client = url.protocol === "https:" ? https : http;
      // Pin each connection to the validated address, including after redirects.
      const response = await new Promise((resolve, reject) => {
        const request = client.get(url, {
          signal, agent: false, family: 4, autoSelectFamily: false,
          lookup: (_, options, done) => done(null, address, 4),
          headers: { Range: "bytes=0-511", "User-Agent": "BuzzinBeats-LinkMonitor/1.0" },
        }, resolve);
        request.on("error", reject);
      });
      response.destroy();
      const code = response.statusCode;
      if (![301,302,303,307,308].includes(code) || !response.headers.location) return code;
      url = new URL(response.headers.location, url);
    }
  } catch {
    // DNS, transport and timeout failures are inconclusive.
  }
  return 0;
}

function links(raw) {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return [raw];
  }
}

// Run once per minute. Process at most ten products, one request at a time.
try {
  const { rows } = await db.query(`
    select id, link from public.products
    where last_checked_at is null or last_checked_at < now() - interval '24 hours'
    order by last_checked_at nulls first, id limit 10`);
  const cache = new Map();
  for (const row of rows) {
    let status = "healthy";
    let code = null;
    for (const link of new Set(links(row.link))) {
      if (!cache.has(link)) cache.set(link, await check(link));
      const result = cache.get(link);
      if (result === 404 || result === 410) {
        status = "broken";
        code = result;
        break;
      }
      if (result < 200 || result >= 300) status = "warning";
      if (status === "healthy" || result < 200 || result >= 300) code = result;
    }
    await db.query(`update public.products set health_status=$1, last_http_code=$2,
      last_checked_at=now() where id=$3 and link=$4`, [code === null ? "warning" : status, code || null, row.id, row.link]);
  }
} finally {
  await db.end();
}
