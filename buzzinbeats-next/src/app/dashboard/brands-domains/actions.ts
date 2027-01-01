"use server";
import { redirect } from "next/navigation";
import { brandProfiles } from "@/lib/data/brand-profiles";
import { resizeToWebp } from "@/lib/image";
import { uploadPublicObject } from "@/lib/storage/r2";
import { publicStorageUrl } from "@/lib/storage";
import { stagingSubdomains } from "@/lib/staging";
import { revalidatePath } from "next/cache";
import {
  getBrandOwner,
  brandedSubdomainsEnabled,
  validatedBrandDomain,
} from "@/lib/data/brand-profiles";
import {
  brandPrices,
  price,
  settle,
  subdomainPurchaseAllowed,
} from "@/lib/brand-url";
import { getActiveRazorpayKeyId } from "@/lib/payment-gateway";
import { razorpayClient } from "@/lib/razorpay";
import { createAdminClient } from "@/lib/supabase/admin";

async function owner() {
  return (await getBrandOwner()).id as number;
}

const duplicate =
  "A brand with this name already exists. Please choose a different name.";
export async function updateBrand(_: string, form: FormData) {
  const uid = await owner(),
    db = createAdminClient();
  const operation = String(form.get("operation"));
  const id = String(form.get("id") || "");
  let target = "/dashboard/brands";
  try {
    if (operation === "default" || operation === "archive") {
      if (operation === "archive" && !form.has("confirm"))
        return "Confirm archival first.";
      if (operation === "archive")
        await db
          .rpc("archive_unused_brand", { owner_id: uid, identity_id: id })
          .throwOnError();
      else
        await db
          .rpc("manage_identity", { owner_id: uid, operation, source_id: id })
          .throwOnError();
      if (operation === "default") target += "/" + id;
    } else {
      const name = String(form.get("name") || "").trim();
      if (!name || name.length > 150)
        return "Enter a brand name up to 150 characters.";
      const profiles = await brandProfiles(uid);
      if (
        profiles.some(
          (p) =>
            p.id !== id &&
            p.brand.name?.trim().toLowerCase() === name.toLowerCase(),
        )
      )
        return duplicate;
      if (operation === "rename") {
        const profile = profiles.find((p) => p.id === id);
        if (!profile) return "Brand unavailable.";
        const row = await db
          .from("brand_profiles")
          .select("branding")
          .eq("user_id", uid)
          .eq("id", id)
          .single()
          .throwOnError();
        await db
          .from("brand_profiles")
          .update({
            branding: { ...row.data!.branding, name },
            updated_at: new Date().toISOString(),
          })
          .eq("user_id", uid)
          .eq("id", id)
          .eq("status", "active")
          .eq("updated_at", profile.brand.revision)
          .select("id")
          .single()
          .throwOnError();
        target += "/" + id;
      } else {
        const file = form.get("logo");
        let logo = "";
        if (file instanceof File && file.size) {
          if (file.size > 800000 || !/^image\/(png|jpeg|webp)$/.test(file.type))
            return "Choose a PNG, JPEG or WebP under 800 KB.";
          const bytes = await resizeToWebp(
            Buffer.from(await file.arrayBuffer()),
            480,
            480,
          );
          logo =
            publicStorageUrl(
              await uploadPublicObject(
                "uploads/users/" +
                  uid +
                  "/branding/" +
                  crypto.randomUUID() +
                  ".webp",
                bytes,
                "image/webp",
              ),
            ) || "";
        }
        const { data } = await db
          .from("brand_profiles")
          .insert({
            user_id: uid,
            branding: {
              name,
              logo,
              category: String(form.get("category") || "").trim(),
              enabled: true,
              social: [],
              hidden: [],
            },
          })
          .select("id")
          .single()
          .throwOnError();
        const domainId=String(form.get("domainId")||"");
        const draft=String(form.get("draft")||"");
        target=/^(premium|creator)_[a-f0-9-]{36}$/.test(domainId)
          ? "/dashboard/domains/"+domainId+"?tab=overview&brand="+data!.id+(/^[a-f0-9-]{36}$/.test(draft)?"&draft="+draft:"")+"#assignment"
          : target+"/"+data!.id;
      }
    }
  } catch (e) {
    if (typeof e === "object" && e && "code" in e && e.code === "23505")
      return duplicate;
    return "Could not save. Check your plan limits and selections, then retry.";
  }
  revalidatePath("/dashboard", "layout");
  redirect(target);
}

