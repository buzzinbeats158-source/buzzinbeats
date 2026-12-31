import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { freePageAllowed, hasActiveSubscription } from "@/lib/data/public-page";
import { preferredBrandUrl } from "@/lib/data/brand-profiles";
import { trackRedirectLink } from "@/lib/track-redirect-link";
import { ready, rights, type Addon } from "./service";
import { publicPageUrl, type PublicPageAddress } from "@/lib/public-page-url";

export type RoutedPage = PublicPageAddress & {
  id: number;
  user_id: number;
  public_origin: string;
  workspace: string;
  brand_id?: string | null;
};

export async function canRoutePage(page: RoutedPage) {
  const { data: user } = await createAdminClient().from("users")
    .select("is_blocked,bypass_subscription").eq("id", page.user_id).maybeSingle();
  if (!user || user.is_blocked) return false;
  return user.bypass_subscription || await hasActiveSubscription(page.user_id) ||
    (["links", "direct"].includes(page.workspace) && await freePageAllowed(page.user_id, page.id));
}

export async function eligiblePremiumHost(userId: number, host: string, addon: Addon) {
  if (!addon || !ready(addon) || (addon.code === "short" && !host.endsWith("." + addon.zone)))
    return false;
  const access = (await rights(userId)).find(entry => entry.code === addon.code);
  if (!access?.usable || !access.capacity) return false;
  const { data } = await createAdminClient().from("creator_domains").select("host")
    .eq("user_id", userId).eq("code", addon.code).eq("state", "Connected")
    .order("activated_at").order("host").limit(access.capacity);
  return data?.some(domain => domain.host === host) ?? false;
}

export async function preferredPublicUrl(page: RoutedPage) {
  if (!["links", "direct"].includes(page.workspace))
    return null;
  const branded = await preferredBrandUrl(page);
  if (branded) return branded;
  if (process.env.DOMAIN_ROUTING !== "on") return null;
  const db = createAdminClient();
  const { data: choice } = await db.from("page_domain_choices").select("host,brand_managed,branded_path")
    .eq("page_id", page.id).maybeSingle();
  const query = db.from("creator_domains").select("host,brand_id,premium_addons(*)")
    .eq("user_id", page.user_id).eq("state", "Connected");
  const { data: domain } = await (choice ? query.eq("host", choice.host) : query.eq("preferred", true)).maybeSingle();
  if (!domain || (choice?.brand_managed && domain.brand_id !== page.brand_id)) return null;
  const path = choice?.branded_path ?? page.slug;
  {
    const { data: route } = await db.from("creator_domain_paths").select("page_id")
      .eq("host", domain.host).eq("path", path).maybeSingle();
    if (route ? route.page_id !== page.id : domain.brand_id) return null;
  }
  const addon = Array.isArray(domain.premium_addons) ? domain.premium_addons[0] : domain.premium_addons;
  return await eligiblePremiumHost(page.user_id, domain.host, addon as Addon)
    ? "https://" + domain.host + "/" + encodeURIComponent(path)
    : null;
}

export async function directDestination(page: RoutedPage, userAgent: string | null, count = true) {
  const { data } = await createAdminClient().from("redirect_links").select("id")
    .eq("page_id", page.id).eq("user_id", page.user_id).eq("status", "active")
    .is("deleted_at", null).order("serial_number").order("id").limit(1).maybeSingle();
  if (!data) return null;
  const result = await trackRedirectLink(String(data.id), userAgent, count, true);
  return result.status === 307 ? result.url : null;
}

export async function qrDestination(page: RoutedPage, userAgent: string | null, count = true) {
  if (!await canRoutePage(page)) return null;
  if (page.workspace === "direct") return directDestination(page, userAgent, count);
  return await preferredPublicUrl(page) || publicPageUrl(page);
}
