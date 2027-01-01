import { publishedListing } from "@/lib/published-listing";
import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { freePageAllowed, hasActiveSubscription } from "@/lib/data/public-page";
import { detectDeviceType } from "@/lib/analytics";

/** Resolves the published listing and records the click for every public entry point. */
export async function trackRedirectLink(id: string, userAgent: string | null, count = true, pageAuthorized = false) {
  const supabase = createAdminClient();

  const { data: link } = await supabase
    .from("redirect_links")
    .select("id, user_id, page_id, destination_url, clicks")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!link) {
    return { status: 404, message: "Not found" } as const;
  }

  if (!pageAuthorized) {
    const { data: owner } = await supabase.from("users").select("is_blocked,bypass_subscription")
      .eq("id", link.user_id).maybeSingle();
    if (!owner || owner.is_blocked || (link.page_id && !owner.bypass_subscription &&
        !await hasActiveSubscription(link.user_id) && !await freePageAllowed(link.user_id, link.page_id)))
      return { status: 404, message: "Unavailable" } as const;
  }
  const listing = await publishedListing(supabase,link,1);
  if (!listing?.destination_url) return { status: 404, message: "Unavailable" } as const;
  let destination: URL;
  try {
    destination = new URL(listing.destination_url);
  } catch {
    return { status: 404, message: "Unavailable" } as const;
  }
  if (!["http:", "https:"].includes(destination.protocol) || destination.username || destination.password)
    return { status: 404, message: "Unavailable" } as const;
  if (count) await Promise.all([
    supabase.from("redirect_links").update({ clicks: (link.clicks ?? 0) + 1 }).eq("id", link.id),
    supabase.from("analytics_events").insert({
      user_id: link.user_id,
      page_id: link.page_id,
      redirect_link_id: link.id,
      event_type: "redirect_link_click",
      device_type: detectDeviceType(userAgent),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }),
  ]);

  return { status: 307, url: destination.href } as const;
}
