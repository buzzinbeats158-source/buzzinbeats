// Run with node --test scripts/test-workspace-commerce.cjs
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const ts=require("typescript");
const vm=require("node:vm");
const {randomUUID}=require("node:crypto");

function moduleFor(name,dependencies={},globals={}) {
 const exports={};
 const js=ts.transpileModule(fs.readFileSync("src/"+name+".ts","utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 vm.runInNewContext(js,{exports,require(key){
   if (key==="server-only")return {};
   if (!(key in dependencies))throw Error("Unexpected dependency "+key);
   return dependencies[key];
 },console,URL,crypto:{randomUUID},AbortSignal,...globals});
 return exports;
}

test("Link paste derives host and social handle locally",()=>{
 const {suggestLink}=moduleFor("lib/listing-url");
 assert.equal(suggestLink("https://www.example.org/path?q=test"),"example.org");
 assert.match(suggestLink("https://www.instagram.com/demo"),/demo/);
 for(const url of ["file:///data","https://a:b@example.org","data:text/plain,1","javascript:void(0)","unknown"])
   assert.throws(()=>suggestLink(url));
});

test("Catalogue rows keep the seller filter, live inventory and configured order",async()=>{
 const rows=[{id:randomUUID(),kind:"physical",stock:7,image_path:null},{id:randomUUID(),kind:"service",stock:null,image_path:null}];
 const calls=[];
 const db={from(table){
   const q={select:()=>q,eq(field,value){calls.push([table,field,value]);return q},gt:()=>q,order:()=>q,in:()=>q,
     data:table==="store_orders"?[{item_id:rows[0].id,quantity:2}]:rows};
   return q;
 }};
 const {catalogue}=moduleFor("lib/data/catalogue",{
  "./modules":{requireStoreAccess:async()=>{throw Error("Unexpected seller action")}},
  "@/lib/supabase/admin":{createAdminClient:()=>db},"./current-user":{},"./features":{},"@/lib/storage":{publicStorageUrl:v=>v}
 });
 const results=await catalogue(9,[rows[1].id,rows[0].id]);
 assert.deepEqual(Array.from(results,x=>x.stock),[null,5]);
 for(const table of ["catalogue_items","store_orders"])assert.ok(calls.some(([t,f,v])=>t===table && f==="user_id" && v===9));
});

test("Replaying a capture is idempotent and a refund prevents access",async()=>{
 const sale={id:4,digital_product_id:7,buyer_email:"buyer@example.test",buyer_name:"Test",access_token:"fixture",amount:50,currency:"INR",status:"pending"};
 let emails=0,writes=0;
 const db={from(table){
   assert.equal(table,"digital_product_sales");
   const checks=[];
   let update;
   const q={update(p){update=p;return q},select:()=>q,not:()=>q,is:()=>q,
    eq(key,value){checks.push([key,value]);return q},maybeSingle:async()=>{
      if (update) {writes++;Object.assign(sale,update);}
      return {data:{...sale}};
    },then(resolve){if (update) Object.assign(sale,update);resolve({error:null});}};
   return q;
 }};
 const {recordDigitalCapture,recordDigitalRefund}=moduleFor("lib/digital-settlement",{
   "@/lib/supabase/admin":{createAdminClient:()=>db},"@/lib/brevo":{sendPurchaseConfirmationEmail:async()=>emails++}
 },{process:{env:{NEXT_PUBLIC_SITE_URL:"https://example.test"}}});
 const captured={id:"test-payment",order_id:"test-order",status:"captured",captured:true,amount:5000,currency:"INR",amount_refunded:0};
 for(const patch of [{amount:1},{captured:false},{currency:"USD"},{status:"authorized"},{amount_refunded:25}]){
  assert.equal(await recordDigitalCapture({...captured,...patch}),false);
 }
 assert.equal(writes,0);
 assert.equal(await recordDigitalCapture(captured),true);
 assert.equal(await recordDigitalCapture(captured),true);
 assert.equal(writes,1);
 assert.equal(emails,1);
 await recordDigitalRefund(captured.id);
 assert.equal(sale.status,"refunded");
 assert.equal(await recordDigitalCapture(captured),false);
});

test("Studio accepts draft presentation edits and rejects commerce fields and cross-workspace content",async()=>{
 let result={title:"Fresh",preset:"Minimal",order:[1,0],hidden:[0]};
 let reservations=0;
 const query={select:()=>query,eq:()=>query,is:()=>query,single:async()=>({data:{workspace:"links",is_published:false}})};
 const db={from:()=>query,rpc:async()=>{reservations++;return {error:null}}};
 const {suggestDesign}=moduleFor("lib/data/studio",{
  "@/lib/supabase/admin":{createAdminClient:()=>db},"./current-user":{getCurrentUser:async()=>({id:5})},
  "./features":{requireFeature:async()=>{}},
  "@/lib/builder":{presets:{Minimal:["#fff","#000","#bbb","Arial"]},choices:()=>["Grid"],validate:()=>{}}
 },{process:{env:{STUDIO_PROVIDER_URL:"https://example.test",STUDIO_PROVIDER_TOKEN:"fixture"}},fetch:async()=>new Response(JSON.stringify(result)),TextDecoder});
 const design={title:"Old",blocks:[{kind:1,id:"a",refs:["1-12"]},{kind:0,id:"b",refs:["0-31"]}]};
 const patch=await suggestDesign(3,"Reorder and hide the link",design);
 assert.equal(patch.blocks[0].id,"b");
 assert.equal(patch.blocks[1].hidden,true);
 assert.equal(design.title,"Old");
 for (const invalid of [{price:1},{order:[0,0]},{layouts:["bogus",null]},{stock:500},{title:"<script>"},{catalogue:[]},{publish:true}]){
   result=invalid;
   await assert.rejects(()=>suggestDesign(3,"Change",design));
 }
 const usage=reservations;
 await assert.rejects(()=>suggestDesign(3,"Change",{...design,blocks:[{kind:2}]}));
 assert.equal(reservations,usage);
});
