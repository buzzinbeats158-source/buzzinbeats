import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { publicPagePath } from "@/lib/public-page-url";
import { mainHosts, origin, ready, rights, type Addon } from "./service";

export async function creatorRoute(request: NextRequest) {
  const host = request.headers.get("host")?.split(":")[0].toLowerCase();
  if (host && mainHosts.includes(host)) return null;
  const missing = () => new NextResponse(null, { status: 404 });
  if (
    !host ||
    !["GET", "HEAD"].includes(request.method) ||
    process.env.DOMAIN_ROUTING !== "on"
  )
    return missing();
  const path = request.nextUrl.pathname;
  const tracking = /^\/(redirect-link|product)\/track\/(\d+)(?:\/\d+)?$/.exec(
    path,
  );
  if (!tracking && !/^\/([^/]+\/?)?$/.test(path)) return missing();
  const db = createAdminClient();
  const { data: d } = await db
    .from("creator_domains")
    .select("*")
    .eq("host", host)
    .eq("state", "Connected")
    .single();
  if (!d) return missing();
  const { data: a } = await db
    .from("premium_addons")
    .select("*")
    .eq("code", d.code)
    .single();
  if (
    !a ||
    !ready(a as Addon) ||
    (d.code === "short" && !host.endsWith("." + a.zone))
  )
    return missing();
  const access = (await rights(d.user_id)).find((x) => x.code === d.code);
  const { data: hosts } = await db
    .from("creator_domains")
    .select("host")
    .eq("user_id", d.user_id)
    .eq("code", d.code)
    .eq("state", "Connected")
    .order("activated_at")
    .order("host")
    .limit(access?.capacity || 1);
  const usable =
    access?.usable &&
    access.capacity > 0 &&
    hosts?.some((x) => x.host === host);
  let pages = db
    .from("pages")
    .select("public_username,public_origin,slug")
    .eq("user_id", d.user_id)
    .in("workspace", ["links", "direct"])
    .eq("status", "active")
    .eq("is_published", true)
    .is("deleted_at", null);
  if (tracking) {
    if (!usable) return missing();
    const { data: item } = await db
      .from(tracking[1] === "product" ? "products" : "redirect_links")
      .select("page_id")
      .eq("id", tracking[2])
      .eq("user_id", d.user_id)
      .maybeSingle();
    if (!item?.page_id) return missing();
    const { data: published } = await pages
      .eq("id", item.page_id)
      .maybeSingle();
    return published ? NextResponse.redirect(origin + path, 307) : missing();
  }
  if (path !== "/") {
    try {
      pages = pages.eq("slug", decodeURIComponent(path.split("/")[1]));
    } catch {
      return missing();
    }
  } else pages = pages.order("id").limit(1);
  const { data: page } = await pages.maybeSingle();
  if (!page) return missing();
  const saved = publicPagePath(page);
  if (!usable)
    return a.fallback ? NextResponse.redirect(page.public_origin + saved, 307) : missing();
  const url = request.nextUrl.clone();
  url.pathname = "/api/creator-view" + saved;
  const headers = new Headers(request.headers);
  headers.delete("cookie");
  headers.delete("authorization");
  return NextResponse.rewrite(url, {
    request: { headers },
    headers: { "Cache-Control": "private, no-store" },
  });
}
