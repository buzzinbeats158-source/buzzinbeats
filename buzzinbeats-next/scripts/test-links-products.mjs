import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { runRedirect } from "./link-worker.mjs";
import { deliverRedirects } from "./link-mail.mjs";

const db = new PGlite();
const migration = (name) => readFileSync(new URL("../supabase/migrations/" + name, import.meta.url), "utf8");
const sql = (query, params) => db.query(query, params).then((result) => result.rows);

await db.exec(`
create role authenticated;create role anon;create role service_role;
create table system_settings(key text,value text);
create function current_app_user_id() returns bigint language sql as $$select 1::bigint$$;
create table studio_usage(user_id bigint,period date,credits int default 0,edits int default 0,primary key(user_id,period));
create function owner_limits(bigint) returns jsonb language sql as $$select '{}'::jsonb$$;
create table addon_fixture(code text,capacity int,allowed boolean,usable boolean);
create function premium_access(bigint) returns setof addon_fixture language sql as $$select * from addon_fixture$$;
create function next_serial_number(text,bigint) returns int language sql as $$select 1$$;
create table users(id bigint,name text,email text,is_blocked boolean);
insert into users values(1,'Reviewer','test@example.invalid',false);
create table brand_profiles(id uuid,user_id bigint,branding jsonb);
create table pages(id bigint primary key,user_id bigint,title text,deleted_at timestamp,content_layout jsonb,slug text,
  is_published boolean,brand_id uuid,public_origin text,public_username text,workspace text,status text,updated_at timestamp);
insert into pages(id,user_id,title,content_layout,slug,is_published,public_origin,public_username,workspace,status)
  select n,1,'Page '||n,'{}','page-'||n,true,'https://example.org','creator','links','active' from generate_series(1,3)n;
create table products(id bigserial primary key,page_id bigint,user_id bigint,title text,link text,image_path text,description text,
  starting_price numeric,currency_code text,currency_symbol text,serial_number int,action_text text,store_platform text,show_price boolean,
  primary_country_id bigint,primary_country_name text,health_status text,last_checked_at timestamp,last_http_code integer,
  created_at timestamp,updated_at timestamp,clicks integer default 0);
insert into products(page_id,user_id,title,link,clicks) values(1,1,'One','["https://example.org/shop"]',6);
create table redirect_links(id bigint primary key,user_id integer,page_id integer,title text,description text,image_path text,
  destination_url text,clicks bigint,created_at timestamp,updated_at timestamp,deleted_at timestamp,status text);
insert into redirect_links(id,user_id,page_id,title,destination_url,clicks,created_at,updated_at,status)
  values (1,1,1,'External','https://example.org/old',19,now(),now(),'active');
create table analytics_events(product_id bigint);
create table subscriptions(id int,plan text,user_id bigint,status text,started_at date,expires_at date);
create table subscription_plans(id int,slug text);
create table subscription_plan_features(plan_id int,link_monitoring_level text);
insert into subscription_plans values(1,'starter');
insert into subscription_plan_features values(1,'basic');
`);
await db.exec(migration("20261229170321_master_links.sql"));
await db.exec(migration("20261231120000_links_products.sql"));
await db.exec(`
update subscription_plan_features set link_rules='{"manual":1,"email":1}';
select attach_product(1,2);
update products set title='Draft title' where page_id=2;
update pages pg set content_layout=jsonb_build_object('design','{}'::jsonb,'draft','keep',
  'records',jsonb_build_array(jsonb_build_array(jsonb_build_object('id',p.id,'title','Public title','description','Keep this','link',p.link)),
    jsonb_build_array(jsonb_build_object('id',1,'destination_url','https://example.org/old','button_text','Keep button'))),
  'legacyRecords',jsonb_build_array(jsonb_build_array(jsonb_build_object('id',p.id,'title','Public legacy','link',p.link)),
    jsonb_build_array(jsonb_build_object('id',1,'destination_url','https://example.org/old'))))
  from products p where pg.id=p.page_id;
`);
const read = async (key) => (await sql("select * from dashboard_link_items where item_key=$1", [key]))[0];
const master = await read("product:1");
assert.equal(Number(master.page_count), 2);
assert.equal(Number(master.clicks), 6);
assert.equal(master.metadata_conflict, true);
await assert.rejects(sql("select edit_master_metadata(1,1,$1,'title','Shared',false)", [master.edit_token]));
await sql("select edit_master_metadata(1,1,$1,'title','Shared',true)", [master.edit_token]);
await assert.rejects(sql("select edit_master_metadata(1,1,$1,'title','Stale',true)", [master.edit_token]));
await assert.rejects(sql("select edit_master_metadata(2,1,$1,'title','Other owner',true)", [master.edit_token]));
assert.equal((await sql("select count(*)::int n from product_metadata_events"))[0].n, 1);
for (const { content_layout: layout } of await sql("select content_layout from pages where id in (1,2)")) {
  assert.equal(layout.records[0][0].title, "Shared");
  assert.equal(layout.legacyRecords[0][0].title, "Shared");
  assert.equal(layout.records[0][0].description, "Keep this");
  assert.equal(layout.draft, "keep");
}
const link = await read("redirect:1");
await sql("select edit_dashboard_redirect(1,1,$1,'destination_url','https://example.org/new')", [link.edit_token]);
await assert.rejects(sql("select edit_dashboard_redirect(1,1,$1,'destination_url','https://example.org/stale')", [link.edit_token]));
const [{ content_layout: layout }] = await sql("select content_layout from pages where id=1");
assert.equal(layout.records[1][0].destination_url, "https://example.org/new");
assert.equal(layout.legacyRecords[1][0].destination_url, "https://example.org/new");
assert.equal(layout.records[1][0].button_text, "Keep button");
assert.equal(Number((await read("redirect:1")).clicks), 19);
assert.equal((await sql("select queue_redirect_check(1,1) queued"))[0].queued, true);
assert.equal((await sql("select queue_redirect_check(1,1) queued"))[0].queued, false);
assert.equal((await sql("select queue_redirect_check(2,1) queued"))[0].queued, false);
for (const [code, status] of [[403, "access restricted"], [404, "unverified"], [404, "broken"]]) {
  assert(await runRedirect(db, new Map(), async () => ({ code })));
  assert.equal((await read("redirect:1")).health, status);
  await sql("update redirect_health set due=now()");
}
process.env.LINK_APP_ORIGIN = "https://example.org";
let sent = 0;
await deliverRedirects(db, async (_, options) => {
  assert.match(options.body, /External link/);
  assert.match(options.body, /Page 1/);
  assert.match(options.body, /filter=attention&link=1/);
  sent++;
  return Response.json({ messageId: "fixture" });
});
assert.equal(sent, 1);
await sql("insert into redirect_links(id,user_id,page_id,title,destination_url,created_at,updated_at,status) values (2,1,3,'Direct','https://example.org/missing',now(),now(),'active')");
await sql("update pages set workspace='direct' where id=3");
await sql("update redirect_health set due=now()+interval '1 day' where redirect_id=1");
assert(await runRedirect(db, new Map(), async () => ({ code: 404 })));
assert.equal((await read("redirect:2")).health, "unverified");
await sql("update redirect_health set due=now()+interval '1 day' where redirect_id=2");
await sql("update redirect_health set due=now() where redirect_id=1");
assert.equal((await sql("select queue_redirect_check(1,1) queued"))[0].queued, false);
const before = await read("redirect:1");
assert(await runRedirect(db, new Map(), async () => {
  await sql("select edit_dashboard_redirect(1,1,$1,'destination_url','https://example.org/replaced')", [before.edit_token]);
  return { code: 200 };
}));
assert.equal((await read("redirect:1")).health, "unchecked");
assert.equal((await sql("select count(*)::int n from redirect_health_events where status<>'destination changed' and redirect_id=1"))[0].n, 3);
assert.equal((await sql("select detach_draft_product(1,1) detached"))[0].detached, false);
await sql("update pages set is_published=false where id=3");
const [{ placement }] = await sql("select attach_product(1,3) placement");
assert.equal((await sql("select detach_draft_product(1,$1) detached", [placement]))[0].detached, true);
assert.equal(Number((await read("product:1")).page_count), 2);
// Exercise the server component against the migrated fixture. The adapter translates
// its PostgREST filters to parameterized SQL so facets use the same view as edits.
const { default: ts } = await import("typescript");
const source = readFileSync(new URL("../src/app/dashboard/links-products/page.tsx", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
});
const features = { products: true, health: true, redirects: true };
let viewCalls = 0;
function from(table) {
  assert.equal(table, "dashboard_link_items");
  viewCalls++;
  const predicates = [];
  const values = [];
  const bind = value => "$" + values.push(value);
  return {
    select(columns, options = {}) { this.columns = columns; this.head = options.head; return this; },
    eq(key, value) { predicates.push(key + "=" + bind(value)); return this; },
    in(key, entries) { predicates.push(key + " in (" + entries.map(bind).join(",") + ")"); return this; },
    ilike(key, value) { predicates.push(key + " ilike " + bind(value)); return this; },
    contains(key, value) { predicates.push(key + " @> " + bind(value) + "::jsonb"); return this; },
    order() { return this; },
    range(start, end) { this.rangeSql = " order by item_key limit " + (end - start + 1) + " offset " + start; return this; },
    maybeSingle() { this.single = true; return this; },
    async then(resolve, reject) {
      try {
        const where = " from dashboard_link_items where " + predicates.join(" and ");
        const [{ n }] = await sql("select count(*)::int n" + where, values);
        const rows = this.head ? [] : await sql("select " + this.columns + where + (this.rangeSql || ""), values);
        resolve({ count: n, data: this.single ? rows[0] : rows });
      } catch (error) { reject(error); }
    },
  };
}
const dependencies = {
  getCurrentUser: () => ({ id: 1 }), customerFeatures: () => features, visible: () => true,
  createAdminClient: () => ({ from }), publicStorageUrl: () => null, parseStringArray: value => Array.isArray(value) ? value : JSON.parse(value),
  dashboardRows: () => [], supported: () => false, publicPageUrl: () => "https://example.org/test",
};
const moduleExports = {};
new Function("exports", "require", outputText)(moduleExports, name =>
  name === "react/jsx-runtime" ? { jsx: (_, props) => props } : dependencies);
