import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { cache } from "react";

export const brandPrices = cache(async () => {
  const { data, error } = await createAdminClient().from("brand_url_price")
    .select("fees,renewal_fees,purchase_paused,renewal_paused").single();
  if (error) throw error;
  return {
    purchasePaused: data.purchase_paused !== false,
    renewalPaused: data.renewal_paused !== false,
    purchase: data.fees as (number | null)[],
    renewal: (data.renewal_fees ?? []) as (number | null)[],
  };
});

export async function price(renewal = false) {
  const rates = await brandPrices();
  return Array.from({ length: 10 }, (_, index) =>
    (renewal ? rates.renewal[index] : null) ?? rates.purchase[index] ?? null,
  );
}
export async function purchase(uid: number): Promise<{
  orders: {
    order_id: string;
    quantity: number;
    used: number;
    years: number;
    paid: boolean;
    paise: number;
    label: string | null;
    activationPending: boolean;
    refunded: boolean;
    renewal: boolean;
    created_at: string;
    activated_at: string | null;
  }[];
  names: { management_id: string; page_id:number|null; name: string; expires_at: string; brand_id: string | null; is_primary: boolean; disconnected_at: string | null }[];
}> {
  const db = createAdminClient();
  const [orders, names] = await Promise.all([
    db
      .from("brand_orders")
      .select("order_id,years,quantity,used,payment_id,paise,activation,activated_at,created_at,refunded_at")
      .eq("user_id", uid)
      .order("created_at", { ascending: false }),
    db
      .from("brand_urls")
      .select("management_id,page_id,name,expires_at,brand_id,is_primary,disconnected_at")
      .eq("user_id", uid)
      .order("expires_at"),
  ]);
  if (orders.error || names.error) throw Error("Could not load domains");
  return {
    orders: orders.data.map(({ payment_id, activation, activated_at, refunded_at, ...o }) => ({
      ...o,
      paid: !!payment_id && !refunded_at,
      refunded: !!refunded_at,
      renewal: activation?.renewal === true,
      activated_at,
      label: activation?.label ?? null,
      activationPending: !!activation && !activated_at && !refunded_at && o.used < o.quantity,
    })),
    names: names.data,
  };
}

export async function settle(payment: {
  id: string;
  order_id: string | null;
  amount: number | string;
  currency: string;
  status: string;
  amount_refunded?: number | string;
}) {
  const refunded = payment.status === "refunded" || Number(payment.amount_refunded ?? 0) > 0;
  if (!payment.id || !payment.order_id ||
    (!refunded && payment.status !== "captured") ||
    payment.currency !== "INR" || !Number.isSafeInteger(Number(payment.amount))) return;

  const db = createAdminClient();
  const { error } = await db.from("brand_orders")
    .update(refunded ? { payment_id: payment.id, refunded_at: new Date().toISOString() } : { payment_id: payment.id })
    .eq("order_id", payment.order_id).eq("paise", Number(payment.amount)).is("payment_id", null);
  if (error && error.code !== "PGRST205") throw error;
  if (!refunded && !error) {
    // Settle first. Failure to activate must never roll back a verified credit.
    const {data:order}=await db.from("brand_orders").select("user_id,activation")
      .eq("order_id",payment.order_id).eq("payment_id",payment.id)
      .eq("paise",Number(payment.amount)).is("refunded_at",null).is("activated_at",null)
      .maybeSingle().throwOnError();
    if(order?.activation?.manual===false){
      const {error:activationError}=await db.rpc("complete_brand_order",{
        owner_id:order.user_id,purchase_id:payment.order_id
      });
      if(activationError)console.warn("Paid domain awaiting activation",activationError.code);
    }
  }
  if (refunded && !error) {
    await db.from("brand_orders").update({ refunded_at: new Date().toISOString() })
      .eq("order_id", payment.order_id).eq("paise", Number(payment.amount))
      .eq("payment_id", payment.id).is("refunded_at", null).throwOnError();
  }
}

export async function subdomainPurchaseAllowed(uid: number) {
  const { data } = await createAdminClient().rpc("account_brand_limits", { owner_id: uid }).throwOnError();
  const row = Array.isArray(data) ? data[0] : data;
  return row?.allow_subdomain_purchase !== false;
}