export async function domainAvailable(name: string) {
  const uid = await owner();
  const label = name.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(label)) return "invalid";
  if (
    label.startsWith("xn--") ||
    "api dashboard profile admin login support www webhooks checkout assets mail app cdn auth staging dev"
      .split(" ")
      .includes(label)
  )
    return "reserved";
  if (!brandedSubdomainsEnabled() && !stagingSubdomains) return "unavailable";
  const db = createAdminClient();
  const [{ data: domain }, { data: holds }, { data: slot }] = await Promise.all(
    [
      db
        .from("brand_urls")
        .select("name")
        .eq("name", label)
        .maybeSingle()
        .throwOnError(),
      db
        .from("brand_orders")
        .select("user_id")
        .eq("activation->>label", label)
        .is("refunded_at", null)
        .is("activated_at", null)
        .eq("hold_released", false)
        .gt("created_at", new Date(Date.now() - 3600000).toISOString())
        .throwOnError(),
      db
        .from("custom_domain_purchases")
        .select("id")
        .eq("hostname", label + ".15bzz.com")
        .maybeSingle()
        .throwOnError(),
    ],
  );
  return domain || slot || holds?.some((hold) => hold.user_id !== uid)
    ? "unavailable"
    : "available";
}

async function gatewayOrder(
  uid: number,
  id: string,
  create?: { paise: number; years: number },
) {
  if (!id.startsWith("brand_")) return id;
  const gateway = await razorpayClient();
  const order = create
    ? await gateway.orders.create({
        amount: create.paise,
        currency: "INR",
        receipt: id,
        notes: {
          purpose: "brand_url",
          user_id: String(uid),
          years: String(create.years),
          quantity: "1",
        },
      })
    : (await gateway.orders.all({ receipt: id })).items.find(
        (item) => item.receipt === id,
      );
  if (!order) return null;
  const db = createAdminClient();
  const { data: reserved } = await db
    .from("brand_orders")
    .select("paise")
    .match({ order_id: id, user_id: uid })
    .maybeSingle()
    .throwOnError();
  if (
    !reserved ||
    Number(order.amount) !== reserved.paise ||
    order.currency !== "INR"
  )
    throw Error("Could not match the provider order to the reserved quote.");
  await db
    .from("brand_orders")
    .update({ order_id: order.id })
    .match({ order_id: id, user_id: uid })
    .throwOnError();
  return order.id;
}

export async function checkout(
  years: number,
  quote: number,
  input: {
    label: string;
    brandId: string;
    brandName: string;
    renewal?: boolean;
    makePrimary?: boolean;
    requestId?: string;
  },
) {
  const uid = await owner();
  if (
    !stagingSubdomains &&
    (process.env.DOMAIN_ROUTING !== "on" ||
      process.env.VERIFIED_WILDCARD !== "15bzz.com")
  )
    throw Error("Domain setup pending");
  const renewal = input.renewal === true;
  if (!renewal && !(await subdomainPurchaseAllowed(uid)))
    throw Error("New subdomain orders are unavailable on this plan.");
  if (!Number.isInteger(years) || years < 1 || years > 10)
    throw Error("Invalid term");
  const pricing = await brandPrices();
  if (
    process.env.BRAND_PAID_CHECKOUT === "off" ||
    (renewal ? pricing.renewalPaused : pricing.purchasePaused)
  )
    throw Error("Paid checkout is currently unavailable.");
  const db = createAdminClient();
  const label = input.label.trim().toLowerCase();
  const brandId = input.brandId || null;
  const brandName = input.brandName.trim();
  if (!renewal && !brandId && brandName.length > 150)
    throw Error("Enter a brand name.");
  if (
    !renewal &&
    !brandId &&
    brandName &&
    (await brandProfiles(uid)).some(
      (p) => p.brand.name?.trim().toLowerCase() === brandName.toLowerCase(),
    )
  )
    throw Error(duplicate);
  if (renewal) {
    const { data } = await db
      .from("brand_urls")
      .select("name")
      .eq("user_id", uid)
      .eq("name", label)
      .maybeSingle()
      .throwOnError();
    if (!data) throw Error("Domain unavailable.");
  } else if (brandId) {
    const { data } = await db
      .from("brand_profiles")
      .select("id")
      .eq("id", brandId)
      .eq("user_id", uid)
      .eq("status", "active")
      .maybeSingle()
      .throwOnError();
    if (!data) throw Error("Brand unavailable.");
  }
  const key = await getActiveRazorpayKeyId();
  if (!key) throw Error("Paid checkout is unavailable.");
  const intent = {
    label,
    brandId,
    brandName,
    renewal,
    makePrimary: !!input.makePrimary,
    manual: false,
  };
  const pending = async () => {
    const { data } = await db
      .from("brand_orders")
      .select(
        "order_id,years,paise,activation,payment_id,activated_at,used,quantity",
      )
      .eq("user_id", uid)
      .eq("activation->>label", label)
      .is("refunded_at", null)
      .order("created_at", { ascending: false })
      .throwOnError();
    return data?.find(
      (order) =>
        Boolean(order.activation.renewal) === renewal &&
        (order.payment_id
          ? !order.activated_at && order.used < order.quantity
          : true),
    );
  };
  const saved = await pending();
  if (saved?.payment_id)
    throw Error("Payment already verified. Use the pending order to activate.");
  let id: string | null;
  if (saved) {
    if (saved.years !== years || saved.paise !== quote)
      throw Error("Resume the existing order at its original quoted price.");
    id = await gatewayOrder(uid, saved.order_id);
    if (id) {
      const result = await checkPayment(id);
      if (result.paid || result.refunded)
        throw Error("This payment has already been processed.");
    }
  } else {
    const unit = (await price(renewal))[years - 1];
    if (!unit || unit !== quote)
      throw Error("Pricing changed. Reload to review the current price.");
    if (!renewal && (await domainAvailable(label)) !== "available")
      throw Error("This subdomain is unavailable.");
    await db
      .from("brand_orders")
      .update({ hold_released: true })
      .eq("activation->>label", label)
      .is("payment_id", null)
      .eq("hold_released", false)
      .lt("created_at", new Date(Date.now() - 3600000).toISOString())
      .throwOnError();
    const receipt = "brand_" + crypto.randomUUID().replaceAll("-", "");
    const { data: reserved } = await db
      .rpc("reserve_brand_checkout", {
        owner_id: uid,
        receipt,
        term: years,
        amount: unit,
        intent,
      })
      .throwOnError();
    if (!reserved)
      throw Error("Checkout is already in progress. Check the pending order.");
    id = await gatewayOrder(uid, receipt, { paise: unit, years });
  }
  if (!id)
    throw Error(
      "Order creation is pending reconciliation. Check payment before retrying.",
    );
  return { key, amount: saved?.paise ?? quote, order_id: id };
}

