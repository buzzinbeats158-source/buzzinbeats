import FreePlan from "@/components/FreePlan";
import {Tabs,Credits} from "@/components/Premium";
import {PremiumAdmin} from "@/components/PremiumAdmin";
import DomainPrice from "@/components/DomainPrice";
import { requireAdmin } from "@/lib/data/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import PlanMatrixForm from "./PlanMatrixForm";
import SeedDefaultPlansButton from "./SeedDefaultPlansButton";
import type { PlanMatrixRow } from "@/lib/data/subscription-settings";

import { readFeatures } from "@/lib/data/features";

export default async function AdminSubscriptionSettingsPage({searchParams}:{searchParams:Promise<{tab?:string,q?:string,state?:string}>}) {
  await requireAdmin();
  const {tab,q,state}=await searchParams;
  return <><Tabs tab={tab}/>{tab==="addons"?<><DomainPrice/><BrandPrice/><BrandLimits/><PremiumAdmin q={q} state={state}/></>:tab==="credits"?<Credits/>:<><a className="text-sm font-bold text-primary" href="?tab=addons">Configure included add-ons and plan limits →</a><FreePlan/><Plans/></>}</>
}

async function Plans() {
  await requireAdmin();
  const supabase = createAdminClient();
  const { data: plans, error } = await supabase
    .from("subscription_plans")
    .select("*, subscription_plan_features(*)")
    .in("slug", ["starter", "growth", "pro"])
    .order("sort_order");

  if (error) throw new Error("Could not load subscription plans.");
  plans.sort((a,b) => ["starter","growth","pro"].indexOf(a.slug) - ["starter","growth","pro"].indexOf(b.slug));

  if (plans.length !== 3 || plans.some(plan => !plan.subscription_plan_features || plan.subscription_plan_features.length === 0)) {
    return (
      <div>
        <h1 className="mb-6 text-2xl font-bold text-slate-900">Subscription Plans</h1>
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <p className="mb-4 text-slate-500">
            Initialize missing Starter, Growth and Pro settings. Existing values are preserved.
          </p>
          <SeedDefaultPlansButton />
        </div>
      </div>
    );
  }

  const rows: PlanMatrixRow[] = plans
    .filter((p) => p.subscription_plan_features)
    .map((p) => {
      const f = Array.isArray(p.subscription_plan_features) ? p.subscription_plan_features[0] : p.subscription_plan_features;
      return {
        id: p.id,
        slug: p.slug,
        name: p.name,
        monthly_price: Number(p.monthly_price),
        yearly_price: p.yearly_price !== null ? Number(p.yearly_price) : null,
        yearly_discount_percent: p.yearly_discount_percent,
        is_active: p.is_active,
        is_popular: p.is_popular,
        badge_label: p.badge_label,
        sort_order: p.sort_order,
        feature_id: f.id,
        workspace_limits:f.workspace_limits??{},
        broadcast_storage_mb: f.broadcast_storage_mb ?? 0,
        max_active_pages: f.max_active_pages,
        extra_pages_enabled: f.extra_pages_enabled,
        extra_page_price: f.extra_page_price !== null ? Number(f.extra_page_price) : null,
        products_per_page: f.products_per_page,
        extra_products_enabled: f.extra_products_enabled,
        extra_product_price: f.extra_product_price !== null ? Number(f.extra_product_price) : null,
        template_1_enabled: f.template_1_enabled,
        template_2_enabled: f.template_2_enabled,
        template_3_enabled: f.template_3_enabled,
        template_4_enabled: f.template_4_enabled,
        template_5_enabled: f.template_5_enabled,
        template_6_enabled: f.template_6_enabled,
        auto_product_fetch: f.auto_product_fetch,
        branding_removal: f.branding_removal,
        bulk_asin_upload: f.bulk_asin_upload,
        social_media_tags: f.social_media_tags,
        social_media_links: f.social_media_links,
        extra_custom_link: f.extra_custom_link,
        contacts_enabled: f.contacts_enabled ?? true,
        profile_on_landing: f.profile_on_landing,
        product_reorder_highlight: f.product_reorder_highlight,
        link_rules:f.link_rules??{},
        link_monitoring_level: f.link_monitoring_level,
        support_level: f.support_level,
      };
    });

  const flags = await Promise.all(["all", ...rows.map(row => String(row.id))].map(scope => readFeatures(scope)));
  return <><PlanMatrixForm initialRows={rows} initialFlags={flags} broadcastAvailable={process.env.BROADCAST_ENABLED !== "false"} /></>;
}

