// Run: node --test scripts/test-page-controls.cjs
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

function loadModule(file, dependencies) {
  const filename = path.join(__dirname, "..", file);
  const code = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, {
    exports, Date, URL, Promise, Response, process:{env:{}},
    require(name) {
      if (Object.hasOwn(dependencies, name)) return dependencies[name];
      if (name === "react" || name === "react/jsx-runtime" || name === "react-dom") return require(name);
      throw new Error(`Unexpected dependency: ${name}`);
    },
  }, { filename });
  return exports;
}

function fixture(user = { id: 1 }) {
  const row = { id: 86, user_id: 1, title: "Rank Pulse", public_origin: "https://buzzinbeats.com", public_username: "growpro", slug: "rank-pulse", is_published: false, deleted_at: null };
  const invalidated = [];
  const db = {
    row,
    async rpc() { return { data: { ...row } }; },
    from() {
      let changes;
      const filters = [];
      const query = {
        update(values) { changes = values; return query; },
        eq(key, value) { filters.push((r) => String(r[key]) === String(value)); return query; },
        is(key, value) { filters.push((r) => r[key] === value); return query; },
        select() { return query; }, limit(){return query;},
        async single() {return query.maybeSingle()},
        async maybeSingle() {
          if (!filters.every((f) => f(row))) return { data: null };
          if (changes) Object.assign(row, changes);
          return { data: { ...row } };
        },
      };
      return query;
    },
  };
  const dependencies = {
    "@/lib/data/brand-profiles": {},
    "@/lib/data/modules": {canUseModule: async key => key === "links"},
    "./templates": {startingTemplate:async()=>({selected:{id:"signature"}})},
    "@/lib/data/features": {customerFeatures:async()=>({layouts:true}),requireFeature: async()=>{},activeSubscription:async()=>null},
    "./public-page":{freeLimit:async()=>2},
    "./subscription-plans":{getPlanConfig:async()=>({starter:{pages:2}})},
    "next/cache": { revalidatePath: (p) => invalidated.push(p) },
    "next/server": { NextResponse: { json: (body, options) => ({ body, status: options?.status ?? 200 }) } },
    "@/lib/data/current-user": { getCurrentUser: async () => user },
    "@/lib/supabase/server": { createClient: async () => db },
    "@/lib/supabase/admin": { createAdminClient: () => db },
  };
  return { row, db, dependencies, invalidated };
}

test("creation returns the reserved draft and opens its editor", async () => {
  const f=fixture();
  const actions=loadModule("src/lib/data/pages.ts",f.dependencies);
  const api=loadModule("src/app/api/pages/route.ts",{
    ...f.dependencies,
    "@/lib/data/pages":actions,
    "@/lib/staging":{stagingSubdomains:false},
    "@/lib/data/brand-profiles":{},
    "@/lib/data/page-address": { creationUsername: async user => user.name },
    "@/lib/supabase/admin":{},
  });
  const response=await api.POST({formData:async()=>new Map([["title","Rank Pulse"],["slug","rank-pulse"]])});
  assert.equal(response.status,200);
  const data=await response.json();
  assert.equal(data.is_published,false);
  assert.equal(f.row.content_layout.startingTemplate,"signature");
  assert.equal(JSON.stringify(f.row.content_layout.startingBrand.contactIds),'["WhatsApp Chat"]');
  for (const field of ["category","tagline","bio","address","hours"])
    assert.equal(f.row.content_layout.startingBrand[field], false);
  assert.equal(data.redirect_url,"/dashboard/pages/86");
});

test("address conflicts reject the requested slug without silently generating a different URL",async()=>{
  const f=fixture();
  const calls=[];
  f.db.rpc=async (_,args)=>{calls.push(args);return {error:{code:"23505"}}};
  const actions=loadModule("src/lib/data/pages.ts",f.dependencies);
  await assert.rejects(actions.createPageAction(new Map([["title","Rank Pulse"],["slug","my-address"]])),/reserved/);
  assert.equal(calls.length,1);
  assert.equal(calls[0].p_slug,"my-address");
});

test("mixed content can share IDs and append new items after a saved order",()=>{
  const {arrange,placement}=loadModule("src/lib/page-layout.ts",{});
  const layout={mode:"Mixed",hidden:[],order:["2-1","0-1","1-1"],compact:[],wide:["2-1"]};
  const rows=arrange([[{id:1},{id:2}],[{id:1}],[{id:1}]],layout);
  assert.equal(rows.map(r=>r.key).join(","),"2-1,0-1,1-1,0-2");
  assert.match(placement(layout,"2-1"),/col-span-2/);
  assert.doesNotMatch(placement(layout,"0-1"),/col-span-2/);
});

test("publish, draft and republish preserve the URL and refresh the list and editor", async () => {
  const f = fixture();
  const actions = loadModule("src/lib/data/pages.ts", f.dependencies);
  for (const published of [true, false, true]) {
    await actions.togglePublishAction(86, published);
    assert.equal(f.row.is_published, published);
    assert.equal(f.row.public_username, "growpro");
    assert.equal(f.row.slug, "rank-pulse");
  }
  assert.ok(f.invalidated.includes("/dashboard/pages"));
  assert.ok(f.invalidated.includes("/dashboard/pages/86"));
});

