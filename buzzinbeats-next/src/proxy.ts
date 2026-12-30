import { routeFeature } from "@/lib/features";
import { customerFeatures } from "@/lib/data/features";
import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const host = request.headers.get("host")?.split(":")[0].toLowerCase();
  const label = host?.match(/^([a-z0-9-]+)\.15bzz\.com$/)?.[1];
  if (label && path === "/") {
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
    const target = request.nextUrl.clone();
    target.pathname = publicPagePath(page);
    return NextResponse.rewrite(target);
  }
  const feature = routeFeature(path);
  if (feature && !(await customerFeatures())[feature]) {
    if (path.startsWith("/api/") || request.method !== "GET") {
      return NextResponse.json({ error: "Feature unavailable." }, { status: 404 });
    }
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }
  return await updateSession(request);
}

export const config = {
  matcher: [
    "/api/broadcast/:path*", "/api/pages/:path*", "/dashboard/:path*", "/profile/:path*",
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
