"use server";

import { getOwner } from "@/lib/data/admin";
import { availableProductSlots } from "@/lib/data/products";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

const indiaTag = /^[a-z0-9][a-z0-9-]*-21$/i;
const marketplace = "www.amazon.in";

async function request(url: string, body: object, token?: string) {
  return fetch(url, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(12000),
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...(token
        ? { Authorization: "Bearer " + token, "x-marketplace": marketplace }
        : {}),
    },
    body: JSON.stringify(body),
  });
}

export async function importByAsin(
  pageId: number,
  input: string,
  confirm = false,
) {
  if (process.env.NODE_ENV !== "development")
    return { error: "Private testing only." };
  const user = await getOwner();
  if (!user) return { error: "Only the site owner can test imports." };
  const asin = typeof input === "string" ? input.trim().toUpperCase() : "";
  if (!/^[A-Z0-9]{10}$/.test(asin))
    return { error: "Enter a 10-character ASIN." };
  if (!(await availableProductSlots(pageId)))
    return { error: "Product limit reached." };

  const client_id = process.env.AMAZON_CREATORS_ID;
  const client_secret = process.env.AMAZON_CREATORS_SECRET;
  const partnerTag = (
    process.env.AMAZON_INDIA_PARTNER_TAG ||
    user.amazon_store_id ||
    ""
  ).trim();
  if (!client_id || !client_secret || !indiaTag.test(partnerTag))
    return {
      error:
        "The server needs Amazon India credentials and a linked tracking ID.",
    };
  const { data: allowed } = await createAdminClient().rpc("reserve_amazon", {
    p_owner: user.id,
    p_count: 1,
  });
  if (!allowed) return { error: "Lookup unavailable. Try again in a minute." };
  try {
    const auth = await request("https://api.amazon.co.uk/auth/o2/token", {
      client_id,
      client_secret,
      grant_type: "client_credentials",
      scope: "creatorsapi::default",
    });
    const token = (await auth.json()).access_token;
    if (!auth.ok || !token) return { error: "Amazon authentication failed." };
    const response = await request(
      "https://creatorsapi.amazon/catalog/v1/getItems",
      {
        itemIds: [asin],
        partnerTag,
        marketplace,
        resources: [
          "itemInfo.title",
          "itemInfo.features",
          "images.primary.large",
        ],
      },
      token,
    );
    const result = await response.json();
    if (
      result.fieldList?.some(
        (field: { name: string }) => field.name === "partnerTag",
      )
    )
      return {
        error:
          "Amazon rejected the lookup tracking ID. Set AMAZON_INDIA_PARTNER_TAG in .env.local to an India tracking ID linked to the API account.",
      };
    const item = result.itemsResult?.items?.[0];
    if (!response.ok || item?.asin !== asin)
      return {
        error:
          "Amazon could not find this item. Check the India ASIN and API access.",
      };
    const image = item.images?.primary?.large?.url;
    const title = item.itemInfo?.title?.displayValue;
    if (
      !title ||
      !image ||
      !/^https:\/\/(?:m[.]media-amazon[.]com|images[\w-]*[.]ssl-images-amazon[.]com)\//i.test(
        image,
      )
    )
      return { error: "Amazon did not provide a title and usable image." };
    const description = (item.itemInfo?.features?.displayValues ?? [])
      .join("\n")
      .slice(0, 200);
    // Never use the API response's affiliate tag for the creator's destination.
    const url = new URL("https://www.amazon.in/dp/" + asin);
    const tracking = user.amazon_store_id?.trim();
    if (tracking && indiaTag.test(tracking))
      url.searchParams.set("tag", tracking);
    const product = {
      title: String(title).slice(0, 100),
      description,
      image,
      link: url.href,
    };
    if (confirm !== true) return { product };
    const db = await createClient();
    const { data, error } = await db.rpc("create_product", {
      p_user_id: user.id,
      p_page_id: pageId,
      p_title: product.title,
      p_link: JSON.stringify([product.link]),
      p_image_path: image,
      p_description: description,
      p_starting_price: null,
      p_currency_code: "INR",
      p_currency_symbol: "₹",
    });
    if (error || !data)
      return { error: "Could not save the product. Check page limits." };
    const details = await db
      .from("products")
      .update({ store_platform: JSON.stringify(["Amazon"]), show_price: false })
      .eq("id", data.id)
      .eq("user_id", user.id);
    revalidatePath("/dashboard/pages/" + pageId);
    revalidatePath("/dashboard/links-products");
    return {
      saved: true,
      warning: details.error ? "Product saved. Check its store label." : "",
    };
  } catch {
    return { error: "Import interrupted. Check the page before trying again." };
  }
}
