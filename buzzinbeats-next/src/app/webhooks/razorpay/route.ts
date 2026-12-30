import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {recordDigitalCapture,recordDigitalRefund} from "@/lib/digital-settlement";
import {verifyWebhookSignature,razorpayClient} from "@/lib/razorpay";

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

  if (!signature || !verifyWebhookSignature(rawBody, signature)) {
    return NextResponse.json({ message: "Invalid signature" }, { status: 400 });
  }

  const payload = JSON.parse(rawBody);
  const event = payload.event as string;
  const data = payload.payload?.payment?.entity;

  if (event==="refund.processed" || event==="payment.refunded") {
    const paymentId=payload.payload?.refund?.entity?.payment_id??data?.id;
    if (!paymentId) return NextResponse.json({error:"Missing payment reference"},{status:422});
    const {data:related,error}=await createAdminClient().from("digital_product_sales").select("id")
      .eq("razorpay_payment_id",paymentId).eq("status","paid").maybeSingle();
    if (error) return NextResponse.json({error:"Retry refund reconciliation."},{status:503});
    if (related) {
      const payment=await (await razorpayClient()).payments.fetch(paymentId);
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
