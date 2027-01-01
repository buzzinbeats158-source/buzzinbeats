import { linksProductsPath } from "@/lib/links-products";
import { staging, stagingSubdomains } from "@/lib/staging";
import { brandedSubdomainsEnabled } from "@/lib/data/brand-profiles";
import { resolveCustomDomain } from "@/lib/data/custom-domain";
import {creatorRoute, stagingSubdomainRoute} from "@/lib/premium/routing"
import { routeFeature, visible } from "@/lib/features";
import { customerFeatures } from "@/lib/data/features";
import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  const hostname = (request.headers.get("host") ?? "").split(":")[0].toLowerCase().replace(/\.$/, "");
  if (!staging && (hostname === "15bzz.com" || hostname.endsWith(".15bzz.com"))) {
    const path = request.nextUrl.pathname;
    if (path.startsWith("/_next/static/") || path === "/_next/image") return NextResponse.next();
    const unavailable = () => new NextResponse("Page not found", { status: 404 });
    if (!["GET", "HEAD"].includes(request.method)) return unavailable();
    // Legacy slots own only the root. Keep their current destination ahead of
    // wildcard routing where an older purchase overlaps a branded address.
    if (brandedSubdomainsEnabled() && (path !== "/" || !await resolveCustomDomain(hostname)))
      return (await creatorRoute(request)) ?? unavailable();
    if (path !== "/") return unavailable();
    const label = hostname.slice(0, -".15bzz.com".length);
    if (/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label) && !["www", "api", "admin"].includes(label)) {
      const url = request.nextUrl.clone();
      url.pathname = "/custom-domain";
      url.searchParams.set("__host", hostname);
      return NextResponse.rewrite(url);
    }
    return unavailable();
  }
  const path = request.nextUrl.pathname;

  if (staging) {
    if (stagingSubdomains && path.startsWith("/test-subdomains/")) return stagingSubdomainRoute(request);
    if (path.startsWith("/api/broadcast") || path.startsWith("/dashboard/broadcast"))
      return new NextResponse(null, {status: 404});
    if (path.startsWith("/_next/") || /[.](svg|png|jpg|jpeg|gif|webp|ico)$/.test(path))
      return NextResponse.next();
  } else {
    if (request.headers.get("host")?.split(":")[0] === "staging.buzzingbeats.com")
      return new NextResponse(null, {status: 404});
    if (path.startsWith("/_next/static/") || path.startsWith("/_next/image") || path === "/favicon.ico" || /[.](svg|png|jpg|jpeg|gif|webp)$/.test(path))
      return NextResponse.next();
  }
  const result = await creatorRoute(request);
  if (result) return result;
  if (path.startsWith("/api/creator-view/")) return new NextResponse(null, { status: 404 });
  const feature = path === "/api/pages/creation-draft" ? "create" : path === "/api/pages" && request.method === "PATCH" ? "pages" : routeFeature(path);
  if (feature ? !(await customerFeatures())[feature] :
    (path === linksProductsPath || path.startsWith(linksProductsPath + "/")) && !visible(await customerFeatures(), path)) {
    if (path.startsWith("/api/") || request.method !== "GET") {
      return NextResponse.json({ error: "Feature unavailable." }, { status: 404 });
    }
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }
  return await updateSession(request);
}

export const config = { matcher: "/:path*" };
