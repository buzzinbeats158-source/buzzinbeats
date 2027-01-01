"use server";
import { createHmac } from "node:crypto";
import { commit } from "./commit-links";
import { discover, supported } from "@/lib/recovery.mjs";
import { normalizeDescriptionToHtml } from "@/lib/richtext";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "./current-user";
import { requireFeature } from "./features";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { parseStringArray } from "@/lib/public-page/store-configs";

export async function replaceLinks(
  id: number,
  revision: number,
  links: string[],
  source: "monitor" | "restore",
) {
  if (!["monitor", "restore"].includes(source)) throw Error("Invalid source");
  return commit(id, revision, links, source);
}
export async function recheck(mid: number | null) {
  await requireFeature("health");
  const { data, error } = await (
    await createClient()
  ).rpc("request_checks", { mid });
  if (error) throw Error("Unable to queue checks");
  revalidatePath("/dashboard/links-products");
  return Number(data);
}
type Candidate = {
  kind: string;
  url: string;
  image: string;
  title: string;
  price: number | null;
  currency: string;
  description: string;
};
type Offer = {
  user: number;
  id: number;
  revision: number;
  index: number;
  expires: number;
  item: Candidate;
};
function sign(offer: Offer) {
  return createHmac("sha256", process.env.LINK_OFFER_SECRET!)
    .update(JSON.stringify(offer))
    .digest("hex");
}
export async function findOffers(id: number, revision: number, index: number) {
  await requireFeature("health");
  const user = await getCurrentUser();
  if (!user || !process.env.LINK_OFFER_SECRET) return [];
  const db = createAdminClient();
  const { data: m } = await db
    .from("product_masters")
    .select("link,results")
    .eq("user_id", user.id)
    .eq("id", id)
    .eq("revision", revision)
    .single();
  const url = parseStringArray(m?.link)[index];
  if (
    !supported(url) ||
    !m?.results?.some(
      (r: { url: string; status: string }) =>
        r.url === url && r.status === "broken",
    )
  )
    return [];
  const { data: allowed } = await db.rpc("reserve_discovery", {
    mid: id,
    owner_id: user.id,
    automatic: false,
  });
  if (!allowed) return [];
  const items: Candidate[] = await discover(url);
  return items
    .filter(
      (item) =>
        item.kind !== "similar" || parseStringArray(m.link).length === 1,
    )
    .map((item) => {
      const offer = {
        user: user.id,
        id,
        revision,
        index,
        item,
        expires: Date.now() + 300000,
      };
      return { offer, proof: sign(offer) };
    });
}
export async function approveOffer(offer: Offer, proof: string) {
  await requireFeature("health");
  const user = await getCurrentUser();
  if (
    !user ||
    user.id !== offer.user ||
    Date.now() > offer.expires ||
    sign(offer) !== proof
  )
    throw Error("Offer expired");
  const { id, revision, index, item } = offer;
  const { data } = await (
    await createAdminClient()
  )
    .from("link_schedule")
    .select("link,rules,enabled")
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("revision", revision)
    .single();
  if (!data?.enabled || data.rules?.smart !== 1 || !supported(item.url))
    throw Error("Unavailable");
  const links = parseStringArray(data.link);
  links[index] = item.url;
  await commit(
    id,
    revision,
    links,
    item.kind,
    item.kind === "similar"
      ? {
          ...item,
          description: normalizeDescriptionToHtml(item.description) ?? "",
        }
      : null,
  );
}
