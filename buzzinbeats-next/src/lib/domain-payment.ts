import "server-only"
import {createAdminClient} from "@/lib/supabase/admin"

export async function settleDomains(payment:{id:string;order_id:string;amount:string|number;currency:string;status:string},uid?:number){
 if(!payment.order_id || payment.status!=="captured" || payment.currency!=="INR") return false
 const db=createAdminClient()
 const {data}=await db.from("custom_domain_purchases").select("amount_minor,user_id,payment_status,capture_id").eq("checkout_id",payment.order_id).throwOnError()
 if(!data?.length || data.some(row=>uid!==undefined && row.user_id!==uid) ||
    data.reduce((sum,row)=>sum+Number(row.amount_minor),0)!==Number(payment.amount)) return false
 if(data.every(row=>row.payment_status==="paid" && row.capture_id===payment.id)) return true
 const expiry=new Date()
 expiry.setUTCFullYear(expiry.getUTCFullYear()+1)
 const {data:paid}=await db.from("custom_domain_purchases").update({
   payment_status:"paid",capture_id:payment.id,verified_at:new Date().toISOString(),expires_at:expiry.toISOString()
 }).eq("checkout_id",payment.order_id).eq("payment_status","pending").select("id").throwOnError()
 return paid?.length===data.length
}
