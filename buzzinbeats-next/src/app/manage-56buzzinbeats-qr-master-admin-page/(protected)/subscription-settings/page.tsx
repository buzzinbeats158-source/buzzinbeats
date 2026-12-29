import FreePlan from "@/components/FreePlan";
import {Tabs,Credits} from "@/components/Premium";
import {PremiumAdmin} from "@/components/PremiumAdmin";
import { requireAdmin } from "@/lib/data/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import PlanMatrixForm from "./PlanMatrixForm";
import SeedDefaultPlansButton from "./SeedDefaultPlansButton";
import type { PlanMatrixRow } from "@/lib/data/subscription-settings";

import { readFeatures } from "@/lib/data/features";

export default async function AdminSubscriptionSettingsPage({searchParams}:{searchParams:Promise<{tab?:string,q?:string,state?:string}>}) {
  await requireAdmin();
  const {tab,q,state}=await searchParams;
  return <><Tabs tab={tab}/>{tab==="addons"?<PremiumAdmin q={q} state={state}/>:tab==="credits"?<Credits/>:<><a className="text-sm font-bold text-primary" href="?tab=addons">Configure included add-ons and plan limits →</a><FreePlan/><Plans/></>}</>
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
  return <PlanMatrixForm initialRows={rows} initialFlags={flags} broadcastAvailable={process.env.BROADCAST_ENABLED !== "false"} />;
}
