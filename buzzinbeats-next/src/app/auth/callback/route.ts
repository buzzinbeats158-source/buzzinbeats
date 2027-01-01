import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeReturnTo } from "@/lib/auth/return-to";
import { origin } from "@/lib/premium/service";

export async function GET(request: Request) {
  const redirect = (url: URL) => {
    const response = NextResponse.redirect(url);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  };
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const destination = safeReturnTo(url.searchParams.get("next")) ?? "/dashboard";
  const client = await createClient();
  if (code) {
    const { data, error } = await client.auth.exchangeCodeForSession(code);
    if (!error && data.user?.email_confirmed_at && data.user.app_metadata.providers?.includes("google")) {
      const { data: profile, error: profileError } = await client.from("users").select("phone")
        .eq("auth_user_id", data.user.id).maybeSingle();
      if (!profileError && profile?.phone?.trim()) {
        return redirect(new URL(destination, origin));
      }
      const phone = new URL("/auth/phone", origin);
      phone.searchParams.set("next", destination);
      return redirect(phone);
    }
  }
  const failed = new URL("/login?google=failed", origin);
  if (destination !== "/dashboard") failed.searchParams.set("next", destination);
  return redirect(failed);
}
