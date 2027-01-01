import "server-only";
import { dashboardRows } from "./dashboard-rows";
import { keepTracking } from "@/lib/recovery.mjs";
import { publicAddress } from "@/lib/public-address.mjs";
import { resolve4 } from "node:dns/promises";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "./current-user";
import { requireFeature } from "./features";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { listingUrl } from "@/lib/listing-url";
import { parseStringArray } from "@/lib/public-page/store-configs";
import { publicPagePath } from "@/lib/public-page-url";
export async function commit(
  id: number,
  revision: number,
  links: string[],
  source: string,
  metadata: Record<string, unknown> | null = null,
  placement: Record<string, unknown> | null = null,
) {
  await requireFeature("products");
  const user = await getCurrentUser();
  if (!user) throw Error("Sign in required");
  const db = await createClient();
  const { data } = await db
    .from("product_masters")
    .select("link")
    .eq("user_id", user.id)
    .eq("id", id)
    .eq("revision", revision)
    .single();
  if (!data) throw Error("Links changed. Refresh and try again.");
  const old = parseStringArray(data.link);
  if (!links.length || links.length > Math.max(20, old.length))
    throw Error("Invalid store count");
  if (source === "monitor" && links.length !== old.length)
    throw Error("Store list changed");
  if (source === "monitor" || source === "editor")
    links = links.map((value, i) => keepTracking(old[i], value));
  if (JSON.stringify(links) === JSON.stringify(old))
    throw Error("Use Recheck for unchanged links");
  for (const [index, value] of links.entries()) {
    if (value === old[index]) continue;
    const url = listingUrl(value);
    if (
      url.port ||
      !url.hostname.includes(".") ||
      /^[\d.]+$/.test(url.hostname)
    )
      throw Error("Use a public store address");
    const ips = await resolve4(url.hostname);
    if (!ips.length || ips.some((ip) => !publicAddress(ip)))
      throw Error("Address unavailable");
  }
  const pages = await dashboardRows((from, to) =>
    db
      .from("products")
      .select("id,pages(public_username,slug)", { count: "exact" })
      .eq("user_id", user.id)
      .eq("master_id", id)
      .order("id")
      .range(from, to),
  );
  const { error } = await createAdminClient().rpc("replace_links", {
    owner_id: user.id,
    mid: id,
    expected: revision,
    dest: JSON.stringify(links),
    origin: source,
    metadata,
    placement,
  });
  if (error) throw Error("Could not update links. Refresh and retry.");
  for (const placement of pages) {
    const page = Array.isArray(placement.pages)
      ? placement.pages[0]
      : placement.pages;
    if (page?.public_username && page.slug)
      revalidatePath(publicPagePath(page));
  }
  revalidatePath("/dashboard", "layout");
}
