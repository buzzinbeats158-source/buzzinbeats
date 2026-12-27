import Link from "next/link";
import {seller} from "@/lib/data/catalogue";
import {createClient} from "@/lib/supabase/server";
import {archiveItem} from "@/lib/data/store-actions";
import CatalogueForm from "@/components/CatalogueForm";

export default async function Inventory() {
 const owner=await seller();
 const db=await createClient();
 const [items,files,holds]=await Promise.all([
  db.from("catalogue_items").select("*").eq("user_id",owner.id).order("created_at",{ascending:false}),
  db.from("digital_products").select("id,title,pages!inner(workspace)").eq("pages.workspace","store").eq("user_id",owner.id).is("deleted_at",null),
  db.from("store_orders").select("item_id,quantity").eq("user_id",owner.id).eq("state","reserved").gt("expires_at",new Date().toISOString())
 ]);
 if(items.error||files.error||holds.error) throw Error("Could not load inventory.");
 return <section className="mx-auto max-w-4xl space-y-4">
   <h1 className="text-3xl font-black">My Products</h1>
   <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
     <div className="rounded-xl bg-white p-4">Active products <strong>{items.data.filter(row=>!row.archived).length}</strong></div>
     <div className="rounded-xl bg-white p-4">Sold out <strong>{items.data.filter(row=>!row.archived && row.stock!==null && row.stock<=holds.data.filter(h=>h.item_id===row.id).reduce((sum,h)=>sum+h.quantity,0)).length}</strong></div>
     <div className="rounded-xl bg-white p-4">Reserved units <strong>{holds.data.reduce((sum,h)=>sum+h.quantity,0)}</strong></div>
   </div>
   <p>Price and stock changes apply to every storefront using this catalogue.</p>
   <details className="rounded-xl bg-white p-4"><summary className="cursor-pointer font-bold text-primary">Add product</summary>
     <CatalogueForm files={files.data.filter(file=>!items.data.some(i=>i.download_id===file.id))}/>
   </details>
   <Link className="block font-semibold text-primary" href="/dashboard/digital-products">Manage digital files ↗</Link>
   {items.data.map(item=>{
     const held=holds.data.filter(row=>row.item_id===item.id).reduce((total,row)=>total+row.quantity,0);
     return <article key={item.id} className="rounded-xl bg-white p-5">
       <div className="flex flex-wrap items-center justify-between gap-3">
         <div><h2 className="font-bold">{item.title}</h2><p className="text-sm text-slate-500">{item.kind} · {item.sku} {item.kind!=="download" && "₹"+(item.price_minor/100).toFixed(2)}</p></div>
         {item.stock!==null && <p>{item.stock-held} available · {held} reserved</p>}
         <form action={archiveItem}><input type="hidden" name="id" value={item.id}/><button name="archive" value={item.archived?"no":"yes"}>{item.archived?"Restore":"Archive"}</button></form>
       </div>
       {(item.kind!=="download" || !files.data.some(file=>file.id===item.download_id)) && <details><summary className="mt-3 cursor-pointer font-semibold text-primary">Edit product</summary><CatalogueForm item={item}/></details>}
     </article>;
   })}
 </section>;
}
