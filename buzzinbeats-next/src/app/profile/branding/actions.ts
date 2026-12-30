"use server";
import { price, settle } from "@/lib/brand-url";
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

export async function checkout(years: number, quantity: number, quote: number) {
  const uid = await owner();
  if(process.env.DOMAIN_ROUTING !== "on" || process.env.VERIFIED_WILDCARD !== "15bzz.com") throw Error("Domain setup pending");
  const rates = await price();
  if (!Number.isInteger(years) || years < 1 || years > 10)
    throw Error("Invalid term");
  const unit = rates[years - 1];
  if (
    !unit ||
    !Number.isSafeInteger(quantity) ||
    quantity < 1 ||
    unit * quantity !== quote ||
    quote > 2147483647
  )
    throw Error("Invalid quote");
  const db = createAdminClient();
  const pending = async () => {
    const { data, error } = await db
      .from("brand_orders")
      .select("order_id")
      .match({ user_id: uid, years, quantity, paise: quote })
      .is("payment_id", null)
      .maybeSingle();
    if (error) throw error;
    return data?.order_id as string | undefined;
  };
  let id = await pending();
  if (!id) {
    const order = await (
      await razorpayClient()
    ).orders.create({
      amount: quote,
      currency: "INR",
      receipt: "brand_" + crypto.randomUUID().replaceAll("-", ""),
      notes: {
        purpose: "brand_url",
        user_id: String(uid),
        years: String(years),
        quantity: String(quantity),
      },
    });
    const { error } = await db.from("brand_orders").insert({
      user_id: uid,
      order_id: order.id,
      years,
      quantity,
      paise: quote,
    });
    if (error && error.code !== "23505") throw error;
    id = error ? await pending() : order.id;
  }
  const key =
    (await getActiveRazorpayKeyId()) || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
  if (!key || !id) throw Error("Checkout unavailable");
  return { key, amount: quote, order_id: id };
}

export async function checkPayment(id: string) {
  const uid = await owner();
  const { data } = await createAdminClient()
    .from("brand_orders")
    .select("payment_id")
    .match({ user_id: uid, order_id: id })
    .single();
  if (!data) return false;
  if (data.payment_id) return true;
  const payments = await (await razorpayClient()).orders.fetchPayments(id);
  for (const payment of payments.items) {
    if (payment.order_id === id && payment.status === "captured")
      await settle(payment);
  }
  const { data: paid } = await createAdminClient()
    .from("brand_orders")
    .select("payment_id")
    .match({ user_id: uid, order_id: id })
    .single();
  return !!paid?.payment_id;
}

export async function claim(order: string, name: string, page: number | null) {
  const uid = await owner();
  if (
    typeof name !== "string" ||
    typeof order !== "string" ||
    (page !== null && !Number.isSafeInteger(page))
  )
    return "Invalid selection.";
  const { error } = await createAdminClient().rpc("use_brand_credit", {
    owner_id: uid,
    purchase_id: order,
    label: name.trim().toLowerCase(),
    target_id: page,
    renewal: page === null,
  });
  if (error?.code === "23505" || error?.code === "23514")
    return "Name taken, reserved or invalid. Your credit is unchanged.";
  return error
    ? "Could not apply credit. Reload and check your balance and page."
    : "";
}
