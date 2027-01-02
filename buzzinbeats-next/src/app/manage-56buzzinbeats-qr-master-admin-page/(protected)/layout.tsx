import { requireAdmin } from "@/lib/data/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import AdminNavLinks from "./AdminNavLinks";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  const { data: navigationSetting } = await createAdminClient()
    .from("system_settings")
    .select("value")
    .eq("key", "admin_nav_hidden")
    .maybeSingle();
  let hiddenItems: string[] = [];
  try {
    const parsed: unknown = JSON.parse(navigationSetting?.value ?? "[]");
    if (Array.isArray(parsed)) hiddenItems = parsed.filter((value): value is string => typeof value === "string");
  } catch {
    hiddenItems = [];
  }

  return <AdminNavLinks email={admin.email} hiddenItems={hiddenItems}>{children}</AdminNavLinks>;
}
