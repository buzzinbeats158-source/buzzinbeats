import { isIPv4 } from "node:net";
import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { creationUsername } from "@/lib/data/page-address";
import { getCurrentUser } from "@/lib/data/current-user";

export const origin = new URL(
  process.env.NEXT_PUBLIC_SITE_URL || "https://buzzinbeats.com",
).origin;
export const mainHosts = [
  new URL(origin).hostname,
  "buzzin-stage.vercel.app",
  ...(
    process.env.PLATFORM_HOSTS ||
    "buzzinbeats.com,www.buzzinbeats.com,localhost,127.0.0.1"
  ).split(",").map(host => host.trim().toLowerCase()),
  ...[process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL].filter(Boolean),
];
export function valid(host: string) {
  return (
    host.length <= 253 &&
    host !== "15bzz.com" && !host.endsWith(".15bzz.com") &&
    /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host) &&
    !mainHosts.some((h) => host === h || host.endsWith("." + h))
  );
}
export type Addon = {
  code: string;
  name: string;
  description: string;
  icon: string;
  price: number;
  currency: string;
  tax: number;
  months: number;
  enabled: boolean;
  soon: boolean;
  visible: boolean;
  independent: boolean;
  renewable: boolean;
  position: number;
  quantity: number;
  grace: number;
  eligible: string[];
  included: string[];
  limits: Record<string, number>;
  zone: string | null;
  reserved: string[];
  lock_name: boolean;
  fallback: boolean;
};
export type Domain = {
  host: string;
  code: string;
  state: string;
  challenge: string;
  preferred: boolean;
  brand_id?: string | null;
  activated_at: string | null;
};
export type Access = {
  code: string;
  plan: string;
  included: boolean;
  paid_until: string | null;
  granted_until: string | null;
  capacity: number;
  allowed: boolean;
  usable: boolean;
};
export const target = process.env.DOMAIN_ORIGIN_IPV4;
export function ready(a: Addon) {
  if (!["short", "custom"].includes(a.code)) return true;
  return !!(
    process.env.DOMAIN_ROUTING === "on" &&
    target &&
    isIPv4(target) &&
    process.env.DOMAIN_INGRESS_VERIFIED === "yes" &&
    (a.code === "custom" ||
      (a.zone && valid(a.zone) && a.zone === process.env.VERIFIED_WILDCARD))
  );
}
export async function rights(uid: number) {
  const { data, error } = await createAdminClient().rpc("premium_access", {
    uid,
  });
  if (error) throw Error("Entitlements unavailable");
  return data as Access[];
}
export async function account() {
  const user = await getCurrentUser();
  if (!user || user.is_blocked) throw Error("Sign in required");
  const uid = user.id as number,
    db = createAdminClient();
  const [addons, domains, orders, access, alias] = await Promise.all([
    db.from("premium_addons").select("*").order("position"),
    db
      .from("creator_domains")
      .select("*")
      .eq("user_id", uid)
      .neq("state", "Disconnected")
      .order("activated_at")
      .order("host"),
    db
      .from("premium_orders")
      .select("*")
      .eq("user_id", uid)
      .order("created_at", { ascending: false }),
    rights(uid),
    db
      .from("creator_addresses")
      .select("username")
      .eq("user_id", uid)
      .maybeSingle(),
  ]);
  if (addons.error || domains.error || orders.error || alias.error)
    throw Error("Billing unavailable");
  let username = alias.data?.username;
  if (!username) {
    const candidate = user.username || (await creationUsername(user));
    username =
      /^[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$|^[a-z0-9]$/i.test(candidate) &&
      !reservedRoutes.includes(candidate.toLowerCase())
        ? candidate
        : "creator--" + uid;
    const saved = await db
      .from("creator_addresses")
      .insert({ username, user_id: uid });
    if (saved.error) {
      const existing = await db
        .from("creator_addresses")
        .select("username")
        .eq("user_id", uid)
        .maybeSingle();
      username = existing.data?.username || "creator--" + uid;
      if (!existing.data)
        await db
          .from("creator_addresses")
          .insert({ username, user_id: uid })
          .throwOnError();
    }
  }
  return {
    uid,
    username: username as string,
    domains: domains.data as Domain[],
    orders: orders.data,
    items: (addons.data as Addon[]).map((a) => {
      const r = access.find((x) => x.code === a.code)!;
      const pending = orders.data.find(
        (o) =>
          o.code === a.code &&
          (o.status === "pending" ||
            (o.status === "failed" && o.provider_order)),
      );
      const expiry = Date.parse(r.paid_until || "") || 0;
      const short = a.code === "short";
      const host = short && a.zone ? username.toLowerCase() + "." + a.zone : "";
      const available =
        a.enabled &&
        !a.soon &&
        ready(a) &&
        (!short ||
          (valid(host) && !a.reserved.includes(username.toLowerCase())));
      const renewal = !!expiry && expiry <= Date.now() + 30 * 86400000;
      const buy =
        available &&
        a.visible &&
        r.allowed &&
        !r.included &&
        !(Date.parse(r.granted_until || "") > Date.now()) &&
        (!expiry || (a.renewable && renewal)) &&
        r.capacity > 0;
      return { a, r, host, available, buy, pending, renewal, expired: !!expiry && expiry <= Date.now() };
    }),
  };
}
export function activeHosts(ctx: Awaited<ReturnType<typeof account>>) {
  return ctx.items.flatMap(({ a, r }) =>
    r.usable && ready(a)
      ? ctx.domains
          .filter(
            (d) =>
              d.code === a.code &&
              d.state === "Connected" &&
              (a.code !== "short" || d.host.endsWith("." + a.zone)),
          )
          .slice(0, r.capacity)
      : [],
  );
}

export const reservedRoutes =
  "about landing pricing privacy refund support terms admin-verification api auth dashboard digital-product forgot-password link login logout manage-56buzzinbeats-qr-master-admin-page product profile redirect-link redirect-page register reset-password webhooks".split(
    " ",
  );
