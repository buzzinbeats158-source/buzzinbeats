import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { productClient, verifyPaymentSignature } from "@/lib/razorpay";
import {recordDigitalCapture} from "@/lib/digital-settlement";

/** Mirrors DigitalProductPaymentController::verifyPayment() — step 4. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature, sale_id: saleId } = await request.json();

  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature || !saleId) {
    return NextResponse.json({ error: "Invalid request" }, { status: 422 });
  }

  const supabase = createAdminClient();
  const { data: sale } = await supabase
    .from("digital_product_sales")
    .select("*, digital_products(title)")
    .eq("id", saleId)
    .eq("digital_product_id", id)
    .eq("razorpay_order_id", razorpay_order_id)
    .maybeSingle();

  if (!sale) return NextResponse.json({ error: "Checkout session not found." }, { status: 404 });
  if (!sale.email_verified_at) {
    return NextResponse.json({ error: "Email not verified for this checkout session." }, { status: 422 });
  }

  if (!await verifyPaymentSignature({ orderId: razorpay_order_id, paymentId: razorpay_payment_id, signature: razorpay_signature }, true)) {
    // An invalid callback must never downgrade a completed purchase.
    return NextResponse.json({ error: "Payment verification failed. Please contact support if amount was deducted." }, { status: 422 });
  }

  if (sale.status!=="pending" && sale.status!=="paid") return NextResponse.json({error:"Checkout closed."},{status:409});
  try {
    const payment=await (productClient()).payments.fetch(razorpay_payment_id);
    if(payment.id!==razorpay_payment_id || payment.order_id!==sale.razorpay_order_id ||
        !await recordDigitalCapture(payment,razorpay_signature))
      return NextResponse.json({error:"Waiting for confirmed payment."},{status:409});
  } catch {
    return NextResponse.json({error:"Could not confirm payment. Please retry."},{status:503});
  }
  const origin=process.env.NEXT_PUBLIC_SITE_URL || "https://buzzinbeats.com";
  const downloadUrl=new URL("/digital-product/"+id+"/download?token="+sale.access_token,origin).href;
  return NextResponse.json({success:true,access_token:sale.access_token,download_url:downloadUrl});
}
