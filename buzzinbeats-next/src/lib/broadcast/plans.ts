import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

// Storage alone is DB-driven here; existing billing/page-limit behavior is unchanged.
export async function getBroadcastPlanStorage(): Promise<Record<string,number>> {
  const { data, error } = await createAdminClient().from("subscription_plans")
    .select("slug,subscription_plan_features(broadcast_storage_mb)").eq("is_active",true);
  if (error) return {};
  const result:Record<string,number> = {};
  for(const plan of data || []) {
    const feature=Array.isArray(plan.subscription_plan_features) ? plan.subscription_plan_features[0] : plan.subscription_plan_features;
    result[plan.slug]=Number(feature?.broadcast_storage_mb || 0);
  }
  return result;
}
export function storageLabel(mb:number) {return mb>=1000 ? `${+(mb/1000).toFixed(2)} GB` : `${mb} MB`;}
