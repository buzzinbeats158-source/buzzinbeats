import "server-only";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import type { RoutedPage } from "@/lib/premium/public-destination";
import { detectDeviceType } from "@/lib/analytics";

/**
 * Resolves and loads a public bio-link page, mirroring
 * Laravel PageController::publicShow(). Uses the service-role client
 * because the visibility rule (published + active + subscription bypass)
 * is enforced here in application code, not via RLS — same authorization
 * model as the original controller. Never expose this module to the client.
 * Resolves the immutable page address before loading the owner, so profile
 * renames cannot break shared links or make them resolve to another owner.
 */
export async function loadPublicPage(username: string, slug: string, beforeView?: (page: RoutedPage) => Promise<void>) {
  const supabase = createAdminClient();

  const { data: page } = await supabase
    .from("pages")
    .select("*")
    .eq("public_username", username)
    .eq("slug", slug)
    .is("deleted_at", null)
    .maybeSingle();

  if (!page) return { kind: "not_found" as const };

  if (!page.is_published) return { kind: "draft" as const };
  const owner = await loadPageOwner(page.user_id);
  if (!owner || owner.is_blocked) return { kind: "not_found" as const };

  if (page.status !== "active") return { kind: "inactive" as const };

  const hasAccess = owner.bypass_subscription === true || (await hasActiveSubscription(owner.id));
  const free = !hasAccess && ["links","direct"].includes(page.workspace) && await freePageAllowed(owner.id,page.id);
  if (!hasAccess && !free) return { kind: "subscription_required" as const, owner };

  if (beforeView) await beforeView(page);

  // Fire-and-forget view tracking, matching the Laravel controller's
  // synchronous increment + analytics_events insert on every page load.
  const requestHeaders = await headers();
  await Promise.all([
    supabase
      .from("pages")
      .update({ views: (page.views ?? 0) + 1 })
      .eq("id", page.id),
    supabase.from("analytics_events").insert({
      user_id: owner.id,
      page_id: page.id,
      event_type: "page_view",
      device_type: detectDeviceType(requestHeaders.get("user-agent")),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }),
  ]);

  const [
    { data: products },
    { data: redirectLinks },
    { data: digitalProducts },
    { data: sections },
    { socialLinks, landingSections },
  ] = await Promise.all([
    supabase.from("products").select("*").eq("page_id", page.id).order("serial_number"),
    supabase
      .from("redirect_links")
      .select("*")
      .eq("page_id", page.id)
      .eq("status", "active")
      .is("deleted_at", null)
      .order("serial_number"),
    supabase
      .from("digital_products")
      .select("id,title,price,description,cover_image_path,currency_symbol,delivery_note,created_at")
      .eq("page_id", page.id)
      .eq("status", "active")
      .is("deleted_at", null)
      .order("serial_number"),
    supabase
      .from("content_page_sections")
      .select("*")
      .eq("content_page_id", page.id)
      .eq("is_enabled", true)
      .order("section_order"),
    loadBranding(owner),
  ]);

  return {
    kind: "ok" as const,
    owner,
    page,
    products: (page.content_layout?.legacyRecords?.[0] ?? products ?? []) as NonNullable<typeof products>,
    redirectLinks: (page.content_layout?.legacyRecords?.[1] ?? redirectLinks ?? []) as NonNullable<typeof redirectLinks>,
    digitalProducts: (page.content_layout?.legacyRecords?.[2] ?? digitalProducts ?? []) as NonNullable<typeof digitalProducts>,
    sections: sections ?? [],
    socialLinks: socialLinks ?? [],
    landingSections: landingSections ?? [],
  };
}

export async function hasActiveSubscription(userId: number) {
  const supabase = createAdminClient();
  const { count } = await supabase
    .from("subscriptions")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("status", "active");
  return (count ?? 0) > 0;
}

export async function loadPageOwner(userId: number) {
  const supabase = createAdminClient();
  const { data: owner } = await supabase
    .from("users")
    .select(
      "id, name, is_blocked, banner_path, brand_settings, bypass_subscription, public_branding_enabled, logo_path, logo_enabled, header_branding_enabled, profile_photo_path, business_title, category, bio, services_text, contact_email, contact_phone, contact_phone_code, contact_whatsapp, landing_layout",
    )
    .eq("id", userId)
    .maybeSingle();

  return owner;
}

export async function loadBranding(owner: NonNullable<Awaited<ReturnType<typeof loadPageOwner>>>) {
  const supabase = createAdminClient();
  const [{ data: socialLinks }, { data: landingSections }] = await Promise.all([
    // Personal-branding content: only meaningful when the creator has
    // branding enabled, mirrors the old Laravel page's $enabledSocials.
    owner.public_branding_enabled
      ? supabase.from("user_social_media").select("*").eq("user_id", owner.id).eq("is_enabled", true).order("sort_order")
      : Promise.resolve({ data: [] }),
    owner.public_branding_enabled
      ? supabase.from("user_landing_sections").select("*").eq("user_id", owner.id).eq("is_enabled", true)
      : Promise.resolve({ data: [] }),
  ]);
  return {socialLinks: socialLinks ?? [], landingSections: landingSections ?? []};
}

// Keep the existing subscription gate for Store and legacy workspaces.
export async function freeLimit() {
  const {data}=await createAdminClient().from("system_settings").select("value").eq("key","free_page_limit").maybeSingle();
  return Number(data?.value)||0;
}
export async function freePageAllowed(uid:number,id:number){
  const limit=await freeLimit();
  if(!limit)return false;
  const {data}=await createAdminClient().from("pages").select("id").eq("user_id",uid)
    .in("workspace",["links","direct"]).eq("status","active").is("deleted_at",null).order("id").limit(limit);
  return data?.some(p=>p.id===id)??false;
}
