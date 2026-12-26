import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const client = await createClient();
  if (code) {
    const { data, error } = await client.auth.exchangeCodeForSession(code);
    if (!error && data.user?.email_confirmed_at && data.user.app_metadata.providers?.includes("google")) {
      return NextResponse.redirect(new URL("/auth/phone", url));
    }
  }
  return NextResponse.redirect(new URL("/login?google=failed", url));
}
