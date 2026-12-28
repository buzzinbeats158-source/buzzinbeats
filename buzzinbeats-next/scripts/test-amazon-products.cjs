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
  const products = (mocks["@/lib/data/products"] = load(
    "lib/data/products.ts",
    mocks,
  ));
  const route = load("app/api/pages/[id]/products/auto-add/route.ts", mocks);
  assert.equal((await route.POST()).status, 503);
  const grid = load("components/ProductClassicGrid.tsx", mocks).default;
  const render = (product) =>
    renderToStaticMarkup(React.createElement(grid, { products: [product] }));
  global.fetch = async () => { throw Error("Unexpected network request"); };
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

  console.log(
    "PASS manual create, edit, URL preservation and button rendering",
  );
}
async function testImport() {
  process.env.NODE_ENV = "development";
  process.env.AMAZON_CREATORS_ID = "fixture";
  process.env.AMAZON_CREATORS_SECRET = "fake";
  process.env.AMAZON_INDIA_PARTNER_TAG = "lookup-21";
  let owner = {id:1,amazon_store_id:"creator-21"};
  let saved;
  const {importByAsin}=load("lib/data/asin.ts",{
    "@/lib/data/admin":{getOwner:()=>owner},
    "@/lib/data/products":{availableProductSlots:()=>1},
    "@/lib/supabase/admin":{createAdminClient:()=>({rpc:()=>({data:true})})},
    "@/lib/supabase/server":{createClient:()=>({
      rpc:(_,args)=>{saved=args;return {data:{id:42}}},
      from:()=>({update(){return this},eq(){return this}})
    })},
    "next/cache":{revalidatePath(){}}
  });
  const asin="B012345678";
  const requests=[];
  global.fetch=async(url,options)=>{
    requests.push(JSON.parse(options.body));
    if(url.includes("token"))return Response.json({access_token:"fake"});
    return Response.json({itemsResult:{items:[{
      asin,detailPageURL:"https://www.amazon.in/dp/"+asin+"?tag=lookup-21",
      images:{primary:{large:{url:"https://m.media-amazon.com/images/I/test.jpg"}}},
      itemInfo:{title:{displayValue:"Lamp"},features:{displayValues:["LED"]}}
    }]}});
  };
  const preview=await importByAsin(3,asin);
  assert.equal(preview.product.description,"LED");
  assert.equal(saved,undefined);
  assert.equal((await importByAsin(3,asin,true)).saved,true);
  assert.equal(JSON.parse(saved.p_link)[0],"https://www.amazon.in/dp/"+asin+"?tag=creator-21");
  assert.equal(saved.p_image_path,preview.product.image);
  owner.amazon_store_id=null;
  assert.equal((await importByAsin(3,asin)).product.link,"https://www.amazon.in/dp/"+asin);
  assert.equal(requests[1].partnerTag,"lookup-21");
  assert.ok(!JSON.stringify(requests).includes("creator-21"));
  owner=null;
  assert.ok((await importByAsin(3,asin)).error);
  assert.equal(requests.length,6);
  console.log("PASS owner access, preview, image, confirmation, separate lookup and destination tags");
}
run().then(testImport).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
