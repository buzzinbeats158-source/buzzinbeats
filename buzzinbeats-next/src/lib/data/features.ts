import { canUseModule } from "@/lib/data/modules";
import "server-only";
import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { keys, type Flags, type Feature } from "@/lib/features";

import { getCurrentUser } from "./current-user";

export function accessKey(scope: string, key: string) {
  return scope === "all" ? "feature_" + key : "access_" + scope + "_" + key;
}

export const readFeatures = cache(async (scope = "all") => {
  const { data, error } = await createAdminClient().from("system_settings")
    .select("key,value").in("key", keys.map(key => accessKey(scope, key)));
  if (error) throw new Error("Could not load feature settings.");
  const values = new Map(data.map(row => [row.key, row.value]));
  return Object.fromEntries(keys.map(key => [
    key, values.get(accessKey(scope, key)) === "on" ||
      (!values.has(accessKey(scope, key)) && (scope !== "all" || key !== "broadcast")),
  ])) as Flags;
});

export const customerFeatures = cache(async () => {
  const [global, user] = await Promise.all([readFeatures(), getCurrentUser()]);
  if (!user) return resolveFeatures({ ...global });
  const db = createAdminClient();
  const data = await activeSubscription(user.id);
  let scope = user.bypass_subscription ? "bypass" : "unassigned";
  if (data?.plan) {
    const plan = await db.from("subscription_plans").select("id").eq("slug", data.plan).maybeSingle();
    if (plan.error) throw new Error("Could not resolve plan.");
    scope = String(plan.data?.id ?? "unassigned");
  }
  if (scope === "unassigned" || scope === "bypass") return resolveFeatures({ ...global });
  const flags = { ...await readFeatures(scope) };
  for (const key of keys) flags[key] = global[key] && flags[key];
  return resolveFeatures(flags);
});

export async function resolveFeatures(flags: Flags) {
  if (process.env.BROADCAST_ENABLED === "false") flags.broadcast = false;
  if (!flags.pages) flags.create = flags.products = flags.digital = flags.redirects = false;
  if (!flags.products || !flags.settings) flags.amazon = false;
  if (!await canUseModule("store")) flags.digital = false;
  if (!await canUseModule("links")) {
    flags.products = flags.redirects = flags.amazon = false;
    if (!flags.digital) flags.create = flags.pages = false;
  }
  return flags;
}

export async function requireFeature(key: Feature) {
  if (!(await customerFeatures())[key]) throw new Error("This feature is unavailable.");
}


export const activeSubscription = cache(async (userId: number) => {
  const today = new Date().toISOString().slice(0, 10);
  const db = createAdminClient();
  const { data, error } = await db.from("subscriptions").select("plan")
    .eq("user_id", userId).eq("status", "active")
    .or(`started_at.is.null,started_at.lte.${today}`)
    .or(`expires_at.is.null,expires_at.gte.${today}`)
    .order("id", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error("Could not resolve subscription.");
  return data;
});
