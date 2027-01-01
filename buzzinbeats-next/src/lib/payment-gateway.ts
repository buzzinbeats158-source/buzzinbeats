import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export const sandbox = process.env.NEXT_PUBLIC_BB_STAGING === "yes";
export const scope = sandbox ? "staging" : "production";

export async function credentials() {
  const { data } = await createAdminClient().from("gateway_credentials").select("*").eq("environment", scope).maybeSingle().throwOnError();
  return data;
}

export type GatewayConfig = {
  keyId: string;
  environment: "test" | "live";
  webhookUrl: string;
  currency: string;
  lastConnectionCheck: string | null;
  lastConnectionStatus: "connected" | "failed" | null;
  lastConnectionError: string | null;
};

export async function getGatewayConfig(): Promise<GatewayConfig> {
  const row = await credentials();
  return {
    keyId: row?.key_id ?? "",
    environment: row?.key_id.startsWith("rzp_live_") ? "live" : "test",
    webhookUrl: "/webhooks/razorpay",
    currency: "INR",
    lastConnectionCheck: row?.checked_at ?? null,
    lastConnectionStatus: row?.connected == null ? null : row.connected ? "connected" : "failed",
    lastConnectionError: null,
  };
}

export async function getActiveRazorpayKeyId(): Promise<string> {
  const row = await credentials();
  return row?.connected && row.key_id.startsWith(sandbox ? "rzp_test_" : "rzp_live_") ? row.key_id : "";
}

// Product sales retain their independently deployed merchant account.
export function productKey() {
  const key = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || "";
  return sandbox && !key.startsWith("rzp_test_") ? "" : key;
}
