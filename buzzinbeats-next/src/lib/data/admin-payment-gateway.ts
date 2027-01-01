"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/data/admin";
import { createAdminClient } from "@/lib/supabase/admin";

import { credentials, scope, sandbox } from "@/lib/payment-gateway";

export async function saveGatewayConfigAction(form: FormData) {
  await requireAdmin();
  const key_id = String(form.get("key_id") || "").trim();
  const key_secret = String(form.get("secret") || "").trim();
  const webhook_secret = String(form.get("webhook") || "").trim();
  if (!/^rzp_(test|live)_\w+$/.test(key_id) || !key_secret || (sandbox && !key_id.startsWith("rzp_test_")))
    return "Enter a valid key pair for this environment.";
  await createAdminClient().from("gateway_credentials").upsert({
    environment: scope, key_id, key_secret, webhook_secret: webhook_secret || null,
    checked_at: null, connected: null
  }).throwOnError();
  revalidatePath("/manage-56buzzinbeats-qr-master-admin-page/payments");
  return null;
}

export type TestConnectionResult = { ok: boolean; message: string; diagnostic: Record<string,string> };

export async function testGatewayConnectionAction(): Promise<TestConnectionResult> {
  await requireAdmin();
  const row = await credentials();
  if (!row) return {ok:false,message:"Save credentials first.",diagnostic:{}};
  if (!sandbox && !row.key_id.startsWith("rzp_live_"))
    return {ok:false,message:"Use live credentials in production.",diagnostic:{}};
  const token = Buffer.from(row.key_id + ":" + row.key_secret).toString("base64");
  let ok = false;
  try {
    const response = await fetch("https://api.razorpay.com/v1/orders?count=1", {
      headers:{Authorization:"Basic " + token}, cache:"no-store", signal:AbortSignal.timeout(10000)
    });
    ok = response.ok && Array.isArray((await response.json()).items);
  } catch { ok = false; }
  const {data} = await createAdminClient().from("gateway_credentials")
    .update({connected:ok,checked_at:new Date().toISOString()})
    .eq("environment",scope).eq("key_id",row.key_id).select("key_id").single();
  if (!data) return {ok:false,message:"Reload and retry.",diagnostic:{}};
  return {ok,message:ok ? "Credentials accepted." : "Check the saved keys and retry.",diagnostic:{
    Checkout: ok && row.key_id.startsWith(sandbox?"rzp_test_":"rzp_live_") ? "Enabled" : "Disabled",
    Webhook: row.webhook_secret ? "Secret saved" : "Missing secret"
  }};
}
