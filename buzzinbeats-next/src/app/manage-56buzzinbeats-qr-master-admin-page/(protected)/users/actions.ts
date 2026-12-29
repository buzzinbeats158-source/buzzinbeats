"use server";

import { requireAdmin } from "@/lib/data/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { removeUsers } from "@/lib/data/user-management";
import { revalidatePath } from "next/cache";

const base = "/manage-56buzzinbeats-qr-master-admin-page/users";

export async function deleteSelected(ids: string[], confirmation: string) {
  await requireAdmin();
  if (confirmation !== "DELETE") return "Type DELETE to confirm.";
  try {
    await removeUsers(ids);
  } catch {
    return "Could not delete the selection. Refresh and check for protected accounts or linked records.";
  }
  revalidatePath(base);
  return null;
}

export async function inviteUser(form: FormData) {
  await requireAdmin();
  const name = String(form.get("name") ?? "").trim();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const phone = String(form.get("phone") ?? "").trim();
  const phone_code = String(form.get("phone_code") ?? "");
  if (!name || name.length > 255 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ||
      !/^[0-9]{7,12}$/.test(phone) || !["+91","+1","+44","+971","+61","+65"].includes(phone_code)) {
    return "Check the name, email and phone number.";
  }
  const client = createAdminClient();
  const existing = await client.from("users").select("id").eq("email", email).maybeSingle();
  if (existing.error || existing.data) return "Unable to add this email. Check for an existing account.";
  if (process.env.NEXT_PUBLIC_BB_STAGING === "yes") return "Invitations are disabled in staging.";
  const { data, error } = await client.auth.admin.inviteUserByEmail(email, {
    data: { name, phone, phone_code }, redirectTo: "https://buzzinbeats.com/reset-password",
  });
  if (error || !data.user) return error?.message ?? "Invitation failed.";
  const now = new Date().toISOString();
  const result = await client.from("users").insert({
    name, email, phone, phone_code, auth_user_id: data.user.id, role: "user",
    password: "supabase-auth-managed", bypass_subscription: false, created_at: now, updated_at: now,
  });
  if (result.error) {
    const cleanup = await client.auth.admin.deleteUser(data.user.id);
    return cleanup.error ? "Invitation sent but profile setup failed. Check Supabase Auth." :
      "Profile setup failed. The invitation has been revoked.";
  }
  revalidatePath(base);
  return null;
}
