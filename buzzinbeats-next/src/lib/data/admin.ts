import "server-only";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/data/current-user";
import { createClient } from "@/lib/supabase/server";

const login = "/manage-56buzzinbeats-qr-master-admin-page/login";

export async function getOwner() {
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (user?.id !== "470e0bfa-1179-4b4c-8c4a-706bdaf1acbf" ||
      user.email !== "buzzinbeats158@gmail.com" || !user.email_confirmed_at) return null;
  const profile = await getCurrentUser();
  if (profile?.auth_user_id !== user.id || profile.email !== user.email ||
      profile.role !== "admin" || !profile.is_admin || profile.is_blocked) return null;
  return profile;
}

export async function requireAdmin() {
  const user = await getOwner();
  if (!user) redirect(login);
  const client = await createClient();
  const { data, error } = await client.rpc("buzzin_owner_session");
  if (error || data !== true) redirect("/admin-verification");
  return user;
}
