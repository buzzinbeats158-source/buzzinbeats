import "server-only";
import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUser } from "./current-user";

import { createClient } from "@/lib/supabase/server";

export const labels = {
  active: "Active", coming_soon: "Coming Soon", beta: "Beta",
  hidden: "Hidden", maintenance: "Maintenance"
};
export type ModuleMode = keyof typeof labels;
export type Workspace = "links" | "store";

export const moduleSettings = cache(async () => {
  const {data,error} = await createAdminClient().from("system_settings").select("key,value")
    .in("key", ["module_links_mode","module_store_mode","module_links_testers","module_store_testers"]);
  if (error) throw Error("Could not load module availability.");
  const values = new Map<string,string>(data.map(row => [row.key,row.value]));
  const user = await getCurrentUser();
  const client = await createClient();
  const owner = user?.is_admin && (await client.rpc("buzzin_owner_session")).data === true;
  function access(key: Workspace, fallback: ModuleMode) {
    const value = values.get("module_"+key+"_mode") ?? fallback;
    const mode = Object.hasOwn(labels,value) ? value as ModuleMode : "maintenance";
    const testers = values.get("module_"+key+"_testers")?.split(",") ?? [];
    const allowed = !user?.is_blocked && (mode === "active" || !!owner || !!user && testers.includes(String(user.id)));
    return {mode, allowed, visible: allowed || mode !== "hidden"};
  }
  return {links: access("links","active"), store: access("store","coming_soon")};
});

export async function canUseModule(module: Workspace) {
  return (await moduleSettings())[module].allowed;
}

export async function requireStoreAccess() {
  if (!(await canUseModule("store"))) throw Error("My Store is currently unavailable.");
}