import { brandPrices } from "@/lib/brand-url";
import { revalidatePath } from "next/cache";

async function BrandPrice() {
  const amount = await brandPrices().catch(() => undefined);
  if (amount === undefined)
    return <p>Brand URL pricing unavailable. Check the database migration.</p>;
  async function save(form: FormData) {
    "use server";
    await requireAdmin();
    function fee(key: string) {
      const value = String(form.get(key) ?? "").trim();
      if (!value) return null;
      if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 100000)
        throw Error("Invalid fee");
      return Number(value) * 100;
    }
    const { error } = await createAdminClient()
      .from("brand_url_price")
      .update({
        fees: Array.from({ length: 10 }, (_, i) => fee(String(i + 1))),
        purchase_paused: form.has("purchasePaused"),
        renewal_paused: form.has("renewalPaused"),
        renewal_fees: Array.from({ length: 10 }, (_, i) => fee("renew-" + (i + 1))),
      })
      .eq("singleton", true);
    if (error) throw error;
    revalidatePath(
      "/manage-56buzzinbeats-qr-master-admin-page/subscription-settings",
    );
  }
  return (
    <form
      action={save}
      className="mb-6 space-y-3 rounded-xl border bg-white p-5"
    >
      <h2 className="font-semibold">15bzz.com · Price per subdomain</h2>
      <div className="flex flex-wrap gap-4 text-sm">
        <label><input type="checkbox" name="purchasePaused" defaultChecked={amount.purchasePaused} /> Pause new purchases</label>
        <label><input type="checkbox" name="renewalPaused" defaultChecked={amount.renewalPaused} /> Pause new renewals</label>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead><tr>
            {["Validity", "Purchase price (₹)", "Renewal price (₹)", "Effective discount", "Term availability"].map((heading) =>
              <th className="p-2" key={heading} scope="col">{heading}</th>)}
          </tr></thead>
          <tbody>
            {Array.from({ length: 10 }, (_, index) => {
              const purchase = amount.purchase[index];
              const renewal = amount.renewal[index] ?? purchase;
              const purchaseBaseline = (amount.purchase[0] ?? 0) * (index + 1);
              const renewalBaseline = (amount.renewal[0] ?? amount.purchase[0] ?? 0) * (index + 1);
              const discount = (price: number | null, baseline: number) =>
                price && baseline > price ? Math.round(100 * (baseline - price) / baseline) + "%" : "—";
              return <tr className="border-t" key={index}>
                <th className="whitespace-nowrap p-2" scope="row">{index + 1} {index ? "years" : "year"}</th>
                <td className="p-2"><input aria-label={`Purchase price for term ${index + 1}`} className="w-24 rounded border p-2" name={String(index + 1)}
                  type="number" min="1" max="100000" defaultValue={purchase ? purchase / 100 : ""} /></td>
                <td className="p-2"><input aria-label={`Renewal price for term ${index + 1}`} className="w-24 rounded border p-2" name={"renew-" + (index + 1)}
                  type="number" min="1" max="100000" placeholder={purchase ? String(purchase / 100) : undefined}
                  defaultValue={amount.renewal[index] ? amount.renewal[index]! / 100 : ""} /></td>
                <td className="p-2">Purchase {discount(purchase, purchaseBaseline)} · Renewal {discount(renewal, renewalBaseline)}</td>
                <td className="p-2">Purchase {purchase ? "configured" : "unavailable"} · Renewal {renewal ? "configured" : "unavailable"}</td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>
      <button className="rounded bg-indigo-700 px-4 py-2 text-white">
        Save prices
      </button>
      <p>
        Leave a purchase term blank to pause new orders for that term. Blank renewal prices use the matching purchase price. Existing orders retain their original price.
      </p>
    </form>
  );
}


function ownerName(relation: { name: string } | { name: string }[] | null, id: number) {
  return (Array.isArray(relation) ? relation[0]?.name : relation?.name) || id;
}

async function BrandLimits() {
  const db = createAdminClient();
  const [{ data: plans }, { data: limits }, { data: brands }, { data: domains }] = await Promise.all([
    db.from("subscription_plans").select("slug,name").order("sort_order").throwOnError(),
    db.from("brand_plan_limits").select("*").throwOnError(),
    db.from("brand_profiles").select("id,user_id,branding,status, users(name), pages(count), creator_domains(host,state)").is("pages.deleted_at", null).order("created_at", { ascending: false }).limit(100).throwOnError(),
    db.from("brand_urls").select("name,brand_id,expires_at,disconnected_at").not("brand_id", "is", null).throwOnError(),
  ]);
  const planRows = [{ slug: "free", name: "Free" }, ...(plans ?? []).filter(plan => plan.slug !== "free")];
  async function save(form: FormData) {
    "use server";
    await requireAdmin();
    const fields = ["max_brands", "extra_brands", "max_paid_domains", "max_pages_per_domain"];
    const rows = planRows.map(({ slug }) => {
      const values = fields.map(field => {
        const value = String(form.get(slug + "." + field) || "");
        if (!value) return [field, null];
        if (!/^\d+$/.test(value) || Number(value) > 2147483647) throw Error("Invalid brand limit.");
        return [field, Number(value)];
      });
      return { plan: slug, ...Object.fromEntries(values), allow_subdomain_purchase: form.has(slug + ".allow_subdomain_purchase") };
    });
    await createAdminClient().from("brand_plan_limits").upsert(rows).throwOnError();
    revalidatePath("/manage-56buzzinbeats-qr-master-admin-page/subscription-settings");
  }
  const fields = {
    max_brands: "Brands",
    extra_brands: "Additional brand allowance",
    max_paid_domains: "Paid domains",
    max_pages_per_domain: "Pages per domain",
  };
  return <section className="mb-6 space-y-4 rounded-xl border bg-white p-5">
    <h2 className="font-semibold">Brands &amp; Domains</h2>
    <form action={save} className="space-y-3">
      <p className="text-sm">Leave limits blank to keep current capacity unrestricted.</p>
      {planRows.map(plan => {
        const limit = limits?.find(row => row.plan === plan.slug);
        return <fieldset className="flex flex-wrap gap-3 border-t pt-3" key={plan.slug}>
          <legend className="font-semibold">{plan.name}</legend>
          {Object.entries(fields).map(([field, label]) => <label key={field} className="text-sm">
            {label}<input type="number" min="0" max="2147483647" name={plan.slug + "." + field}
              className="block w-28 rounded border p-1" defaultValue={limit?.[field] ?? ""} />
          </label>)}
          <label className="self-end text-sm"><input type="checkbox" name={plan.slug + ".allow_subdomain_purchase"}
            defaultChecked={limit?.allow_subdomain_purchase ?? true} /> New subdomain purchases</label>
        </fieldset>;
      })}
      <button className="rounded bg-indigo-700 px-4 py-2 text-white">Save brand limits</button>
    </form>
    <details>
      <summary className="cursor-pointer font-semibold">Recent brands</summary>
      <ul className="space-y-2 py-2 text-sm">
        {brands?.map(brand => <li key={brand.id}>
          {brand.branding.name} · {ownerName(brand.users, brand.user_id)} · {brand.status} · {brand.pages?.[0]?.count ?? 0} connected pages
          <ul>{domains?.filter(domain => domain.brand_id === brand.id).map(domain =>
            <li key={domain.name}>{domain.name}.15bzz.com · {domain.disconnected_at ? "Disconnected" : domain.expires_at.slice(0, 10)}</li>)}
            {brand.creator_domains?.map(domain => <li key={domain.host}>{domain.host} · {domain.state}</li>)}
          </ul>
        </li>)}
      </ul>
    </details>
  </section>;
}
