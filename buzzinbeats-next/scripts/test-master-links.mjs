import { automatic, proposals, keepTracking } from "../src/lib/recovery.mjs";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { run } from "./link-worker.mjs";
import { deliver } from "./link-mail.mjs";
import { classify, check } from "./link-probe.mjs";
const db = new PGlite();
const query = async (sql, params = []) => (await db.query(sql, params)).rows;
await db.exec(`
create role authenticated;create role anon;create role service_role;create table system_settings(key text,value text);
create function current_app_user_id() returns bigint language sql as $$select current_setting('app.uid')::bigint$$;
set app.uid='1';
create table studio_usage(user_id bigint,period date,credits int default 0,edits int default 0,primary key(user_id,period));
create function owner_limits(bigint) returns jsonb language sql as $$select '{"ai_credits":2}'::jsonb$$;
create table addon_fixture(owner_id bigint,code text,capacity int,allowed boolean,usable boolean);
create function premium_access(bigint) returns setof addon_fixture language sql as $$select * from addon_fixture where owner_id=$1$$;
create function next_serial_number(text,bigint) returns int language sql as $$select 1$$;
create table users(id bigint,name text,email text);
insert into users values(1,'Ada','test@example.org');
create table pages(id bigint primary key,user_id bigint,title text,deleted_at timestamp,content_layout jsonb,slug text,qr text,is_published boolean,brand_id text);
insert into pages select n,1,'Page '||n,null,'{}','slug'||n,'qr'||n,true,'brand-'||n from generate_series(1,4)n;
insert into pages(id,user_id)values(5,2);
create table products(id bigserial primary key,page_id bigint,user_id bigint,title text,link text,image_path text,description text,starting_price numeric,currency_code text,currency_symbol text,serial_number int,action_text text,store_platform text,show_price boolean,primary_country_id bigint,primary_country_name text,health_status text,last_checked_at timestamp,last_http_code integer,created_at timestamp,updated_at timestamp,clicks integer default 0);
insert into products(page_id,user_id,title,link,clicks) values(1,1,'A','["https://example.org"]',11),(1,1,'A','["https://example.org"]',4),(5,2,'A','["https://example.org"]',0);
create table subscriptions(id int,plan text,user_id bigint,status text,started_at date,expires_at date);
create table subscription_plans(id int,slug text);
create table subscription_plan_features(plan_id int,link_monitoring_level text);
insert into subscriptions values(1,'demo',1,'active',null,null);
insert into subscription_plans values(1,'demo');
insert into subscription_plan_features values(1,'basic');
`);
await db.exec(
  readFileSync(
    new URL(
      "../supabase/migrations/20261229170321_master_links.sql",
      import.meta.url,
    ),
    "utf8",
  ),
);
await db.exec(`update subscription_plan_features set link_rules='{"email":1,"maximum":1,"manual":2}';
select attach_product(1,n) from generate_series(2,4)n;
update pages pg set content_layout=jsonb_build_object('draft','secret','records',jsonb_build_array(jsonb_build_array(jsonb_build_object('id',p.id,'title','Published','link',p.link)))) from products p where p.page_id=pg.id and p.master_id=1;`);
assert.equal(
  (await query("select * from products where master_id=1")).length,
  4,
);
await assert.rejects(query("select attach_product(1,5)"));
await assert.rejects(query("select attach_product(3,2)"));
const links = JSON.stringify([
  "https://example.org/new?tag=ada-21&foo=2",
  "https://example.net/",
]);
const replace = () =>
  query("select replace_links(1,0,$1,'monitor',1)", [links]);
await replace();
await assert.rejects(replace());
for (const r of await query("select * from pages where user_id=1")) {
  assert.equal(r.content_layout.records[0][0].link, links);
  assert.equal(r.content_layout.records[0][0].title, "Published");
  assert.equal(r.content_layout.draft, "secret");
  assert.equal(r.slug, "slug" + r.id);
  assert.equal(r.qr, "qr" + r.id);
  assert.equal(r.brand_id, "brand-" + r.id);
  assert(r.is_published);
}
assert.equal(
  (await query("select clicks from products where id=1"))[0].clicks,
  11,
);
assert.equal(
  (await query("select link from products where id=2"))[0].link,
  '["https://example.org"]',
);
await db.exec(
  "grant select on product_masters to authenticated;set role authenticated",
);
assert.equal((await query("select * from product_masters")).length, 2);
await db.exec("reset role");
process.env.LINK_APP_ORIGIN = "https://example.org";
let sent = 0;
for (let n = 0; n < 3; n++) {
  await query("update product_masters set due=now() where id=1");
  assert(
    await run(db, new Map(), async (url) => ({
      code: url.includes("new") ? 404 : 200,
    })),
  );
  await deliver(db, async (_, opts) => {
    assert.match(opts.body, /Page 4/);
    assert.match(opts.body, /tag=ada-21/);
    sent++;
    return Response.json({ messageId: "demo" });
  });
  assert.equal(sent, n ? 1 : 0);
}
assert.equal((await query("select request_checks(1) n"))[0].n, 1);
assert.equal((await query("select request_checks(1) n"))[0].n, 0);
for (const [code, status] of [
  [403, "access restricted"],
  [401, "access restricted"],
  [429, "rate limited"],
  [500, "temporary issue"],
  [404, "unverified"],
  [200, "healthy"],
])
  assert.equal(classify({ code }).status, status);
