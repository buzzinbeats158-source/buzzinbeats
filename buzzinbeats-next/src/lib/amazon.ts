import "server-only";
type ItemInfo = {
  destination: string;
  title: string;
  image: string | null;
  description: string;
  price: number | null;
  currency: string;
};

import { createAdminClient } from "@/lib/supabase/admin";
import { randomBytes, createCipheriv, createDecipheriv } from "node:crypto";

type Credentials = { id: string; secret: string; version: string; tag: string };
export const enabled = () => process.env.AMAZON_AUTHORIZED === "true";
const connections = () => createAdminClient().from("user_amazon_connections");
export async function metadata(owner: number) {
  const { data } = await connections()
    .select(
      "tracking_id,status,last_verified_at,marketplace,credential_version",
    )
    .eq("user_id", owner)
    .maybeSingle();
  return data;
}
function key() {
  return Buffer.from(process.env.AMAZON_ENCRYPTION_KEY ?? "", "base64");
}
export async function save(owner: number, c: Credentials) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(String(owner)));
  const encrypted = Buffer.concat([
    iv,
    cipher.update(JSON.stringify(c)),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  const { error } = await connections().upsert({
    user_id: owner,
    ciphertext: encrypted.toString("base64"),
    tracking_id: c.tag,
    credential_version: c.version,
    status: "Connected",
    last_verified_at: new Date().toISOString(),
  });
  if (error) throw Error();
}
export async function disconnect(owner: number) {
  const { error } = await connections().delete().eq("user_id", owner);
  if (error) throw Error();
}
export async function reserve(owner: number, count: number) {
  const { data } = await createAdminClient().rpc("reserve_amazon", {
    p_owner: owner,
    p_count: count,
  });
  return data === true;
}
export async function connect(owner: number, count: number) {
  if (!enabled() || !(await reserve(owner, count))) throw Error();
  const { data } = await connections()
    .select("ciphertext")
    .eq("user_id", owner)
    .eq("status", "Connected")
    .maybeSingle();
  if (!data) return null;
  const bytes = Buffer.from(data.ciphertext, "base64");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key(),
    bytes.subarray(0, 12),
  );
  decipher.setAAD(Buffer.from(String(owner)));
  decipher.setAuthTag(bytes.subarray(-16));
  const credentials: Credentials = JSON.parse(
    Buffer.concat([
      decipher.update(bytes.subarray(12, -16)),
      decipher.final(),
    ]).toString(),
  );
  return lookup(credentials, async (status: string) => {
    await connections()
      .update({ status })
      .eq("user_id", owner)
      .eq("ciphertext", data.ciphertext);
  });
}
export function lookup(
  {
    id: client_id,
    secret: client_secret,
    tag: partnerTag,
    version,
  }: Credentials,
  failed?: (status: string) => Promise<void>,
) {
  let token = "";
  async function authorize() {
    if (token) return token;
    if (version !== "3.2") throw Error();
    const response = await fetch("https://api.amazon.co.uk/auth/o2/token", {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id,
        client_secret,
        grant_type: "client_credentials",
        scope: "creatorsapi::default",
      }),
    });
    const auth = await response.json();
    if (!response.ok || !auth.access_token) {
      if ([400, 401, 403].includes(response.status))
        await failed?.("Credentials Expired or Invalid");
      throw Error();
    }
    token = auth.access_token;

    return token;
  }

  return async function getItemInfo(
    asin: string,
  ): Promise<{ data: ItemInfo | null; error: string | null }> {
    try {
      const res = await fetch(
        "https://creatorsapi.amazon/catalog/v1/getItems",
        {
          method: "POST",
          cache: "no-store",
          headers: {
            Authorization: `Bearer ${await authorize()}`,
            "Content-Type": "application/json",
            "x-marketplace": "www.amazon.in",
          },
          body: JSON.stringify({
            itemIds: [asin],
            partnerTag,
            marketplace: "www.amazon.in",
            resources: [
              "itemInfo.title",
              "itemInfo.features",
              "images.primary.large",
              "offersV2.listings.price",
            ],
          }),
        },
      );
      if ([401, 403].includes(res.status))
        await failed?.("Credentials Expired or Invalid");
      if (res.status === 400) {
        const problem = await res.json().catch(() => null);
        if (
          Array.isArray(problem?.fieldList) &&
          problem.fieldList.some(
            (field: { name?: string }) => field?.name === "partnerTag",
          )
        ) {
          await failed?.("Connection Failed");
          return {
            data: null,
            error:
              "Amazon rejected the saved Store ID (India tracking ID). Your Creators API credentials are accepted, but this tracking ID must belong to the same Amazon Associates account and India marketplace. Update it in Settings, then retry.",
          };
        }
      }
      if (!res.ok)
        return {
          data: null,
          error: `Amazon Creators API lookup failed (HTTP ${res.status}).`,
        };

      const result = await res.json();
      const item = result.itemsResult?.items?.[0];
      const money = item?.offersV2?.listings?.[0]?.price?.money;
      if (!item) return { data: null, error: "No item found for this ASIN." };

      const destination = new URL(item.detailPageURL ?? item.detailPageUrl);
      if (
        destination.protocol !== "https:" ||
        destination.hostname !== "www.amazon.in"
      )
        throw Error();
      return {
        data: {
          destination: destination.href,
          title: item.itemInfo?.title?.displayValue ?? "No Title",
          image: item.images?.primary?.large?.url ?? null,
          description:
            item.itemInfo?.features?.displayValues?.join("\n") ??
            "No description available",
          price: money?.amount ?? null,
          currency: money?.currency ?? "INR",
        },
        error: null,
      };
    } catch {
      return { data: null, error: "Failed to connect to Amazon Creators API." };
    }
  };
}
