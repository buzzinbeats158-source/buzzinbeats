import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { cache } from "react";

export const brandPrices = cache(async () => {
  const { data, error } = await createAdminClient().from("brand_url_price")
    .select("fees,renewal_fees").single();
  if (error) throw error;
  return {
    purchase: data.fees as (number | null)[],
    renewal: (data.renewal_fees ?? []) as (number | null)[],
  };
});

export async function price(renewal = false) {
  const rates = await brandPrices();
  return renewal ? rates.purchase.map((fee, index) => rates.renewal[index] ?? fee) : rates.purchase;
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
  }[];
  names: { name: string; expires_at: string; brand_id: string | null; is_primary: boolean; disconnected_at: string | null }[];
}> {
  const db = createAdminClient();
  const [orders, names] = await Promise.all([
    db
      .from("brand_orders")
      .select("order_id,years,quantity,used,payment_id,paise,activation,activated_at")
      .eq("user_id", uid)
      .order("created_at", { ascending: false }),
    db
      .from("brand_urls")
      .select("name,expires_at,brand_id,is_primary,disconnected_at")
      .eq("user_id", uid)
      .order("expires_at"),
  ]);
  if (orders.error || names.error) throw Error("Could not load domains");
  return {
    orders: orders.data.map(({ payment_id, activation, activated_at, ...o }) => ({
      ...o,
      paid: !!payment_id,
      label: activation?.label ?? null,
      activationPending: !!activation && !activated_at && o.used === 0,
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
}) {
  if (
    !payment.order_id ||
    payment.status !== "captured" ||
    payment.currency !== "INR"
  )
    return;
  const { error } = await createAdminClient()
    .from("brand_orders")
    .update({ payment_id: payment.id })
    .eq("order_id", payment.order_id)
    .eq("paise", Number(payment.amount))
    .is("payment_id", null);
  if (error && error.code !== "PGRST205") throw error;
}

export async function subdomainPurchaseAllowed(uid: number) {
  const { data } = await createAdminClient().rpc("account_brand_limits", { owner_id: uid }).throwOnError();
  const row = Array.isArray(data) ? data[0] : data;
  return row?.allow_subdomain_purchase !== false;
}
