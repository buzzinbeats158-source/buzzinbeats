import { getPlanConfig } from "@/lib/data/subscription-plans";
import { redirect } from "next/navigation";
import { getActiveRazorpayKeyId } from "@/lib/payment-gateway";
import CheckoutForm from "@/components/CheckoutForm";

export default async function CheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string; cycle?: string }>;
}) {
  const { plan, cycle = "monthly" } = await searchParams;

  const PLAN_CONFIG = await getPlanConfig();
  if (!plan || !Object.hasOwn(PLAN_CONFIG, plan)) {
    redirect("/profile/subscription");
  }

  if (!["monthly","yearly"].includes(cycle)) redirect("/profile/subscription");
  const razorpayKeyId = await getActiveRazorpayKeyId();

  return (
    <div className="mx-auto max-w-2xl">
      <CheckoutForm plan={plan} planData={{name: PLAN_CONFIG[plan].name, monthly: PLAN_CONFIG[plan].monthly, yearly: PLAN_CONFIG[plan].yearly}} cycle={cycle} razorpayKeyId={razorpayKeyId} />
    </div>
  );
}
