import { getCurrentUser } from "@/lib/data/current-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { notFound } from "next/navigation";
export default async function Invoice({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) notFound();
  const { data: o } = await createAdminClient()
    .from("premium_orders")
    .select("*")
    .eq("id", (await params).id)
    .eq("user_id", user.id)
    .eq("status", "paid")
    .maybeSingle();
  if (!o) notFound();
  const money = (value: number) => o.currency + " " + (value / 100).toFixed(2);
  return (
    <article className="mx-auto max-w-xl space-y-4 break-words rounded-xl border bg-white p-6">
      <h1 className="text-xl font-bold">Invoice · {o.id}</h1>
      <p className="whitespace-pre-line">
        {process.env.INVOICE_SELLER_DETAILS || "BuzzinBeats"}
      </p>
      <p>
        Billed to {user.name} · {user.email}
      </p>
      <p>
        {new Date(o.paid_at).toLocaleDateString("en-GB")} · Razorpay {o.payment}
      </p>
      <p>
        {o.item} · {o.months} months · {money(o.amount - o.tax_amount)}
      </p>
      <p>Tax · {money(o.tax_amount)}</p>
      <p className="border-t pt-3 font-bold">Paid · {money(o.amount)}</p>
    </article>
  );
}
