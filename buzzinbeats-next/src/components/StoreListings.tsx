"use client";
import Image from "next/image";
import {useActionState,useState} from "react";
import type {Listing} from "@/lib/data/catalogue";
import {requestOrder} from "@/lib/data/request-order";

function OrderForm({item,page}:{item:Listing;page:number}){
 const [key]=useState(()=>crypto.randomUUID());
 const [message,send,pending]=useActionState(requestOrder,"");
 if (message.startsWith("Received")) return <p role="status">{message}</p>;
 const field="block w-full rounded-lg border border-slate-300 p-2 text-sm";
 return <form action={send} className="mt-3 space-y-3 text-left">
   <input type="hidden" name="page" value={page}/>
   <input type="hidden" name="item" value={item.id}/>
   <input type="hidden" name="key" value={key}/>
   <label className="block">Name<input className={field} required name="name" autoComplete="name" maxLength={120}/></label>
   <label className="block">Email<input className={field} type="email" autoComplete="email" name="email" maxLength={254} required/></label>
   <label className="block">Quantity<input className={field} name="quantity" type="number" min={1} max={Math.min(100,item.stock??100)} defaultValue={1} required/></label>
   <label className="block">{item.kind==="physical"?"Delivery address or pickup preference":"Preferred time or access requirements"}
   <textarea className={field} name="details" maxLength={700} required={item.kind==="physical"}/></label>
   <p className="text-sm">{item.shipping_minor>0 && "Shipping applies once per order. "}The seller will confirm price and availability.</p>
   <p className="text-sm">The seller receives your contact and delivery details to respond to this request. No payment is collected.</p>
   <button className="rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white" disabled={pending}>{pending?"Submitting…":"Send request"}</button>
   <p role="status">{message}</p>
 </form>
}

export default function StoreListings({items,page}:{items:Listing[];page?:number}){
 if(!items.length)return null;
 return <section aria-label="Store catalogue" className="mx-auto grid max-w-5xl gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
 {items.map(item=><article key={item.id} className="space-y-3 overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 text-left text-slate-900">
   {item.image && <Image unoptimized width={960} height={540} src={item.image} alt={item.title} className="aspect-video w-full rounded-xl object-cover"/>}
   <h2 className="text-lg font-bold">{item.title}</h2>
   {item.category && <p className="text-xs font-semibold">{item.category}</p>}
   <p className="whitespace-pre-wrap text-sm">{item.details}</p>
   <p className="font-bold">{item.price_minor ? "₹"+(item.price_minor/100).toFixed(2):"Free"} {item.list_minor!==null && item.list_minor>item.price_minor && <del className="font-normal text-slate-500">₹{item.list_minor/100}</del>}</p>
   {item.shipping_minor>0 && <p>Shipping ₹{item.shipping_minor/100}</p>}
   <p className="text-sm">{[item.duration,item.delivery].filter(Boolean).join(" · ")}</p>
   {item.stock!==null && <p>{item.stock===0?"Sold out":item.stock+" remaining"}</p>}
   {item.kind==="download" ? (item.price_minor>0 ? <p>Paid checkout unavailable</p> : page ? <a className="font-bold underline" href={"/digital-product/"+item.download_id+"/download?store="+page}>Download</a> : <span>Free download</span>)
   : item.stock!==0 && (page ? <details><summary className="cursor-pointer font-bold text-orange-700">Request order</summary><OrderForm item={item} page={page}/></details>:<span>Request order</span>)}
 </article>)}
 </section>
}
