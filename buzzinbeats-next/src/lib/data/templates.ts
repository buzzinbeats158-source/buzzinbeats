import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { defaults, type Metadata } from "../templates";
export const libraryKey = "page_template_library";
export async function templateLibrary() {
  const { data, error } = await createAdminClient()
    .from("system_settings")
    .select("value")
    .eq("key", libraryKey)
    .maybeSingle();
  if (error) throw Error("Cannot load template library");
  const saved: Metadata[] = JSON.parse(data?.value || "[]");
  return defaults
    .map((item) => saved.find((x) => x.id === item.id) ?? item)
    .sort((a, b) => a.order - b.order);
}