test("publication rejects guests, another owner's page and deleted pages", async () => {
  for (const user of [null, { id: 2 }]) {
    const f = fixture(user);
    const actions = loadModule("src/lib/data/pages.ts", f.dependencies);
    await assert.rejects(actions.togglePublishAction(86, true), /Not authenticated|Page not found/);
    assert.equal(f.row.is_published, false);
  }
  const f = fixture();
  f.row.deleted_at = "2026-10-27";
  const actions = loadModule("src/lib/data/pages.ts", f.dependencies);
  await assert.rejects(actions.togglePublishAction(86, true), /Page not found/);
});

test("Delete removes only the owner's page and hides it without changing its saved URL", async () => {
  const f = fixture();
  f.row.is_published = true;
  const api = loadModule("src/app/api/pages/[id]/route.ts", f.dependencies);
  const params = { params: Promise.resolve({ id: "86" }) };
  assert.equal((await api.DELETE({}, params)).status, 200);
  assert.ok(f.row.deleted_at);
  assert.equal(f.row.is_published, false);
  assert.equal(f.row.public_username, "growpro");
  assert.equal(f.row.slug, "rank-pulse");
  assert.ok(f.invalidated.includes("/dashboard/pages"));
  assert.equal((await api.DELETE({}, params)).status, 404);
});

test("Delete rejects guests and other owners without removing the page", async () => {
  for (const [user, status] of [[null, 401], [{ id: 2 }, 404]]) {
    const f = fixture(user);
    const api = loadModule("src/app/api/pages/[id]/route.ts", f.dependencies);
    assert.equal((await api.DELETE({}, { params: Promise.resolve({ id: "86" }) })).status, status);
    assert.equal(f.row.deleted_at, null);
  }
});

test("publication controls show the current state and offer the opposite action", () => {
  const Button = loadModule("src/components/PagePublicationButton.tsx", {
    "next/navigation": { useRouter: () => ({ refresh() {} }) },
    "@/lib/data/pages": { togglePublishAction() {} },
  }).default;
  const published = renderToStaticMarkup(React.createElement(Button, { pageId: 86, isPublished: true }));
  const draft = renderToStaticMarkup(React.createElement(Button, { pageId: 86, isPublished: false }));
  assert.match(published, /aria-checked="true"/);
  assert.match(published, /Move to Draft/);
  assert.match(draft, /aria-checked="false"/);
  assert.match(draft, /Publish Page/);
});

test("publication is available in both views, and QR actions are available from the editor", () => {
  const navigation = {useSearchParams:()=>new URLSearchParams(), useRouter: () => ({ refresh() {}, push() {} }) };
  const publication = loadModule("src/components/PagePublicationButton.tsx", {
    "next/navigation": navigation,
    "@/lib/data/pages": { togglePublishAction() {} },
  });
  const deletion = loadModule("src/components/DeletePageButton.tsx", { "next/navigation": navigation });
  const urls = loadModule("src/lib/public-page-url.ts", {});
  const dependencies = {
    "next/navigation":navigation,
    "next/image":{default:({alt})=>React.createElement("img",{alt})},
    "./BrandAssignment": { default: () => null },
    "next/link": { default: ({ children, ...props }) => React.createElement("a", props, children) },
    "@/lib/public-page-url": urls,
    "@/components/PagePublicationButton": publication,
    "@/components/DeletePageButton": deletion,
  };
  const Header = loadModule("src/components/PageHeaderCard.tsx", dependencies).default;
  const Table = loadModule("src/components/PagesTable.tsx", dependencies).default;
  for (const isPublished of [true, false]) {
    const page = { ...fixture().row, page_id: "P086", serial_number: 86, is_published: isPublished, status: "active", description: "Exam prep", issues:[],clicks:0,healthy:0,qrVersion: "1", productsCount: 0, redirectLinksCount: 0, digitalProductsCount: 0 };
    const header = renderToStaticMarkup(React.createElement(Header, { flags:{create:true},page, publicUrl: urls.publicPageUrl(page, "https://buzzinbeats.com") }));
    const table = renderToStaticMarkup(React.createElement(Table, { flags:{create:true},pages: [page], planLimit: 10, initialActiveCount: 1 }));
    assert.match(header, isPublished ? /Move to Draft/ : /Publish Page/);
    assert.ok(table.includes('aria-checked="'+isPublished+'" aria-label="Publish Rank Pulse"'));
    assert.match(header, /Page Settings/);
    assert.match(header,/Download QR/);
    assert.match(table, /id="actions-86"[\s\S]*Delete Page/);
    assert.ok(table.includes('href="https://buzzinbeats.com/growpro/rank-pulse"'));
  }
});

test("saved product imports are unique by title and destinations, not row ID",()=>{
  const {savedProducts}=loadModule("src/lib/saved-products.ts",{});
  const a={id:1,title:"25",link:'["https://example.com/a","https://example.com/b"]'};
  const copy={id:2,title:"25 ",link:["https://example.com/b","https://example.com/a"]};
  const other={id:3,title:"25",link:"https://example.com/c"};
  assert.deepEqual(savedProducts([a,copy,other],[]),[a,other]);
  assert.deepEqual(savedProducts([a,copy,other],[copy]),[other]);
});


test("brand and primary-domain selection are sent to the atomic creation RPC", async () => {
  const f = fixture();
  let request;
  f.db.rpc = async (name, args) => {
    request = { name, args };
    return { data: f.row };
  };
  const actions = loadModule("src/lib/data/pages.ts", f.dependencies);
  await actions.createPageAction(new Map([["title", "Example"], ["slug", "example"], ["brand", "brand-id"]]));
  assert.equal(request.name, "create_branded_workspace_page");
  assert.equal(request.args.p_brand, "brand-id");
  assert.equal(request.args.p_domain, null);
});