const dashboard = params => moduleExports.default({ searchParams: Promise.resolve(params) });
const all = await dashboard({});
assert.equal(all.counts.all, 3);
assert.equal(all.counts.products, 1);
assert.equal(all.counts.total, all.items.length);
assert.equal(viewCalls, 8);
assert.equal(all.items.find(row => row.item_key === "product:1").page_count, 2);
assert.equal(all.counts.warnings, 0);
assert.equal(all.counts.healthy, 0);
assert.equal(all.counts.unchecked, 2);
assert.equal((await dashboard({ health: "not monitored" })).items.length, 1);
await sql("update pages set is_published=true where id=3");
const warnings = await dashboard({ healthGroup: "warnings" });
assert.equal(warnings.counts.direct, 1);
assert.equal(warnings.items[0].health, "unverified");
const scoped = await dashboard({ type: "products", healthGroup: "broken", page: "3" });
assert.equal(scoped.counts.total, 1);
assert.equal(scoped.counts.products, 0);
assert.equal(scoped.page, 1);
assert.deepEqual(scoped.items, []);
const deep = await dashboard({ filter: "attention", product: "1" });
assert.equal(deep.focused.item_key, "product:1");
assert(!deep.items.some(item => item.item_key === deep.focused.item_key));
assert.equal((await dashboard({ filter: "links" })).items.length, 2);
assert.equal((await dashboard({ filter: "products", connected: "2", q: "Shared" })).items.length, 1);
assert.equal((await dashboard({ connected: "2", q: "Sh_red" })).items.length, 0);
assert.equal((await dashboard({ detail: "redirect:777" })).focused, null);
features.health = false;
const disabled = await dashboard({ healthGroup: "broken", health: "broken" });
assert.equal(disabled.counts.total, undefined);
assert.equal(disabled.items.length, 3);
assert(disabled.items.every(row => !row.checking && !row.results.length));
features.redirects = false;
assert.equal((await dashboard({ type: "external" })).items.length, 1);

