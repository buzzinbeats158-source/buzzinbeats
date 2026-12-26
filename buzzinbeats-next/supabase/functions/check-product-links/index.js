import postgres from "npm:postgres@3.4.7";




const db = postgres(Deno.env.get("SUPABASE_DB_URL"), {prepare:false, max:1, idle_timeout:5, ssl:"require"});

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
      if (!url.hostname.includes(".") || /^[0-9.]+$/.test(url.hostname)) return 0;
      const dns = await fetch("https://dns.google/resolve?type=A&name=" + encodeURIComponent(url.hostname), {signal});
      const records = (await dns.json()).Answer?.filter(record => record.type === 1);
      if (!records?.length || !records.every(record => publicAddress(record.data))) return 0;
      const response = await fetch(url, {
        signal, redirect: "manual",
        headers: { Range: "bytes=0-511", "User-Agent": "BuzzinBeats-LinkMonitor/1.0" },
      });
      await response.body?.cancel();
      const code = response.status;
      const location = response.headers.get("location");
      if (![301,302,303,307,308].includes(code) || !location) return code;
      url = new URL(location, url);
    }
  } catch (err) {
    console.warn(err.name, err.code);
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


Deno.serve(async request => {
  if (request.method !== "POST") return new Response(null,{status:405});
  const token = request.headers.get("x-monitor-token");
  if (!token || token.length !== 64) return new Response(null,{status:401});
  const [auth] = await db`select exists(select 1 from vault.decrypted_secrets
    where name='product_monitor_token' and decrypted_secret=${token}) as valid`;
  if (!auth.valid) return new Response(null,{status:403});
  const started = Date.now();
  const rows = await db`select id, link from public.products
    where last_checked_at is null or last_checked_at < now() - interval '24 hours'
    order by last_checked_at nulls first, id limit 10`;
  const cache = new Map();
  let checked = 0;
  for (const row of rows) {
    let status = "healthy";
    let code = null;
    for (const link of new Set(links(row.link))) {
      if (Date.now() - started > 40000) return Response.json({checked});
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
    await db`update public.products set health_status=${code === null ? "warning" : status},
      last_http_code=${code || null}, last_checked_at=now() where id=${row.id} and link=${row.link}`;
    checked++;
  }
  return Response.json({checked});
});
