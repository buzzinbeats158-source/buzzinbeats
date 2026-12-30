import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { cache } from "react";

export const price = cache(async () => {
  const { data, error } = await createAdminClient()
    .from("brand_url_price")
    .select("paise")
    .single();
  if (error) throw error;
  return data.paise as number | null;
});
export async function purchase(uid: number) {
  const { data, error } = await createAdminClient()
    .from("brand_urls")
    .select("*")
    .eq("user_id", uid)
    .maybeSingle();
  if (error) throw error;
  return data;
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
    .from("brand_urls")
    .update({ payment_id: payment.id })
    .eq("order_id", payment.order_id)
    .eq("paise", Number(payment.amount))
    .is("payment_id", null);
  if (error) throw error;
}