features.redirects = true;
features.health = true;
for (const [status, group] of [
  ["healthy", "healthy"], ["redirected", "healthy"], ["access restricted", "warnings"],
  ["rate limited", "warnings"], ["temporary issue", "warnings"], ["unverified", "warnings"],
  ["warning", "warnings"], ["broken", "broken"], ["unchecked", "unchecked"],
]) {
  await sql("update redirect_health set status=$1 where redirect_id=2", [status]);
  const filtered = await dashboard({ type: "direct", healthGroup: group });
  assert.equal(filtered.counts[group], 1, status);
  assert.equal(filtered.counts.total, 1, status);
  assert.equal(filtered.items[0].health, status);
}
await sql("insert into redirect_links(id,user_id,page_id,title,destination_url,created_at,updated_at,status) select n,1,1,'Page test '||n,'https://example.org/'||n,now(),now(),'active' from generate_series(10,36)n");
const pageOne = await dashboard({ type: "external", size: "25" });
const pageTwo = await dashboard({ type: "external", size: "25", page: "2" });
assert.equal(pageOne.items.length, 25);
assert.equal(pageTwo.items.length, 3);
assert.deepEqual(pageOne.counts, pageTwo.counts);
assert.equal(new Set([...pageOne.items, ...pageTwo.items].map(item => item.item_key)).size, 28);
await db.close();
console.log("Unified dashboard data, snapshot edits, monitoring and mocked email checks passed.");
