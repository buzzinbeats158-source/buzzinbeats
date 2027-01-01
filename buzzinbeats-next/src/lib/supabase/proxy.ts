import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { loginUrl, safeReturnTo } from "@/lib/auth/return-to";
import { origin } from "@/lib/premium/service";

/**
 * Refreshes the Supabase auth session cookie on every request.
 * Must run in middleware.ts — Server Components can't write cookies.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // getUser verifies the identity and also refreshes the cookie when possible.
  const { data: { user }, error } = await supabase.auth.getUser();
  const path = request.nextUrl.pathname;
  const protectedCustomerPage = path === "/dashboard" || path.startsWith("/dashboard/") ||
    path === "/profile" || path.startsWith("/profile/");

  if (protectedCustomerPage && (!user || error)) {
    const destination = loginUrl(path + request.nextUrl.search);
    const redirect = NextResponse.redirect(new URL(destination, origin));
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    redirect.headers.set("Cache-Control", "private, no-store");
    return redirect;
  }

  if (user && !error && (path === "/login" || path === "/register")) {
    const { data: profile, error: profileError } = await supabase.from("users")
      .select("phone").eq("auth_user_id", user.id).maybeSingle();
    if (!profileError) {
      const destination = safeReturnTo(request.nextUrl.searchParams.get("next")) ?? "/dashboard";
      const googleUser = user.app_metadata.providers?.includes("google");
      if (profile && (!googleUser || profile.phone?.trim())) {
        const redirect = NextResponse.redirect(new URL(destination, origin));
        for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
        redirect.headers.set("Cache-Control", "private, no-store");
        return redirect;
      }
      const phone = new URL("/auth/phone", origin);
      const next = safeReturnTo(request.nextUrl.searchParams.get("next"));
      if (next) phone.searchParams.set("next", next);
      const redirect = NextResponse.redirect(phone);
      for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
      redirect.headers.set("Cache-Control", "private, no-store");
      return redirect;
    }
  }

  const personalizedPublicPage = ["/", "/landing", "/pricing", "/about", "/support", "/privacy", "/terms", "/refund"]
    .includes(path);
  if (personalizedPublicPage || path === "/login" || path === "/register" || protectedCustomerPage) {
    response.headers.set("Cache-Control", "private, no-store");
  }

  return response;
}
