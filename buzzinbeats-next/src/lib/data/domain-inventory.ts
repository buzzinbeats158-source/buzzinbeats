import "server-only";
import { eligiblePremiumHost } from "@/lib/premium/public-destination";
import {
  brandPrices,
  price,
  purchase,
  subdomainPurchaseAllowed,
} from "@/lib/brand-url";
import { createAdminClient } from "@/lib/supabase/admin";
import { dashboardRows } from "@/lib/data/dashboard-rows";
import { brandDomainOptions, brandProfiles } from "./brand-profiles";
import { rights } from "@/lib/premium/service";

// The lightweight publishing view intentionally avoids payment and routing history.
export async function publishingInventory(userId: number) {
  const [profiles, options] = await Promise.all([
    brandProfiles(userId),
    brandDomainOptions(userId),
  ]);
  const active = new Set(profiles.map((p) => p.id));
  return {
    profiles,
    domains: options.filter((d) => d.brand_id && active.has(d.brand_id)),
  };
}

export async function domainInventory(
  user: { id: number },
  timestamp = Date.now(),
) {
  const db = createAdminClient();
  const [
    profiles,
    purchases,
    prices,
    renewalPrices,
    pages,
    assignments,
    mappings,
    canPurchase,
    { data: premiumDomains },
    premiumPaths,
    eligible,
    access,
    choices,
    { data: paidHomepages },
    pricing,
    slots,
  ] = await Promise.all([
    brandProfiles(user.id),
    purchase(user.id),
    price(),
    price(true),
    dashboardRows((from, to) =>
      db
        .from("pages")
        .select(
          "id,title,slug,follows_brand_primary,brand_id,is_published,status,workspace,created_at,public_origin,public_username",
          { count: "exact" },
        )
        .eq("user_id", user.id)
        .in("workspace", ["links", "direct"])
        .is("deleted_at", null)
        .order("id")
        .range(from, to),
    ),
    dashboardRows((from, to) =>
      db
        .from("brand_page_addresses")
        .select("page_id,domain_name,path", { count: "exact" })
        .eq("user_id", user.id)
        .order("page_id")
        .range(from, to),
    ),
    dashboardRows((from, to) =>
      db
        .from("brand_domain_paths")
        .select("domain_name,path,page_id", { count: "exact" })
        .eq("user_id", user.id)
        .order("domain_name")
        .order("path")
        .range(from, to),
    ),
    subdomainPurchaseAllowed(user.id),
    db
      .from("creator_domains")
      .select(
        "management_id,host,state,brand_id,brand_primary,homepage_id,keep_legacy_homepage,original_root,code,challenge,activated_at,premium_addons(*)",
      )
      .eq("user_id", user.id)
      .throwOnError(),
    dashboardRows((from, to) =>
      db
        .from("creator_domain_paths")
        .select("host,path,page_id", { count: "exact" })
        .eq("user_id", user.id)
        .order("host")
        .order("path")
        .range(from, to),
    ),
    brandDomainOptions(user.id),
    rights(user.id),
    dashboardRows((from, to) =>
      db
        .from("page_domain_choices")
        .select("page_id,host,branded_path,pages!inner(user_id)", {
          count: "exact",
        })
        .eq("pages.user_id", user.id)
        .order("page_id")
        .range(from, to),
    ),
    db
      .from("brand_domain_homepages")
      .select("domain_name,page_id")
      .eq("user_id", user.id)
      .throwOnError(),
    brandPrices(),
    dashboardRows((from, to) =>
      db
        .from("custom_domain_purchases")
        .select(
          "id,hostname,page_id,brand_id,expires_at,payment_status,verified_at,amount_minor,currency",
          { count: "exact" },
        )
        .eq("user_id", user.id)
        .order("id")
        .range(from, to),
    ),
  ]);
  const all = pages ?? [];
  const domains = [
    ...slots.map((slot) => ({
      id: "purchase_" + slot.id,
      key: slot.hostname,
      brand: slot.brand_id,
      primary: false,
      expiry: slot.expires_at,
      activated: slot.verified_at,
      status:
        slot.payment_status === "refunded"
          ? "Refunded"
          : slot.payment_status === "failed"
            ? "Payment failed"
            : Date.parse(slot.expires_at) <= timestamp
              ? "Expired"
              : slot.payment_status === "paid" && slot.verified_at
                ? "Active"
                : "Pending Payment",
      type: "Purchased homepage",
      homepage: slot.page_id,
      originalHome:slot.page_id,
      paid: true as const,
      paths: [],
      connected: slot.page_id ? [slot.page_id] : [],
    })),
    ...purchases.names.map((d) => ({
      id: "premium_" + d.management_id,
      key: d.name,
      brand: d.brand_id,
      primary: d.is_primary,
      expiry: d.expires_at,
      activated: purchases.orders.find((o) => o.label === d.name && !o.renewal)
        ?.activated_at,
      status: d.disconnected_at
        ? "Disconnected"
        : Date.parse(d.expires_at) > timestamp
          ? "Active"
          : "Expired",
      type: "Premium subdomain",
      originalHome:mappings.find(m=>m.domain_name===d.name&&m.path==="")?.page_id ?? d.page_id,
      homepage: paidHomepages?.find(
        (homepage) => homepage.domain_name === d.name,
      )?.page_id,
      paid: true as const,
      paths: mappings?.filter((m) => m.domain_name === d.name) || [],
      connected:
        assignments
          ?.filter((a) => a.domain_name === d.name)
          .map((a) => a.page_id) || [],
    })),
    ...(await Promise.all(
      (premiumDomains || []).map(async (d) => {
        const entitlement = access.find((r) => r.code === d.code);
        const addon = Array.isArray(d.premium_addons)
          ? d.premium_addons[0]
          : d.premium_addons;
        const usable =
          d.state === "Connected" &&
          addon &&
          (eligible.some((domain) => domain.name === d.host) ||
            (await eligiblePremiumHost(user.id, d.host, addon)));
        return {
          id: "creator_" + d.management_id,
          key: d.host,
          brand: d.brand_id,
          primary: d.brand_primary,
          expiry: entitlement?.paid_until || entitlement?.granted_until,
          activated: d.activated_at,
          status: usable
            ? "Active"
            : d.state === "Disconnected"
              ? "Disconnected"
              : entitlement &&
                  !entitlement.usable &&
                  (entitlement.paid_until || entitlement.granted_until)
                ? "Expired"
                : "Connection Verification Required",
          type: d.code === "custom" ? "Custom domain" : "Premium address",
          originalHome:d.keep_legacy_homepage?all.find(p=>p.is_published&&p.status==="active")?.id:null,
          homepage: d.homepage_id,
          rootOverridden: Boolean(d.original_root),
          paid: false as const,
          code: d.code,
          connection: d.state,
          challenge: d.challenge,
          entitled: Boolean(entitlement?.usable),
          paths: premiumPaths?.filter((m) => m.host === d.host) || [],
          connected:
            choices?.filter((c) => c.host === d.host).map((c) => c.page_id) ||
            [],
        };
      }),
    )),
  ];
  return {
    profiles,
    purchases,
    prices,
    renewalPrices,
    assignments,
    canPurchase,
    eligible,
    choices,
    pricing,
    all,
    domains,
    slots,
  };
}
