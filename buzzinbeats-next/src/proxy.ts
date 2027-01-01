import { linksProductsPath } from "@/lib/links-products";
import { staging, stagingGate, stagingSubdomains } from "@/lib/staging";
import {creatorRoute, stagingSubdomainRoute} from "@/lib/premium/routing"
import { routeFeature, visible } from "@/lib/features";
import { customerFeatures } from "@/lib/data/features";
import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (staging) {
    const denied = stagingGate(request);
    if (denied) return denied;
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
  const feature = path === "/api/pages" && request.method === "PATCH" ? "pages" : routeFeature(path);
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
