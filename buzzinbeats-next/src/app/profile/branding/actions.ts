"use server";
import { price, purchase, settle } from "@/lib/brand-url";
import { getCurrentUser } from "@/lib/data/current-user";
import { requireFeature } from "@/lib/data/features";
import { getActiveRazorpayKeyId } from "@/lib/payment-gateway";
import { razorpayClient } from "@/lib/razorpay";
import { createAdminClient } from "@/lib/supabase/admin";

async function owner() {
  await requireFeature("branding");
  const user = await getCurrentUser();
  if (!user) throw Error("Sign in required");
  return user.id as number;
}

export async function checkout(quote: number) {
  const uid = await owner();
  const client = await razorpayClient();
  let row = await purchase(uid);
  if (!row) {
    const amount = await price();
    if (!amount || amount !== quote) throw Error("Price changed");
    const order = await client.orders.create({
      amount,
      currency: "INR",
      receipt: "brand_" + crypto.randomUUID().replaceAll("-", ""),
      notes: { purpose: "brand_url", user_id: String(uid) },
    });
    // Only expose the single winning order, even across simultaneous tabs.
    const { error } = await createAdminClient()
      .from("brand_urls")
      .insert({ user_id: uid, paise: amount, order_id: order.id });
    if (error && error.code !== "23505") throw error;
    row = await purchase(uid);
  }
  if (row.payment_id) return null;
  if (row.paise !== quote) throw Error("Reload price");
  const key =
    (await getActiveRazorpayKeyId()) || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
  if (!key) throw Error("Gateway unavailable");
  return { key, amount: quote, order_id: String(row.order_id) };
}

export async function checkPayment() {
  const uid = await owner();
  const row = await purchase(uid);
  if (!row) return false;
  if (row.payment_id) return true;
  const payments = await (
    await razorpayClient()
  ).orders.fetchPayments(row.order_id);
  for (const payment of payments.items) {
    if (payment.order_id === row.order_id) await settle(payment);
  }
  return Boolean((await purchase(uid))?.payment_id);
}

export async function claim(name: string, page: number) {
  const uid = await owner();
  if (typeof name !== "string" || !Number.isSafeInteger(page))
    return "Invalid selection.";
  const { data, error } = await createAdminClient()
    .from("brand_urls")
    .update({ name: name.trim().toLowerCase(), page_id: page })
    .eq("user_id", uid)
    .not("payment_id", "is", null)
    .is("name", null)
    .select("name")
    .maybeSingle();
  if (error?.code === "23505" || error?.code === "23514")
    return "That name is taken, reserved or invalid. Choose another at no extra cost.";
  if (error || !data)
    return "Could not claim this address. Reload and check your page and payment.";
  return "";
}
