import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { origin } from "@/lib/premium/service";

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  const form = await request.formData().catch(() => null);
  const destination = form?.get("scope") === "admin"
    ? new URL("/manage-56buzzinbeats-qr-master-admin-page/login", origin)
    : new URL("/", origin);
  const response = NextResponse.redirect(destination);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