assert.equal(classify({ code: 200, redirected: true }).status, "redirected");
assert.equal(await check("http://127.0.0.1"), 0);
const original = "https://example.org/old?tag=creator-21&utm_source=x%20y";
const source = {
  gtin: "0001234",
  category: "audio",
  unavailable: true,
  currency: "INR",
};
const item = {
  gtin: source.gtin,
  title: "Speaker",
  description: "Blue",
  price: 150,
  image: "https://example.org/a.jpg",
  category: "audio",
  currency: "INR",
  url: "https://example.org/new",
  available: true,
  queryPortable: true,
  verified: true,
  canonical: true,
};
const exact = proposals(original, { source, items: [item] });
assert.equal(automatic(exact, 1, false), null);
assert.equal(
  automatic(exact, 1, true).url,
  "https://example.org/new?tag=creator-21&utm_source=x%20y",
);
assert.equal(keepTracking(original, item.url), exact[0].url);
assert.equal(
  keepTracking(original, "https://other.example/"),
  "https://other.example/",
);
const similar = proposals(original, {
  source,
  items: [{ ...item, gtin: "999" }],
});
assert.equal(similar[0].kind, "similar");
assert.equal(automatic(similar, 1, true), null);
await query(
  `update subscription_plan_features set link_rules=link_rules||'{"smart":1,"auto":1,"api":2,"discoveries":1,"credits":2}'`,
);
assert.equal(
  (await query("select reserve_discovery(1,1,true) allowed"))[0].allowed,
  false,
);
assert.equal(
  (await query("select reserve_discovery(1,1,false) allowed"))[0].allowed,
  true,
);
assert.equal(
  (await query("select reserve_discovery(1,1,false) allowed"))[0].allowed,
  false,
);
await query(
  "insert into addon_fixture values(1,'smart_recovery',1,true,true),(1,'link_monitoring',3,true,true)",
);
const [schedule] = await query("select rules from link_schedule where id=1");
assert.equal(schedule.rules.maximum, 4);
assert.equal(schedule.rules.discoveries, 2);
assert.equal(
  (await query("select reserve_discovery(1,1,false) allowed"))[0].allowed,
  false,
);
assert.deepEqual(await query("select credits,edits from studio_usage"), [
  { credits: 2, edits: 0 },
]);
await query("delete from addon_fixture");
await query("update products set currency_code='INR'");
await query("select replace_links(1,1,$1,'similar',1,$2)", [
  JSON.stringify([similar[0].url]),
  JSON.stringify(similar[0]),
]);
for (const r of await query(
  "select content_layout from pages where user_id=1",
)) {
  const product = r.content_layout.records[0][0];
  assert.equal(product.title, item.title);
  assert.equal(product.starting_price, 150);
  assert.equal(product.image_path, item.image);
  assert.equal(r.content_layout.draft, "secret");
}
await run(db, new Map(), async () => {
  await query("select replace_links(1,2,$1,'restore',1)", [links]);
  return { code: 403 };
});
assert.equal(
  (await query("select status from product_masters where id=1"))[0].status,
  "unchecked",
);
await query("select replace_links(1,3,$1,'editor',1,null,$2)", [
  JSON.stringify(["https://example.org/edited"]),
  JSON.stringify({ id: 1, title: "Draft only" }),
]);
assert.equal(
  (await query("select title from products where id=1"))[0].title,
  "Draft only",
);
assert.equal(
  (await query("select content_layout from pages where id=1"))[0].content_layout
    .records[0][0].title,
  item.title,
);
// A second worker must skip an active lease, even on a failed probe.
await run(db, new Map(), async () => {
  assert.equal(
    await run(db, new Map(), async () => {
      throw Error("duplicate job");
    }),
    false,
  );
  return { code: 403 };
});
assert.equal(
  (await query("select status from product_masters where id=1"))[0].status,
  "access restricted",
);
assert.equal((await query("select count(*)::int n from link_mail"))[0].n, 1);
await query(
  "update subscription_plan_features set link_rules=link_rules||'{\"maximum\":2}'",
);
await query(
  "insert into link_preferences(user_id,alerts,recovery,digest) values(1,true,true,'daily')",
);
await query("select replace_links(2,0,$1,'monitor',1)", [
  JSON.stringify(["https://example.org/edited"]),
]);
for (let attempt = 0; attempt < 2; attempt++) {
  await query("update product_masters set due=now() where user_id=1");
  const cache = new Map();
  let probes = 0;
  for (let n = 0; n < 2; n++)
    assert(
      await run(db, cache, async () => {
        probes++;
        return { code: 410 };
      }),
    );
  assert.equal(probes, 1);
}
await deliver(db, async () => {
  throw Error("premature digest");
});
await query("update link_mail set due=now() where sent is null");
let digests = 0;
await deliver(db, async (_, request) => {
  const html = JSON.parse(request.body).htmlContent;
  assert.match(html, /product=1/);
  assert.match(html, /product=2/);
  digests++;
  return Response.json({ messageId: "digest" });
});
assert.equal(digests, 1);
await query("update product_masters set due=now() where id=1");
await run(db, new Map(), async () => ({ code: 200, redirected: true }));
assert.equal(
  (
    await query("select count(*)::int n from link_mail where kind='recovery'")
  )[0].n,
  1,
);
await db.close();
console.log("Master link integration checks passed");
