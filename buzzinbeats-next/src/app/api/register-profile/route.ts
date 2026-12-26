import { NextResponse } from "next/server";
import { createProfile } from "@/lib/create-profile";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const email = body?.email;
  const token = body?.otp;
  if (typeof email !== "string" || typeof token !== "string" || !/^[0-9]{6,10}$/.test(token)) {
    return NextResponse.json({ message: "Enter the code from your email." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({ email, token, type: "signup" });
  // A retry after a database failure may already have consumed the one-time code.
  const user = error ? (await supabase.auth.getUser()).data.user : data.user;
  if (!user?.email_confirmed_at || !user.email || user.email.toLowerCase() !== email.toLowerCase()) {
    return NextResponse.json({ message: "Invalid or expired code. Request another code." }, { status: 401 });
  }

  const { name, phone, phone_code } = user.user_metadata;
  return createProfile(user, name, phone, phone_code);
}
