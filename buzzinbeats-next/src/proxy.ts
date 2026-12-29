import {creatorRoute} from "@/lib/premium/routing"
import { routeFeature } from "@/lib/features";
import { customerFeatures } from "@/lib/data/features";
import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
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

export const config = {
  matcher: [
    "/api/broadcast/:path*", "/api/pages/:path*", "/dashboard/:path*", "/profile/:path*",
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
