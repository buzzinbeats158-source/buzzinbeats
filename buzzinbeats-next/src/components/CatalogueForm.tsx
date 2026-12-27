"use client";
import {useState} from "react";
import {saveItem} from "@/lib/data/store-actions";

const kinds={physical:"Physical product",service:"Service",course:"Course",download:"Digital download"};
type Item={id:string;kind:keyof typeof kinds;title:string;details:string;category:string;sku:string;delivery:string;duration:string;price_minor:number;list_minor:number|null;stock:number|null;shipping_minor:number};

export default function CatalogueForm({item,files=[]}:{item?:Item;files?:{id:number;title:string}[]}) {
 const [kind,setKind]=useState(item?.kind??"physical");
 const [tracked,setTracked]=useState(item ? item.stock!==null : true);
 const [message,setMessage]=useState("");
 const [reuse,setReuse]=useState(false);
 const physical=kind==="physical";
 const digital=kind==="download";
 const control="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-normal";
 return <form className="grid gap-4 rounded-2xl bg-white p-5 text-sm font-semibold sm:grid-cols-2" action={async form=>{
   try {await saveItem(form);setMessage("Saved to your catalogue.");}
   catch(err){setMessage(err instanceof Error?err.message:"Could not save item.");}
 }}>
   <input type="hidden" name="id" value={item?.id??""}/>
   <input type="hidden" name="kind" value={kind}/>
   {!item && <label className="sm:col-span-2">Product type<select className={control} value={kind} onChange={e=>{setKind(e.target.value as keyof typeof kinds);setReuse(false)}}>
     {Object.entries(kinds).map(([value,label])=><option key={value} value={value}>{label}</option>)}
   </select></label>}
   {digital ? <>{!item && <label className="sm:col-span-2">Existing store download
     <select name="download" onChange={event=>setReuse(!!event.currentTarget.value)} className={control} defaultValue=""><option value="">Upload a new private file</option>
     {files.map(file=><option key={file.id} value={file.id}>{file.title}</option>)}</select>
   </label>}
   {!reuse && <><label>Download name<input className={control} name="title" defaultValue={item?.title} required maxLength={120}/></label>
   <label>Price (₹, zero for free)<input type="number" className={control} min="0" step="0.01" name="price" defaultValue={item?item.price_minor/100:0}/></label>
   {!item && <label>Private file<input type="file" className={control} name="download_file" required/></label>}
   <label>Thumbnail<input accept="image/jpeg,image/png,image/webp" className={control} type="file" name="image"/></label>
   </>}
   <p className="sm:col-span-2 font-normal">{item?"Changes appear in all storefronts that use this download.":"Existing downloads use the original file, title and price."} Paid storefront checkout requires seller activation.</p>
   </> : <>
     <label>Product name<input name="title" required maxLength={120} defaultValue={item?.title} className={control}/></label>
     <label>Category<input name="category" defaultValue={item?.category??""} className={control}/></label>
     <label>Price (₹)<input name="price" type="number" required min="0.01" step="0.01" defaultValue={item?item.price_minor/100:""} className={control}/></label>
     <label>Original price (₹, optional)<input name="original" type="number" step="0.01" min="0" defaultValue={item?.list_minor?item.list_minor/100:""} className={control}/></label>
     <label className="sm:col-span-2">Description<textarea name="details" className={control} maxLength={1500} defaultValue={item?.details}/></label>
     <label>Photo<input accept="image/jpeg,image/png,image/webp" className={control} type="file" name="image"/></label>
     {physical ? <>
       <label>SKU or size and colour code<input name="sku" className={control} defaultValue={item?.sku??""}/></label>
       <label>Shipping per order (₹)<input name="shipping" className={control} defaultValue={(item?.shipping_minor??0)/100} type="number" min="0" step="0.01"/></label>
     </> : <label>Duration or access period<input name="duration" required className={control} defaultValue={item?.duration??""}/></label>}
     <div><label><input type="checkbox" checked={tracked} onChange={e=>setTracked(e.target.checked)}/> {physical?"Track stock":"Limit capacity"}</label>
     {tracked && <label className="block">{physical?"Units on hand":"Places available"}<input className={control} name="stock" type="number" required min="0" defaultValue={item?.stock??0}/></label>}</div>
   </>}
   <label className="sm:col-span-2">{physical?"Public shipping or pickup instructions":"Public delivery instructions"}<textarea name="delivery" maxLength={500} required className={control} defaultValue={item?.delivery}/></label>
   <button className="rounded-lg bg-primary px-4 py-2 font-bold text-white">{item?"Save changes":"Add to catalogue"}</button>
   <p role="status">{message}</p>
 </form>;
}
