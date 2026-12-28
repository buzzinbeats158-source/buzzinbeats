const ts = require("typescript");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

// Run real actions and routes with isolated network, storage and session boundaries.
function load(file, mocks) {
  const source = fs.readFileSync("src/" + file, "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  });
  const exports = {};
  const resolve = (name) => (name in mocks ? mocks[name] : require(name));
  new Function("exports", "require", outputText)(exports, resolve);
  return exports;
}

async function run() {
  delete process.env.AMAZON_AUTHORIZED;
  process.env.AMAZON_ENCRYPTION_KEY = Buffer.alloc(32, 1).toString("base64");
  const rows = new Map();
  const writes = [];
  let owner = 7;
  const db = {
    rpc(name, args) {
      if (name === "reserve_amazon") return { data: true };
      assert.equal(name, "create_product");
      writes.push(args);
      return { data: { id: 1, title: args.p_title } };
    },
    from(table) {
      let id;
      return {
        select() {
          return this;
        },
        is() {
          return this;
        },
        eq(key, value) {
          if (key === "user_id") id = value;
          return this;
        },
        maybeSingle() {
          return { data: table === "pages" ? { id: 1 } : rows.get(id) };
        },
        upsert(row) {
          rows.set(row.user_id, row);
          return {};
        },
        update(values) {
          writes.push(values);
          return this;
        },
        delete() {
          return {
            eq: (_, id) => {
              rows.delete(id);
              return {};
            },
          };
        },
      };
    },
  };
  let requests = 0;
  const link = "https://www.amazon.in/dp/B012345678?tag=verified-21&ref=api";
  global.fetch = async (url, options) => {
    requests++;
    if (options.method === "HEAD") {
      assert.equal(url.hostname, "amzn.in");
      assert.equal(options.redirect, "manual");
      return new Response(null, { status: 302, headers: { location: link } });
    }
    const data = JSON.parse(options.body);
    if (data.client_id) {
      assert.equal(data.client_id, "creator");
      assert.equal(data.client_secret, "test-secret");
      return Response.json({ access_token: "test-token" });
    }
    assert.equal(data.partnerTag, "verified-21");
    assert.equal(options.headers.Authorization, "Bearer test-token");
    return Response.json({
      itemsResult: {
        items: [
          {
            detailPageURL: link,
            itemInfo: { title: { displayValue: "Lamp" } },
          },
        ],
      },
    });
  };
  const mocks = {
    "server-only": {},
    "@/lib/public-page/store-configs": load(
      "lib/public-page/store-configs.ts",
      {},
    ),
    "@/lib/supabase/admin": { createAdminClient: () => db },
    "@/lib/supabase/server": { createClient: () => db },
    "@/lib/data/current-user": {
      getCurrentUser: () => ({ id: owner, bypass_subscription: true }),
    },
    "@/lib/data/features": {
      requireFeature: () => {},
      activeSubscription: () => null,
    },
    "next/cache": { revalidatePath: () => {} },
    "@/lib/image": { resizeToWebp: (b) => b },
    "@/lib/storage/r2": { uploadPublicObject: () => {} },
    "@/lib/richtext": { normalizeDescriptionToHtml: (v) => v },
    "@/lib/storage": { publicStorageUrl: (v) => v },
    "@/lib/richtext-core": { normalizeDescriptionToHtml: (v) => v },
    "@/lib/listing-url": load("lib/listing-url.ts", {}),
  };
  mocks["@/lib/amazon"] = load("lib/amazon.ts", mocks);
  const settings = load("app/api/amazon/route.ts", mocks);
  const setup = (action) =>
    settings.POST(
      new Request("https://example.org/api/amazon", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          origin: "https://example.org",
        },
        body: JSON.stringify({
          action,
          id: "creator",
          secret: "test-secret",
          tag: "verified-21",
          version: "3.2",
          asin: "B012345678",
        }),
      }),
    );
  const products = (mocks["@/lib/data/products"] = load(
    "lib/data/products.ts",
    mocks,
  ));
  const route = load("app/api/pages/[id]/products/auto-add/route.ts", mocks);
  const grid = load("components/ProductClassicGrid.tsx", mocks).default;
  const render = (product) =>
    renderToStaticMarkup(React.createElement(grid, { products: [product] }));
  const form = new FormData();
  const original =
    "https://www.amazon.in/dp/B012345678?tag=original-21&ref=a%2Bb";
  for (const [key, value] of Object.entries({
    page_id: "1",
    title: "Lamp",
    "product_link[]": original,
    "store_platform[]": "Amazon",
    action_text: " Shop & save ",
  }))
    form.set(key, value);
  form.set("image", new File(["fixture"], "lamp.webp"));
  await products.createProductAction(form);
  assert.deepEqual(JSON.parse(writes[0].p_link), [original]);
  const row = { id: 1, title: "Lamp", link: writes[0].p_link, ...writes[1] };
  assert.match(render(row), /Shop &amp; save/);
  form.set("id", "1");
  form.set("action_text", "");
  form.set("product_link[]", "https://amzn.in/d/test");
  await products.updateProductAction(form);
  assert.equal(writes[2].link, '["https://amzn.in/d/test"]');
  assert.match(render({ ...row, ...writes[2] }), /Buy on Amazon/);
  assert.equal(requests, 0);
  console.log(
    "PASS manual create, edit, URL preservation and button rendering",
  );
  const post = (preview, asins) =>
    route.POST(
      new Request("https://example.org", {
        method: "POST",
        body: JSON.stringify({ asins, preview, actionText: "View deal" }),
      }),
      { params: Promise.resolve({ id: "1" }) },
    );
  assert.equal((await setup("save")).status, 429);
  assert.equal((await post(true, [original])).status, 422);
  assert.equal(requests, 0);
  console.log("PASS disabled API gate");
  process.env.AMAZON_AUTHORIZED = "true";
  assert.equal((await setup("test")).status, 200);
  assert.equal(rows.size, 0);
  assert.equal((await setup("save")).status, 200);
  const status = await (await settings.GET()).json();
  assert.equal(status.status, "Connected");
  assert.ok(!JSON.stringify(status).includes("test-secret"));
  requests = 0;
  assert.ok(!rows.get(owner).ciphertext.includes("test-secret"));
  owner = 8;
  assert.equal((await post(true, [original])).status, 422);
  assert.equal(requests, 0);
  owner = 7;
  const preview = await (
    await post(true, [
      original,
      "https://amzn.in/d/test",
      "b012345678",
      "https://example.org/dp/B012345678",
    ])
  ).json();
  assert.equal(preview.preview.length, 1);
  assert.equal(preview.preview[0].destination, link);
  assert.equal(preview.invalidAsins.length, 1);
  assert.equal(writes.length, 3);
  const result = await (await post(false, ["B012345678"])).json();
  assert.equal(result.created.length, 1);
  assert.deepEqual(JSON.parse(writes[3].p_link), [link]);
  assert.match(render({ ...row, ...writes[4] }), /View deal/);
  assert.equal((await setup("disconnect")).status, 200);
  assert.equal((await post(true, [original])).status, 422);
  console.log(
    "PASS user isolation, short URL, bulk deduplication, preview, confirmation, destination and disconnect",
  );
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