export async function checkPayment(id: string) {
  const uid = await owner();
  const db = createAdminClient();
  const lookup = (order: string) =>
    db
      .from("brand_orders")
      .select("payment_id,activation,activated_at,refunded_at,used,quantity")
      .match({ user_id: uid, order_id: order })
      .maybeSingle()
      .throwOnError();
  let { data } = await lookup(id);
  if (data && !data.payment_id) {
    const gatewayId = await gatewayOrder(uid, id);
    if (gatewayId) {
      const payments = await (
        await razorpayClient()
      ).orders.fetchPayments(gatewayId);
      for (const payment of payments.items) {
        if (payment.order_id === gatewayId) await settle(payment);
      }
      ({ data } = await lookup(gatewayId));
      id = gatewayId;
    }
  }
  let activated = Boolean(data?.activated_at);
  if (
    data?.payment_id &&
    !data.refunded_at &&
    data.activation &&
    data.activation.manual !== true &&
    !activated &&
    brandedSubdomainsEnabled()
  ) {
    // Existing named orders still recover automatically when checked.
    const { data: recovered } = await db.rpc("complete_brand_order", {
      owner_id: uid,
      purchase_id: id,
    });
    activated = recovered === true;
  }
  return {
    id,
    paid: Boolean(data?.payment_id && !data.refunded_at),
    refunded: Boolean(data?.refunded_at),
    activated,
    activationPending: Boolean(
      data?.activation && !activated && data.used < data.quantity,
    ),
  };
}

export async function resumeOrder(id: string) {
  const uid = await owner();
  const { data: order } = await createAdminClient()
    .from("brand_orders")
    .select("order_id,activation,paise,hold_released")
    .match({ user_id: uid, order_id: id })
    .maybeSingle()
    .throwOnError();
  const pricing = await brandPrices();
  if (
    process.env.BRAND_PAID_CHECKOUT === "off" ||
    !order?.activation ||
    order.hold_released ||
    (order.activation.renewal ? pricing.renewalPaused : pricing.purchasePaused)
  )
    throw Error("This checkout is unavailable.");
  const result = await checkPayment(id);
  const key = await getActiveRazorpayKeyId();
  if (!key || result.paid || result.refunded || result.id.startsWith("brand_"))
    throw Error("This order is already paid or pending reconciliation.");
  return { key, amount: order.paise, order_id: result.id };
}

export async function activateOrder(id: string) {
  const uid = await owner();
  if (!brandedSubdomainsEnabled())
    return "Domain routing is currently unavailable.";
  const { data, error } = await createAdminClient().rpc(
    "complete_brand_order",
    { owner_id: uid, purchase_id: id },
  );
  if (error?.code === "23505" || error?.code === "23514")
    return "The reserved hostname is unavailable. Your verified credit is still available.";
  if (error || data !== true)
    return "Activation could not complete. Check your payment and available credits.";
  revalidatePath("/dashboard", "layout");
  return "";
}

