import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/** Only a confirmed, paid, unexpired assignment may resolve on a custom host. */
export async function resolveCustomDomain(hostname: string) {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.15bzz\.com$/.test(host)) return null;
  const { data, error } = await createAdminClient()
    .from("custom_domain_purchases")
    .select("id,user_id,page_id,hostname,expires_at,payment_status,verified_at,pages!inner(public_username,slug,is_published,status,deleted_at,user_id)")
    .eq("hostname", host)
    .eq("payment_status","paid").not("verified_at","is",null)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (error || !data) return null;
  const page = Array.isArray(data.pages) ? data.pages[0] : data.pages;
  if (!page || page.user_id !== data.user_id || !page.is_published || page.status !== "active" || page.deleted_at) return null;
  return { username: page.public_username as string, slug: page.slug as string };
}
