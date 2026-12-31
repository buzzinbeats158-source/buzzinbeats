"use server";
import { stagingSubdomains } from "@/lib/staging";
import { revalidatePath } from "next/cache";
import { getBrandOwner, brandedSubdomainsEnabled, validatedBrandDomain } from "@/lib/data/brand-profiles";
import { price, settle, subdomainPurchaseAllowed } from "@/lib/brand-url";
import { getActiveRazorpayKeyId } from "@/lib/payment-gateway";
import { razorpayClient } from "@/lib/razorpay";
import { createAdminClient } from "@/lib/supabase/admin";

async function owner() {
  return (await getBrandOwner()).id as number;
}

export async function createBrand(form: FormData) {
  const uid = await owner();
  const name = String(form.get("name") || "").trim();
  if (!name || name.length > 150) throw Error("Enter a brand name up to 150 characters.");
  await createAdminClient().from("brand_profiles").insert({
    user_id: uid, branding: { name, enabled: true, social: [], hidden: [] },
  }).throwOnError();
  revalidatePath("/dashboard/brands-domains");
}

export async function domainAvailable(name: string) {
  await owner();
  const label = name.trim().toLowerCase();
  if ((!brandedSubdomainsEnabled() && !stagingSubdomains) || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(label) ||
      label.startsWith("xn--") || "api dashboard profile admin login support www webhooks checkout assets mail app cdn auth staging dev".split(" ").includes(label))
    return false;
  const { data } = await createAdminClient().from("brand_urls").select("name")
    .eq("name", label).maybeSingle().throwOnError();
  return !data;
}

export async function checkout(years: number, quote: number, input: { label: string; brandId: string; brandName: string; renewal?: boolean }) {
  if (stagingSubdomains) throw Error("Subdomain checkout is disabled during staging tests.");
  const quantity = 1;
  const uid = await owner();
  if(process.env.DOMAIN_ROUTING !== "on" || process.env.VERIFIED_WILDCARD !== "15bzz.com") throw Error("Domain setup pending");
  const renewal = input.renewal === true;
  if (!renewal && !await subdomainPurchaseAllowed(uid)) throw Error("New subdomain orders are unavailable on this plan.");
  const rates = await price(renewal);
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
  const label = input.label.trim().toLowerCase();
  const brandId = input.brandId || null;
  const brandName = input.brandName.trim();
  if (!renewal && !brandId && (!brandName || brandName.length > 150)) throw Error("Enter a brand name.");
  if (renewal) {
    const { data } = await db.from("brand_urls").select("name").eq("user_id", uid)
      .eq("name", label).maybeSingle().throwOnError();
    if (!data) throw Error("Domain unavailable.");
  } else if (brandId) {
    const { data } = await db.from("brand_profiles").select("id").eq("id", brandId)
      .eq("user_id", uid).eq("status", "active").maybeSingle().throwOnError();
    if (!data) throw Error("Brand unavailable.");
  }
  const pending = async () => {
    const { data, error } = await db
      .from("brand_orders")
      .select("order_id,years,paise,activation")
      .eq("user_id", uid).eq("activation->>label", label)
      .is("payment_id", null)
      .eq("hold_released", false)
      .maybeSingle();
    if (error) throw error;
    if (data && (data.years !== years || data.paise !== quote ||
        data.activation.brandId !== brandId || data.activation.brandName !== brandName || Boolean(data.activation.renewal) !== renewal))
      throw Error("A checkout for this name is already pending. Check its payment status first.");
    return data?.order_id as string | undefined;
  };
  await db.from("brand_orders").update({ hold_released: true })
    .eq("activation->>label", label).is("payment_id", null).eq("hold_released", false)
    .lt("created_at", new Date(Date.now() - 60 * 60 * 1000).toISOString()).throwOnError();
  let id = await pending();
  if (!id) {
    if (!renewal && !await domainAvailable(label)) throw Error("This subdomain is unavailable.");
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
      activation: { label, brandId, brandName, renewal },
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
  if (stagingSubdomains) throw Error("Subdomain checkout is disabled during staging tests.");
  const uid = await owner();
  const db = createAdminClient();
  const { data } = await db.from("brand_orders").select("payment_id")
    .match({ user_id: uid, order_id: id }).maybeSingle().throwOnError();
  if (!data) return { paid: false, activated: false };
  if (!data.payment_id) {
    const payments = await (await razorpayClient()).orders.fetchPayments(id);
    for (const payment of payments.items) {
      if (payment.order_id === id && payment.status === "captured") await settle(payment);
    }
  }
  const { data: paid } = await db.from("brand_orders").select("payment_id,activation")
    .match({ user_id: uid, order_id: id }).maybeSingle().throwOnError();
  if (!paid?.payment_id) return { paid: false, activated: false };
  if (!paid.activation) return { paid: true, activated: true };
  const { data: activated } = brandedSubdomainsEnabled()
    ? await db.rpc("complete_brand_order", { owner_id: uid, purchase_id: id })
    : { data: false };
  return { paid: true, activated: activated === true };
}

export async function claim(order: string, name: string, brand: { id: string; name: string } | null, renewalRequest?: string) {
  const uid = await owner();
  if (!brandedSubdomainsEnabled()) return "Domain setup pending.";
  const db = createAdminClient();
  const label = name.trim().toLowerCase();
  const { error } = brand ? await db.rpc("activate_brand_domain", {
    owner_id: uid, purchase_id: order, label, selected_brand: brand.id || null, new_name: brand.name,
  }) : await db.rpc("renew_brand_domain", {
    owner_id: uid, purchase_id: order, label, renewal_request: renewalRequest,
  });
  if (error?.code === "23505" || error?.code === "23514")
    return "Name taken, reserved or invalid. Your credit is unchanged.";
  return error ? "Could not apply credit. Check your balance and brand." : "";
}

export async function manageDomain(form: FormData) {
  const uid = await owner();
  const label = String(form.get("label") || "");
  const operation = String(form.get("operation") || "");
  const targetBrand = String(form.get("targetBrand") || "") || null;
  const homepage = String(form.get("homepage") || "") || null;
  const db = createAdminClient();
  if (label.includes(".")) {
    if (operation === "primary") {
      const { data } = await db.from("creator_domains").select("brand_id").eq("user_id", uid)
        .eq("host", label).maybeSingle().throwOnError();
      await validatedBrandDomain(uid, data?.brand_id ?? "", label);
    }
    await db.rpc("manage_creator_brand", {
      owner_id: uid, domain: label, operation, selected_brand: targetBrand, homepage,
    }).throwOnError();
  } else {
    await db.rpc("manage_brand_domain", {
      owner_id: uid, label, operation, target_brand: targetBrand, homepage,
    }).throwOnError();
  }
  revalidatePath("/dashboard/brands-domains");
}

export async function activateTestDomain(years: number, input: { label: string; brandId: string; brandName: string; renewal?: boolean }) {
  if (!stagingSubdomains) return "Test activation is only available on staging.";
  const uid = await owner();
  const label = input.label.trim().toLowerCase();
  const { error } = await createAdminClient().rpc("activate_test_subdomain", {
    owner_id: uid, label, years, selected_brand: input.brandId || null,
    new_name: input.brandName, renewal: input.renewal === true,
  });
  if (error?.code === "23505") return "That name is already reserved.";
  if (error?.code === "23514") return "Check the subdomain name and term.";
  if (error) return "Could not activate the test subdomain. Check the selected brand and your limits.";
  revalidatePath("/dashboard/brands-domains");
  return "";
}
