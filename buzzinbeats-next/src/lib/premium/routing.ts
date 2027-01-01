import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { publicPagePath } from "@/lib/public-page-url";
import { mainHosts, type Addon } from "./service";

import { canRoutePage, eligiblePremiumHost, directDestination, type RoutedPage } from "./public-destination";
import { brandedSubdomainsEnabled } from "@/lib/data/brand-profiles";

function publicHeaders(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.delete("cookie");
  headers.delete("authorization");
  headers.delete("forwarded");
  headers.delete("x-forwarded-host");
  return headers;
}

function renderPage(request: NextRequest, page: RoutedPage) {
  const url = request.nextUrl.clone();
  url.pathname = "/api/creator-view" + publicPagePath(page);
  return NextResponse.rewrite(url, {
    request: { headers: publicHeaders(request) },
    headers: { "Cache-Control": "private, no-store" },
  });
}

function trackOnHost(request: NextRequest) {
  return NextResponse.next({
    request: { headers: publicHeaders(request) },
    headers: { "Cache-Control": "private, no-store" },
  });
}

async function respondWithPage(request: NextRequest, page: RoutedPage, missing: () => NextResponse) {
  if (page.workspace !== "direct") return renderPage(request, page);
  if (!await canRoutePage(page)) return missing();
  const url = await directDestination(page, request.headers.get("user-agent"), request.method !== "HEAD");
  return url ? NextResponse.redirect(url, { status: 307, headers: { "Cache-Control": "no-store" } }) : missing();
}

const pageFields = "id,user_id,public_username,public_origin,slug,workspace";

export async function creatorRoute(request: NextRequest) {
  const authority = request.headers.get("host")?.toLowerCase() ?? "";
  const host = /^([a-z0-9.-]+)(?::[0-9]+)?$/.exec(authority)?.[1];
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
  if (tracking && (tracking[1] === "product") !== (path.split("/").length === 5)) return missing();
  if (!tracking && !/^\/([^/]+\/?)?$/.test(path)) return missing();
  const db = createAdminClient();
  const label = host.match(/^([a-z0-9-]+)[.]15bzz[.]com$/)?.[1];
  if (label) {
    if (!brandedSubdomainsEnabled()) return missing();
    if (!tracking) {
      let brandedPath: string;
      try {
        brandedPath = decodeURIComponent(path.split("/")[1] ?? "");
      } catch {
        return missing();
      }
      const { data: page, error } = await db.rpc("resolve_paid_brand_path", {
        label, branded_path: brandedPath,
      }).maybeSingle<RoutedPage>();
      if (error) return new NextResponse(null, { status: 503 });
      return page ? respondWithPage(request, page, missing) : missing();
    }
    const { data: domain } = await db.from("brand_urls").select("page_id,user_id")
      .eq("name", label).is("disconnected_at", null).gt("expires_at", new Date().toISOString()).maybeSingle();
    if (!domain) return missing();
    const { data: item } = await db.from(tracking[1] === "product" ? "products" : "redirect_links")
      .select("page_id").eq("id", tracking[2]).eq("user_id", domain.user_id).maybeSingle();
    if (!item?.page_id) return missing();
    if (item.page_id !== domain.page_id) {
      const { data: mapping } = await db.from("brand_domain_paths").select("page_id")
        .eq("domain_name", label).eq("page_id", item.page_id).limit(1).maybeSingle();
      if (!mapping) return missing();
    }
    const { data: page } = await db.from("pages").select(pageFields)
      .eq("id", item.page_id).eq("user_id", domain.user_id).eq("status", "active")
      .eq("is_published", true).is("deleted_at", null).maybeSingle();
    return page && await canRoutePage(page) ? trackOnHost(request) : missing();
  }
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
  if (!a) return missing();
  const usable = await eligiblePremiumHost(d.user_id, host, a as Addon);
  let pages = db
    .from("pages")
    .select(pageFields)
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
    if (d.brand_id || d.keep_legacy_homepage === false) {
      const { data: mapping } = await db.from("creator_domain_paths").select("page_id")
        .eq("host", host).eq("page_id", item.page_id).limit(1).maybeSingle();
      if (!mapping && item.page_id !== d.homepage_id) return missing();
    }
    const { data: published } = await pages
      .eq("id", item.page_id)
      .maybeSingle();
    return published && await canRoutePage(published) ? trackOnHost(request) : missing();
  }
  if (path !== "/") {
    let slug: string;
    try {
      slug = decodeURIComponent(path.split("/")[1]);
    } catch {
      return missing();
    }
    const { data: mapping } = await db.from("creator_domain_paths").select("page_id")
      .eq("host", host).eq("path", slug).maybeSingle();
    if ((d.brand_id || d.keep_legacy_homepage === false || mapping) && !mapping?.page_id) return missing();
    pages = mapping ? pages.eq("id", mapping.page_id) : pages.eq("slug", slug);
  } else if (d.homepage_id) {
    pages = pages.eq("id", d.homepage_id);
  } else {
    if (d.keep_legacy_homepage === false) return missing();
    pages = pages.order("id").limit(1);
  }
  const { data: page } = await pages.maybeSingle();
  if (!page) return missing();
  const saved = publicPagePath(page);
  if (!usable)
    return a.fallback ? NextResponse.redirect(page.public_origin + saved, 307) : missing();
  return respondWithPage(request, page, missing);
}

export async function stagingSubdomainRoute(request: NextRequest) {
  if (!["GET", "HEAD"].includes(request.method)) return new NextResponse(null, { status: 404 });
  const match = /^\/test-subdomains\/([a-z0-9-]+)(?:\/([^/]+))?\/?$/.exec(request.nextUrl.pathname);
  if (!match) return new NextResponse(null, { status: 404 });
  let path: string;
  try {
    path = decodeURIComponent(match[2] ?? "");
  } catch {
    return new NextResponse(null, { status: 404 });
  }
  const { data } = await createAdminClient().rpc("resolve_paid_brand_path", {
    label: match[1], branded_path: path,
  }).maybeSingle<RoutedPage>();
  const missing = () => new NextResponse(null, { status: 404 });
  return data ? respondWithPage(request, data, missing) : missing();
}
