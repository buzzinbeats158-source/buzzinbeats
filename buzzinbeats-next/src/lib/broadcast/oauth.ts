import "server-only";
import crypto from "node:crypto";
import { broadcastDb } from "./db";
import { encrypt } from "./core.mjs";

export const platforms = ["youtube", "facebook", "instagram"] as const;
export type Platform = typeof platforms[number];
export function configuration() {
  const encryption = Buffer.from(process.env.BROADCAST_TOKEN_KEY || "", "base64").length === 32;
  return {
    youtube: encryption && !!process.env.BROADCAST_GOOGLE_CLIENT_ID && !!process.env.BROADCAST_GOOGLE_CLIENT_SECRET,
    facebook: encryption && !!process.env.BROADCAST_META_APP_ID && !!process.env.BROADCAST_META_APP_SECRET,
    instagram: encryption && !!process.env.BROADCAST_META_APP_ID && !!process.env.BROADCAST_META_APP_SECRET,
  };
}
function callback(platform: Platform) {
  const base = process.env.NEXT_PUBLIC_SITE_URL;
  if (!base) throw new Error("The website address is not configured.");
  return `${base.replace(/\/$/, "")}/api/broadcast/oauth/${platform}/callback`;
}
export async function beginConnection(userId: number, platform: Platform) {
  if (!configuration()[platform]) throw new Error(`${platform} connection is awaiting administrator setup.`);
  const state = crypto.randomBytes(32).toString("base64url");
  const verifier = crypto.randomBytes(48).toString("base64url");
  await broadcastDb.query("delete from broadcast_private.oauth_states where expires_at<now()");
  await broadcastDb.query("insert into broadcast_private.oauth_states(state_hash,user_id,platform,verifier) values($1,$2,$3,$4)", [hash(state), userId, platform, verifier]);
  const params = new URLSearchParams({ client_id: platform === "youtube" ? process.env.BROADCAST_GOOGLE_CLIENT_ID! : process.env.BROADCAST_META_APP_ID!,
    redirect_uri: callback(platform), response_type: "code", state,
    scope: platform === "youtube" ? "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly" :
      platform === "instagram" ? "pages_show_list,pages_read_engagement,instagram_basic,instagram_content_publish" : "pages_show_list,pages_read_engagement,pages_manage_posts" });
  if (platform === "youtube") {
    params.set("access_type", "offline"); params.set("prompt", "consent");
    params.set("code_challenge", crypto.createHash("sha256").update(verifier).digest("base64url"));
    params.set("code_challenge_method", "S256");
  }
  return `${platform === "youtube" ? "https://accounts.google.com/o/oauth2/v2/auth" : `https://www.facebook.com/${process.env.BROADCAST_META_API_VERSION || "v26.0"}/dialog/oauth`}?${params}`;
}
function hash(value: string) { return crypto.createHash("sha256").update(value).digest("hex"); }
async function json(response: Response) {
  const data = await response.json();
  if (!response.ok || data.error) throw new Error("Account authorization failed. Check app permissions and reconnect.");
  return data;
}
async function saveAccount(userId: number, platform: Platform, externalId: string, name: string, credentials: Record<string, unknown>, avatar: string | null = null) {
  const db = await broadcastDb.connect();
  try {
    await db.query("begin");
    const { rows } = await db.query(`insert into public.broadcast_accounts(user_id,platform,external_id,name,avatar_url) values($1,$2,$3,$4,$5)
      on conflict(user_id,platform,external_id) do update set name=excluded.name,avatar_url=excluded.avatar_url,status='connected' returning id`, [userId, platform, externalId, name, avatar]);
    await db.query(`insert into broadcast_private.credentials(account_id,encrypted) values($1,$2)
      on conflict(account_id) do update set encrypted=excluded.encrypted,updated_at=now()`, [rows[0].id, encrypt(credentials, process.env.BROADCAST_TOKEN_KEY)]);
    await db.query("commit");
  } catch(e) { await db.query("rollback"); throw e; } finally { db.release(); }
}
export async function completeConnection(userId: number, platform: Platform, state: string, code: string) {
  const { rows } = await broadcastDb.query(`delete from broadcast_private.oauth_states where state_hash=$1 and user_id=$2 and platform=$3 and expires_at>now() returning verifier`, [hash(state), userId, platform]);
  if (!rows[0] || !code) throw new Error("Connection expired. Please connect your account again.");
  if (platform === "youtube") {
    const token = await json(await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({
      client_id: process.env.BROADCAST_GOOGLE_CLIENT_ID!, client_secret: process.env.BROADCAST_GOOGLE_CLIENT_SECRET!,
      redirect_uri: callback(platform), code, code_verifier: rows[0].verifier, grant_type: "authorization_code" }) }));
    if (!token.refresh_token) throw new Error("Offline access was not granted. Reconnect and approve access.");
    const channels = await json(await fetch("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", { headers: { Authorization: `Bearer ${token.access_token}` } }));
    if (!channels.items?.length) throw new Error("No YouTube channel was found for this account.");
    for (const channel of channels.items) await saveAccount(userId, platform, channel.id, channel.snippet.title,
      { ...token, expires_at: Date.now() + token.expires_in * 1000 }, channel.snippet.thumbnails?.default?.url);
    return;
  }
  const base = `https://graph.facebook.com/${process.env.BROADCAST_META_API_VERSION || "v26.0"}`;
  const token = await json(await fetch(`${base}/oauth/access_token?${new URLSearchParams({ client_id: process.env.BROADCAST_META_APP_ID!, client_secret: process.env.BROADCAST_META_APP_SECRET!, redirect_uri: callback(platform), code })}`));
  const longToken = await json(await fetch(`${base}/oauth/access_token?${new URLSearchParams({ grant_type: "fb_exchange_token", client_id: process.env.BROADCAST_META_APP_ID!, client_secret: process.env.BROADCAST_META_APP_SECRET!, fb_exchange_token: token.access_token })}`));
  let next: string | null = `${base}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username,profile_picture_url}&limit=100`;
  let count = 0;
  while (next) {
    const url: URL = new URL(next);
    if (url.hostname !== "graph.facebook.com") throw new Error("Unexpected account discovery URL.");
    url.searchParams.delete("access_token");
    const pages = await json(await fetch(url, { headers: { Authorization: `Bearer ${longToken.access_token}` } }));
    for (const page of pages.data || []) {
      if (platform === "facebook") { await saveAccount(userId, platform, page.id, page.name, { access_token: page.access_token }); count++; }
      else if (page.instagram_business_account) {
        const ig = page.instagram_business_account;
        await saveAccount(userId, platform, ig.id, ig.username, { access_token: page.access_token, page_id: page.id }, ig.profile_picture_url); count++;
      }
    }
    next = pages.paging?.next || null;
  }
  if (!count) throw new Error(platform === "instagram" ? "No eligible Instagram professional account linked to a Facebook Page was found." : "No Facebook Pages were authorized.");
}
