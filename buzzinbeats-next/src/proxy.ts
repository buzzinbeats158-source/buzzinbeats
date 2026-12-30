import { staging, stagingGate } from "@/lib/staging";
import {creatorRoute} from "@/lib/premium/routing"
import { routeFeature } from "@/lib/features";
import { customerFeatures } from "@/lib/data/features";
import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (staging) {
    const denied = stagingGate(request);
    if (denied) return denied;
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
  const host = request.headers.get("host")?.split(":")[0].toLowerCase();
  const label = host?.match(/^([a-z0-9-]+)\.15bzz\.com$/)?.[1];
  if (label) {
    const tracking = /^\/(redirect-link|product)\/track\/(\d+)(?:\/\d+)?$/.exec(path);
    if (process.env.DOMAIN_ROUTING !== "on" || process.env.VERIFIED_WILDCARD !== "15bzz.com" ||
        !["GET","HEAD"].includes(request.method) || (!tracking && path !== "/"))
      return new NextResponse(null, {status:404});
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const { publicPagePath } = await import("@/lib/public-page-url");
    const db = createAdminClient();
    const { data: brand, error } = await db.from("brand_urls").select("user_id,page_id")
      .eq("name", label).gt("expires_at",new Date().toISOString()).maybeSingle();
    if (error) return new NextResponse(null, { status: 503 });
    if (!brand) return new NextResponse(null, { status: 404 });
    const { data: page } = await db.from("pages").select("public_username,slug")
      .eq("id", brand.page_id).eq("user_id", brand.user_id).is("deleted_at",null)
      .eq("status","active").eq("is_published",true).maybeSingle();
    if (!page) return new NextResponse(null, { status: 404 });
    if (tracking) {
      const {data:item}=await db.from(tracking[1]==="product"?"products":"redirect_links")
        .select("id").eq("id",tracking[2]).eq("page_id",brand.page_id).eq("user_id",brand.user_id).maybeSingle();
      if (!item) return new NextResponse(null,{status:404});
      const {origin}=await import("@/lib/premium/service");
      return NextResponse.redirect(origin+path,307);
    }
    const target = request.nextUrl.clone();
    target.pathname = "/api/creator-view" + publicPagePath(page);
    const headers = new Headers(request.headers);
    headers.delete("cookie");
    headers.delete("authorization");
    return NextResponse.rewrite(target,{request:{headers},headers:{"Cache-Control":"private, no-store"}});
  }
  if (process.env.DOMAIN_ROUTING==="on") { const result=await creatorRoute(request); if(result)return result; }
  const feature = routeFeature(path);
  if (feature && !(await customerFeatures())[feature]) {
    if (path.startsWith("/api/") || request.method !== "GET") {
      return NextResponse.json({ error: "Feature unavailable." }, { status: 404 });
    }
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }
  return await updateSession(request);
}

export const config = { matcher: "/:path*" };