export async function claim(
  order: string,
  name: string,
  brand: { id: string; name: string } | null,
  renewalRequest?: string,
) {
  const uid = await owner();
  if (!brandedSubdomainsEnabled()) return "Domain setup pending.";
  const db = createAdminClient();
  const label = name.trim().toLowerCase();
  const { error } = brand
    ? await db.rpc("activate_brand_domain", {
        owner_id: uid,
        purchase_id: order,
        label,
        selected_brand: brand.id || null,
        new_name: brand.name,
      })
    : await db.rpc("renew_brand_domain", {
        owner_id: uid,
        purchase_id: order,
        label,
        renewal_request: renewalRequest,
      });
  if (error?.code === "23505" || error?.code === "23514")
    return "Name taken, reserved or invalid. Your credit is unchanged.";
  return error ? "Could not apply credit. Check your balance and brand." : "";
}

export async function manageDomain(form: FormData) {
  const uid = await owner();
  const label = String(form.get("label") || "");
  const operation = String(form.get("operation") || "");
  if (operation === "disconnect" && form.get("confirmDisconnect") !== "on")
    throw Error("Confirm domain disconnection.");
  const targetBrand = String(form.get("targetBrand") || "") || null;
  const homepage = String(form.get("homepage") || "") || null;
  const db = createAdminClient();
  if (operation === "unassign" || operation === "transfer") {
    if (!form.has("reviewed"))
      throw Error("Review the affected addresses and confirm.");
    await db
      .rpc("transfer_domain", {
        owner_id: uid,
        hostname: label,
        destination: operation === "transfer" ? targetBrand : null,
        source: form.get("source") || null,
        expected_home: form.get("expectedHome") || null,
        expected_pages: String(form.get("expectedPages") || "")
          .split(",")
          .filter(Boolean)
          .map(Number),
        policy: form.get("policy") || "",
        detach: operation === "unassign",
      })
      .throwOnError();
  } else if (label.includes(".")) {
    if (operation === "primary") {
      const { data } = await db
        .from("creator_domains")
        .select("brand_id")
        .eq("user_id", uid)
        .eq("host", label)
        .maybeSingle()
        .throwOnError();
      await validatedBrandDomain(uid, data?.brand_id ?? "", label);
    }
    await db
      .rpc("manage_creator_brand", {
        owner_id: uid,
        domain: label,
        operation,
        selected_brand: targetBrand,
        homepage,
      })
      .throwOnError();
  } else {
    await db
      .rpc("manage_brand_domain", {
        owner_id: uid,
        label,
        operation,
        target_brand: targetBrand,
        homepage,
      })
      .throwOnError();
  }
  revalidatePath("/dashboard", "layout");
}

export async function activateTestDomain(
  years: number,
  input: {
    label: string;
    brandId: string;
    brandName: string;
    renewal?: boolean;
    makePrimary?: boolean;
    requestId?: string;
  },
) {
  if (!stagingSubdomains || process.env.BRAND_PAID_CHECKOUT !== "off")
    return "Test activation is only available on staging.";
  const uid = await owner();
  const label = input.label.trim().toLowerCase();
  if (!input.renewal && !(await subdomainPurchaseAllowed(uid)))
    return "Purchases are unavailable on this plan.";
  const { error } = await createAdminClient().rpc("activate_test_domain_once", {
    request_id: input.requestId,
    make_primary: !!input.makePrimary,
    owner_id: uid,
    label,
    years,
    selected_brand: input.brandId || null,
    new_name: input.brandName,
    renewal: input.renewal === true,
  });
  if (error?.code === "23505") return "That name is already reserved.";
  if (error?.code === "23514") return "Check the subdomain name and term.";
  if (error)
    return "Could not activate the test subdomain. Check the selected brand and your limits.";
  revalidatePath("/dashboard", "layout");
  return "";
}

export async function saveDomain(_previous: string, form: FormData) {
  try {
    await manageDomain(form);
    return "Changes saved.";
  } catch {
    return "Could not save this change. Check the domain, brand, and selected page.";
  }
}

export async function paymentReceipt(order: string) {
  const uid = await owner();
  const { data } = await createAdminClient()
    .from("brand_orders")
    .select(
      "order_id,payment_id,paise,years,quantity,created_at,refunded_at,activation",
    )
    .match({ user_id: uid, order_id: order })
    .not("payment_id", "is", null)
    .maybeSingle()
    .throwOnError();
  if (!data) throw Error("Receipt unavailable");
  return [
    "BuzzinBeats payment receipt",
    "Order: " + data.order_id,
    "Payment reference: " + data.payment_id,
    "Order date: " + data.created_at,
    "Amount: INR " + (data.paise / 100).toFixed(2),
    "Validity per credit: " + data.years + " year(s)",
    "Credits: " + data.quantity,
    "Payment status: " + (data.refunded_at ? "Refund recorded" : "Verified"),
  ].join("\n");
}
