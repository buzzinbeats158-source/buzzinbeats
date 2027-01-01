import {settleDomains} from "@/lib/domain-payment";
import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {recordDigitalCapture,recordDigitalRefund} from "@/lib/digital-settlement";
import {verifyWebhookSignature,razorpayClient,productClient} from "@/lib/razorpay";

/**
 * Mirrors Laravel PaymentController::webhook(). Razorpay signs the raw
 * request body — must read request.text() (not .json()) before any
 * parsing, or the HMAC will never match. No CSRF protection needed here
 * (this is a server-to-server webhook, not a browser form), matching the
 * Laravel route's CSRF exemption for this one path.
 */
export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-razorpay-signature");

  if (!signature || !await verifyWebhookSignature(rawBody, signature)) {
    return NextResponse.json({ message: "Invalid signature" }, { status: 400 });
  }

  const payload = JSON.parse(rawBody);
  const event = payload.event as string;
  const data = payload.payload?.payment?.entity;

  if(event==="payment.captured" && data?.id && await settleDomains(data)) return NextResponse.json({status:"ok"});
  if (data?.order_id && data.id && (event==="payment.captured" || event==="payment.failed")) {
    const {data:matched,error}=await createAdminClient().rpc("premium_settle",{
      oid:data.order_id,pid:data.id,total:data.amount,iso:data.currency,outcome:event==="payment.captured"?"paid":"failed"
    });
    if(error && error.code!=="PGRST202") return NextResponse.json({error:"Retry settlement"},{status:503});
    if(matched) return NextResponse.json({status:"ok"});
  }
  if (event==="refund.processed" || event==="payment.refunded") {
    const paymentId=payload.payload?.refund?.entity?.payment_id??data?.id;
    if (!paymentId) return NextResponse.json({error:"Missing payment reference"},{status:422});
    const db=createAdminClient();
    const {data:slots}=await db.from("custom_domain_purchases").select("id").eq("capture_id",paymentId).throwOnError();
    if(slots?.length){
      const payment=await (await razorpayClient()).payments.fetch(paymentId);
      if(payment.status==="refunded") await db.from("custom_domain_purchases").update({payment_status:"refunded",expires_at:new Date().toISOString()}).eq("capture_id",paymentId).throwOnError();
      return NextResponse.json({status:"ok"});
    }
    const {data:addon,error:lookupError}=await db.from("premium_orders").select("id").eq("payment",paymentId).eq("status","paid").maybeSingle();
    if(lookupError && lookupError.code!=="PGRST205")return NextResponse.json({error:"Retry refund lookup"},{status:503});
    if(addon){
      const payment=await (await razorpayClient()).payments.fetch(paymentId);
      if(payment.id===paymentId && payment.status==="refunded" && Number(payment.amount_refunded)===Number(payment.amount)){
        await db.from("premium_orders").update({status:"refunded"}).eq("id",addon.id).throwOnError();
      }
      return NextResponse.json({status:"ok"});
    }
    const refund = payload.payload?.refund?.entity;
    const brandLookup = db.from("brand_orders").select("order_id");
    const { data: brandOrder } = await (data?.order_id
      ? brandLookup.eq("order_id", data.order_id)
      : brandLookup.eq("payment_id", paymentId)).maybeSingle().throwOnError();
    if (brandOrder || refund?.status === "processed") {
      const payment = await (await razorpayClient()).payments.fetch(paymentId);
      if (payment.id === paymentId && (!brandOrder || payment.order_id === brandOrder.order_id)) {
        const { settle } = await import("@/lib/brand-url");
        await settle({
          ...payment,
          amount_refunded: refund?.status === "processed" && refund.payment_id === payment.id
            ? Math.max(Number(payment.amount_refunded || 0), Number(refund.amount || 0))
            : payment.amount_refunded,
        });
      }
      if (brandOrder) return NextResponse.json({ status: "ok" });
    }
    const {data:related,error}=await createAdminClient().from("digital_product_sales").select("id")
      .eq("razorpay_payment_id",paymentId).eq("status","paid").maybeSingle();
    if (error) return NextResponse.json({error:"Retry refund reconciliation."},{status:503});
    if (related) {
      const payment=await productClient().payments.fetch(paymentId);
      if(payment.id===paymentId && payment.status==="refunded" && Number(payment.amount_refunded)===Number(payment.amount))
        await recordDigitalRefund(payment.id);
    }
  }
  if (event === "payment.captured") {
    if (data?.order_id && data?.id) {
      const { settle } = await import("@/lib/brand-url");
      await settle(data);
      await recordDigitalCapture(data);
    }
    await updatePaymentStatus(data?.id, "paid");
  } else if (event === "payment.failed") {
    await updatePaymentStatus(data?.id, "failed");
  }

  return NextResponse.json({ status: "ok" });
}

async function updatePaymentStatus(razorpayPaymentId: string | undefined, status: "paid" | "failed") {
  if (!razorpayPaymentId) return;
  const supabase = createAdminClient();
  await supabase
    .from("payments")
    .update({ status })
    .eq("razorpay_payment_id", razorpayPaymentId).neq("status","refunded").neq("status","paid");
}
