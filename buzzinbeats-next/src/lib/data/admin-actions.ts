"use server";

import { removeUsers } from "./user-management";
import { revalidatePath } from "next/cache";
import { requireAdmin, getOwner } from "@/lib/data/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendDeletionWarningEmail } from "@/lib/brevo";

const USERS_BASE = "/manage-56buzzinbeats-qr-master-admin-page/users";

export async function checkCurrentUserIsAdminAction() {
  return Boolean(await getOwner());
}

export async function toggleBypassSubscriptionAction(userId: number, current: boolean) {
  await requireAdmin();
  const supabase = createAdminClient();
  const { error } = await supabase.from("users").update({ bypass_subscription: !current }).eq("id", userId);
  if (error) throw new Error(error.message);
  revalidatePath(USERS_BASE);
  revalidatePath(`${USERS_BASE}/${userId}`);
}

async function assertNotAdmin(userId: number) {
  const supabase = createAdminClient();
  const { data: user } = await supabase.from("users").select("role,email,is_admin").eq("id", userId).maybeSingle();
  if (!user || user.role === "admin" || user.is_admin ||
      ["1967tanu@gmail.com", "buzzinbeats158@gmail.com"].includes(user.email.trim().toLowerCase())) {
    throw new Error("This account is protected or unavailable.");
  }
  return supabase;
}

export async function deleteUserAction(userId: number) {
  await requireAdmin();
  await removeUsers([String(userId)]);
  revalidatePath(USERS_BASE);
}

export async function scheduleUserDeletionAction(userId: number) {
  await requireAdmin();
  const supabase = await assertNotAdmin(userId);
  const { data: user } = await supabase.from("users").select("name, email").eq("id", userId).maybeSingle();
  if (!user) throw new Error("User not found.");

  const deletionDate = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
  const { error } = await supabase
    .from("users")
    .update({
      scheduled_deletion_at: deletionDate.toISOString(),
      deletion_notified_10d_at: new Date().toISOString(),
      deletion_notified_5d_at: null,
      deletion_notified_1d_at: null,
    })
    .eq("id", userId);
  if (error) throw new Error(error.message);

  await sendDeletionWarningEmail(user.email, user.name, deletionDate);

  revalidatePath(USERS_BASE);
  revalidatePath(`${USERS_BASE}/${userId}`);
}

export async function cancelUserDeletionAction(userId: number) {
  await requireAdmin();
  const supabase = createAdminClient();
  const { error } = await supabase
    .from("users")
    .update({
      scheduled_deletion_at: null,
      deletion_notified_10d_at: null,
      deletion_notified_5d_at: null,
      deletion_notified_1d_at: null,
    })
    .eq("id", userId);
  if (error) throw new Error(error.message);
  revalidatePath(USERS_BASE);
  revalidatePath(`${USERS_BASE}/${userId}`);
}

export async function deletePageAction(pageId: number) {
  await requireAdmin();
  const supabase = createAdminClient();
  const { error } = await supabase.from("pages").delete().eq("id", pageId);
  if (error) throw new Error(error.message);
  revalidatePath("/manage-56buzzinbeats-qr-master-admin-page/pages");
  revalidatePath("/manage-56buzzinbeats-qr-master-admin-page/content-pages");
}

export async function deleteProductAdminAction(productId: number) {
  await requireAdmin();
  const supabase = createAdminClient();
  const { error } = await supabase.from("products").delete().eq("id", productId);
  if (error) throw new Error(error.message);
  revalidatePath("/manage-56buzzinbeats-qr-master-admin-page/products");
}

export async function deleteRedirectLinkAdminAction(id: number) {
  await requireAdmin();
  const supabase = createAdminClient();
  const { error } = await supabase.from("redirect_links").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/manage-56buzzinbeats-qr-master-admin-page/redirect-links");
}

export async function deleteDigitalProductAdminAction(id: number) {
  await requireAdmin();
  const supabase = createAdminClient();
  const { error } = await supabase.from("digital_products").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/manage-56buzzinbeats-qr-master-admin-page/digital-products");
}
