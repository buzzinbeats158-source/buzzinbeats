import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { cache } from "react";

export const price = cache(async () => {
  const { data, error } = await createAdminClient()
    .from("brand_url_price")
    .select("annual,biennial")
    .single();
  if (error) throw error;
  return data as { annual: number | null; biennial: number | null };
});
export async function purchase(
  uid: number,
): Promise<{
  orders: {
    order_id: string;
    quantity: number;
    used: number;
    years: number;
    paid: boolean;
    paise: number;
  }[];
  names: { name: string; expires_at: string }[];
}> {
  const db = createAdminClient();
  const [orders, names] = await Promise.all([
    db
      .from("brand_orders")
      .select("order_id,years,quantity,used,payment_id,paise")
      .eq("user_id", uid)
      .order("created_at", { ascending: false }),
    db
      .from("brand_urls")
      .select("name,expires_at")
      .eq("user_id", uid)
      .order("expires_at"),
  ]);
  if (orders.error || names.error) throw Error("Could not load domains");
  return {
    orders: orders.data.map(({ payment_id, ...o }) => ({
      ...o,
      paid: !!payment_id,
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
  if (error) throw error;
}
