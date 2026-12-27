import {createAdminClient} from "@/lib/supabase/admin";
import {seller} from "@/lib/data/catalogue";
import {createClient} from "@/lib/supabase/server";
import {changeOrder} from "@/lib/data/store-actions";

const transitions:Record<string,string[]>={requested:["reserved","cancelled"],reserved:["confirmed","cancelled"],confirmed:["fulfilled","cancelled"]};
const labels:Record<string,string>={reserved:"Reserve for 30 minutes",cancelled:"Cancel",confirmed:"Confirm order",fulfilled:"Mark fulfilled"};

async function sellerRequests(userId:number) {
  const db=await createClient();
  const {data,error}=await db.from("store_orders").select("*").eq("user_id",userId).order("created_at",{ascending:false});
  if(error) throw Error("Could not read orders.");
  const now=Date.now();
  return data.map(order=>({...order,state:order.state==="reserved" && Date.parse(order.expires_at)<=now?"expired":order.state}));
}

export default async function Orders(){
 const owner=await seller();
 const {data:sales,error:salesError}=await createAdminClient().from("digital_product_sales")
   .select("id,status,amount,currency,buyer_name,buyer_email,purchased_at,digital_products(title)")
   .eq("seller_user_id",owner.id).in("status",["paid","refunded"]).order("purchased_at",{ascending:false});
 if(salesError) throw Error("Digital sales unavailable");
 const data=await sellerRequests(owner.id);
 return <section className="mx-auto max-w-4xl space-y-4">
   <h1 className="text-3xl font-black">Orders & Payments</h1>
   <div className="grid gap-3 sm:grid-cols-3">
    <div className="rounded-xl bg-white p-4"><p>Awaiting review</p><strong>{data.filter(order=>order.state==="requested").length}</strong></div>
    <div className="rounded-xl bg-white p-4"><p>Awaiting fulfilment</p><strong>{data.filter(order=>order.state==="confirmed").length}</strong></div>
    <div className="rounded-xl bg-white p-4"><p>Digital sales after full refunds</p><strong>₹{sales.filter(sale=>sale.status==="paid" && sale.currency==="INR").reduce((sum,sale)=>sum+Number(sale.amount),0).toFixed(2)}</strong></div>
   </div>
   <p>These requests are unpaid. Confirming deducts inventory. Cancelling a confirmed order restores it.</p>
   <details className="rounded-xl bg-white p-4">
    <summary className="cursor-pointer font-semibold">Digital payments and refunds ({sales.length})</summary>
    {sales.map(sale=><div key={sale.id} className="mt-3 border-t pt-3">
      <p>{sale.buyer_name} · {sale.buyer_email}</p>
      <p>{sale.currency} {Number(sale.amount).toFixed(2)} · {sale.status} · {sale.purchased_at}</p>
    </div>)}
   </details>
   <details className="rounded-xl bg-white p-4">
    <summary className="cursor-pointer font-semibold">Customer history</summary>
    {[...new Set<string>(data.map(order=>order.email.toLowerCase()))].map(email=>{
      const orders=data.filter(row=>row.email.toLowerCase()===email);
      const total=orders.filter(row=>row.state==="fulfilled").reduce((sum,row)=>sum+Number(row.total_minor),0);
      return <div key={email} className="mt-3 border-t pt-3"><strong>{email}</strong> · {orders.length} requests · ₹{(total/100).toFixed(2)} fulfilled</div>;
    })}
   </details>
   {!data.length && <p>No requests yet.</p>}
   {data.map(order=>{
    const state=order.state;
    return <article key={order.id} className="space-y-2 rounded-xl bg-white p-5">
      <div className="flex flex-wrap justify-between gap-2"><strong>{order.quantity} × {order.title} · ₹{(order.total_minor/100).toFixed(2)}</strong><span>{state}</span></div>
      <p>{order.customer} · <a href={"mailto:"+encodeURIComponent(order.email).replace("%40","@")} className="underline">{order.email}</a></p>
      <p className="whitespace-pre-wrap">{order.delivery_details}</p>
      <p className="text-xs text-slate-500">{order.id} · {new Date(order.created_at).toISOString()}</p>
      <form action={changeOrder} className="flex flex-wrap gap-3">
        <input name="id" type="hidden" value={order.id}/>
        {transitions[state]?.map(next=><button key={next} name="state" value={next} className="rounded-lg border border-orange-200 px-4 py-2 font-bold text-primary">{labels[next]}</button>)}
      </form>
    </article>;
   })}
 </section>
}
