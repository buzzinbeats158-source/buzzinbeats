import type { User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function createProfile(user: User, name: string, phone: string, phone_code: string) {
  if (!user.email || !user.email_confirmed_at) {
    return NextResponse.json({ message: "Verify your email first." }, { status: 401 });
  }
  if (typeof name !== "string" || !name.trim() || name.length > 255 ||
      typeof phone !== "string" || !/^[0-9]{7,12}$/.test(phone) ||
      !["+91", "+1", "+44", "+971", "+61", "+65"].includes(phone_code)) {
    return NextResponse.json({ message: "Check your name and phone number and register again." }, { status: 400 });
  }

  const admin = createAdminClient();
  const now = new Date().toISOString();
  const { error: insertError } = await admin.from("users").insert({
    name: name.trim(),
    email: user.email,
    phone,
    phone_code,
    email_verified_at: user.email_confirmed_at,
    password: "supabase-auth-managed",
    role: "user",
    auth_user_id: user.id,
    bypass_subscription: false,
    created_at: now,
    updated_at: now,
  });

  if (insertError) {
    const { data: existing } = await admin.from("users").select("id").eq("auth_user_id", user.id).maybeSingle();
    if (!existing) {
      console.error("Registration profile insert failed", insertError.code);
      return NextResponse.json({ message: "Could not save your profile. Please retry or contact support." }, { status: 503 });
    }
    const {error}=await admin.rpc("ensure_default_brand",{owner_id:existing.id});
    if(error)return NextResponse.json({message:"Could not finish account setup. Retry registration."},{status:503});
  }
  return NextResponse.json({ status: "ok" });
}
