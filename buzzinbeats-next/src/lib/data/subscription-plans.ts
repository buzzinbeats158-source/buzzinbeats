import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export type PlanConfigEntry = { name: string; pages: number; showProfile?: boolean; showContacts?: boolean; showSocial?: boolean; monthly: number; yearly: number };

const FALLBACK_PLAN_CONFIG: Record<string, PlanConfigEntry> = {
  starter: { name: "Starter", pages: 1, monthly: 149, yearly: 1430 },
  growth: { name: "Growth", pages: 3, monthly: 299, yearly: 2870 },
  pro: { name: "Pro", pages: 10, monthly: 999, yearly: 9590 },
};

/** Mirrors Laravel Subscription::planConfig(): DB-driven plan config with a
 * hardcoded fallback when no active plans are configured yet. */
export async function getPlanConfig(existingSlug?: string): Promise<Record<string, PlanConfigEntry>> {
  const supabase = createAdminClient();
  const slugs = ["starter", "growth", "pro"];
  if (existingSlug && !slugs.includes(existingSlug)) slugs.push(existingSlug);
  const { data: plans, error } = await supabase
    .from("subscription_plans")
    .select("slug, is_active, name, monthly_price, yearly_price, subscription_plan_features(max_active_pages,profile_on_landing,contacts_enabled,social_media_links)")
    .in("slug", slugs).order("sort_order");

  if (error) throw new Error("Could not load plan limits.");
  if (!plans.length) return FALLBACK_PLAN_CONFIG;

  const config: Record<string, PlanConfigEntry> = {};
  for (const p of plans) {
    if (!p.is_active && p.slug !== existingSlug) continue;
    const features = Array.isArray(p.subscription_plan_features) ? p.subscription_plan_features[0] : p.subscription_plan_features;
    config[p.slug] = {
      name: p.name,
      showContacts: features?.contacts_enabled ?? true,
      showSocial: features?.social_media_links ?? true,
      showProfile: features?.profile_on_landing ?? true,
      pages: features?.max_active_pages ?? 1,
      monthly: Number(p.monthly_price ?? 0),
      yearly: Number(p.yearly_price ?? 0),
    };
  }
  return config;
}

export function planName(config: Record<string, PlanConfigEntry>, slug: string) {
  return config[slug]?.name ?? slug.charAt(0).toUpperCase() + slug.slice(1);
}

export function planPageLimit(config: Record<string, PlanConfigEntry>, slug: string) {
  return config[slug]?.pages ?? 0;
}

export function landingPermissions(config: Record<string, PlanConfigEntry>, slug: string | undefined, bypass: boolean | null) {
  const plan = bypass && !slug ? undefined : config[slug ?? "starter"];
  return {
    showProfile: plan?.showProfile ?? true,
    showSocial: plan?.showSocial ?? true,
    showContacts: plan?.showContacts ?? true,
  };
}
