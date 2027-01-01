import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { defaults, selectable, type Metadata } from "../templates";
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

export async function adminDefaultTemplate() {
  const library = await templateLibrary();
  return library.find(item => item.primary && item.enabled && !item.pro)?.id
    ?? library.find(item => item.enabled && !item.pro)?.id
    ?? library.find(item => item.enabled)?.id
    ?? defaults[0].id;
}

export async function startingTemplate(userId: number, pro: boolean) {
  const [library, { data, error }] = await Promise.all([
    templateLibrary(),
    createAdminClient().from("system_settings").select("value")
      .eq("key", "user_page_template_" + userId).maybeSingle(),
  ]);
  if (error) throw Error("Cannot load template preference");
  const available = library.filter(item => selectable(item, pro));
  const selected = available.find(item => item.id === data?.value)
    ?? available.find(item => item.primary) ?? available[0];
  return { library, selected };
}
