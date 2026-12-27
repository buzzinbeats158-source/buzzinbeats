import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendPurchaseConfirmationEmail } from "@/lib/brevo";

type Receipt = {
  id:string; order_id:string|null; captured:boolean; status:string; currency:string;
  amount:number|string; amount_refunded?:number|string;
};

// Both the signed payment callback and the signed webhook use the stored gateway order.
// The conditional transition owns email delivery, so retrying cannot create a second sale.
export async function recordDigitalCapture(payment:Receipt, signature?:string) {
  if (!payment.order_id || !payment.id || !payment.captured || payment.status!=="captured" ||
    payment.currency!=="INR" || Number(payment.amount_refunded)>0) return false;
  const db=createAdminClient();
  const {data:sale,error}=await db.from("digital_product_sales")
    .select("id,status,amount,currency,digital_product_id,razorpay_payment_id,buyer_email,buyer_name,access_token,digital_products(title)")
    .eq("razorpay_order_id",payment.order_id).not("email_verified_at","is",null).maybeSingle();
  if(error)throw Error("Could not look up purchase.");
  if (!sale || sale.currency!==payment.currency || Number(payment.amount)!==Math.max(100,Math.round(Number(sale.amount)*100))) return false;
  if (sale.status==="paid") return sale.razorpay_payment_id===payment.id;
  if (sale.status!=="pending") return false;
  const {data:confirmed,error:writeError}=await db.from("digital_product_sales")
    .update({razorpay_payment_id:payment.id,...(signature?{razorpay_signature:signature}:{}),status:"paid",purchased_at:new Date().toISOString()})
    .eq("id",sale.id).eq("razorpay_order_id",payment.order_id).eq("status","pending")
    .is("purchased_at",null).select("id").maybeSingle();
  if(writeError)throw Error("Could not record capture.");
  if(!confirmed){
    const {data:record}=await db.from("digital_product_sales").select("id").eq("id",sale.id).eq("status","paid").eq("razorpay_payment_id",payment.id).maybeSingle();
    return !!record;
  }
  const product=Array.isArray(sale.digital_products)?sale.digital_products[0]:sale.digital_products;
  const origin=process.env.NEXT_PUBLIC_SITE_URL || "https://buzzinbeats.com";
  try{
    await sendPurchaseConfirmationEmail({
      toEmail:sale.buyer_email,buyerName:sale.buyer_name,productTitle:product?.title??"Digital Product",
      downloadUrl:new URL("/digital-product/"+sale.digital_product_id+"/download?token="+sale.access_token,origin).href
    });
  }catch{console.warn("Digital purchase notification unavailable",sale.id);}
  return true;
}

export async function recordDigitalRefund(paymentId:string) {
  const db=createAdminClient();
  const {error}=await db.from("digital_product_sales").update({status:"refunded",updated_at:new Date().toISOString()})
    .eq("razorpay_payment_id",paymentId).eq("status","paid");
  if(error) throw Error("Could not reconcile refund");
}
