"use server";
import {parseStringArray} from "@/lib/public-page/store-configs";
import { dashboardRows } from "./dashboard-rows";
import {commit} from "./commit-links";
import {listingUrl} from "@/lib/listing-url";
import { createAdminClient } from "@/lib/supabase/admin";
import { activeSubscription, requireFeature } from "@/lib/data/features";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/data/current-user";
import { createClient } from "@/lib/supabase/server";
import { resizeToWebp } from "@/lib/image";
import { uploadPublicObject } from "@/lib/storage/r2";
import { normalizeDescriptionToHtml } from "@/lib/richtext";

export async function listProducts(pageId: number) {
  await requireFeature("products");
  const supabase = await createClient();
  const { data } = await supabase.from("products").select("*").eq("page_id", pageId).order("serial_number");
  return data ?? [];
}

/**
 * Mirrors Laravel ProductController::store(): image required, resized to
 * an 800x800 cover crop and compressed as webp (quality 80), stored on
 * Cloudflare R2. Uses the create_product RPC (migration 0004) for the
 * concurrency-safe serial number + insert, not a raw insert.
 */
export async function availableProductSlots(pageId: number, amazon = false) {
  await requireFeature("products");
  if (amazon) await requireFeature("amazon");
  const user = await getCurrentUser();
  if (!user) throw new Error("Sign in required");
  const db = createAdminClient();
  const { data: page } = await db
    .from("pages")
    .select("id")
    .eq("id", pageId)
    .eq("user_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!page) throw new Error("Page unavailable");
  const subscription = await activeSubscription(user.id);
  if (user.bypass_subscription && !subscription?.plan) return Number.MAX_SAFE_INTEGER;
  const { data: plan, error } = await db
    .from("subscription_plans")
    .select("subscription_plan_features(products_per_page,auto_product_fetch)")
    .eq("slug", subscription?.plan ?? "starter")
    .single();
  const config = Array.isArray(plan?.subscription_plan_features)
    ? plan.subscription_plan_features[0]
    : plan?.subscription_plan_features;
  if (error || !config) throw new Error("Could not load product limits.");
  if (amazon && !config.auto_product_fetch) throw new Error("Upgrade your plan for Amazon import.");
  const { count, error: countError } = await db
    .from("products")
    .select("id", { count: "exact", head: true })
    .eq("page_id", pageId);
  if (countError || count === null) throw new Error("Could not count products.");
  return Math.max(0, config.products_per_page - count);
}

export async function createProductAction(formData: FormData) {
  await requireFeature("products");
  const user = await getCurrentUser();
  if (!user) throw new Error("Not authenticated");

  const pageId = Number(formData.get("page_id"));
  const title = String(formData.get("title") ?? "").trim();
  const description = normalizeDescriptionToHtml((formData.get("description") as string) || null) || null;
  const priceRaw = formData.get("starting_price") as string;
  const startingPrice = priceRaw ? Number(priceRaw) : null;
  const imageFile = formData.get("image") as File | null;
  const showPrice = formData.get("show_price") === "on";
  const primaryCountryId = formData.get("primary_country_id") ? Number(formData.get("primary_country_id")) : null;
  const currencyCode = (formData.get("currency_code") as string) || null;
  const currencySymbol = (formData.get("currency_symbol") as string) || null;
  const primaryCountryName = (formData.get("primary_country_name") as string) || null;

  // store_platform[] / product_link[] — repeatable rows, same as Laravel's
  // dynamic "Store Links" section.
  const platforms = formData.getAll("store_platform[]").map(String).filter(Boolean);
  const links = formData.getAll("product_link[]").map(String).filter(Boolean);
  links.forEach(listingUrl);

  const sourceId = Number(formData.get("source_id"));
  if (!title || title.length > 100) throw new Error("Product title must be 100 characters or fewer.");
  if (links.length === 0 || (!sourceId && !imageFile?.size)) {
    throw new Error("At least one store link and image are required");
  }

  const supabase = await createClient();

  if (!(await availableProductSlots(pageId)))
    throw new Error("Product limit reached. Upgrade your plan or remove a product.");
  if(sourceId && formData.get("attach")==="yes"){
    const {data,error}=await supabase.rpc("attach_product",{source_id:sourceId,target_id:pageId});
    if(error)throw Error("Unable to attach product. Check whether it is already on this page.");
    revalidatePath("/dashboard","layout");
    return {id:data};
  }
  let objectPath: string;
  if (imageFile?.size) {
    const imageBuffer = Buffer.from(await imageFile.arrayBuffer());
    const webpBuffer = await resizeToWebp(imageBuffer, 800, 800);
    objectPath = `products/${crypto.randomUUID()}.webp`;
    await uploadPublicObject(objectPath, webpBuffer, "image/webp");
  } else {
    const { data: source } = await supabase
      .from("products")
      .select("image_path")
      .eq("user_id", user.id)
      .eq("id", sourceId)
      .maybeSingle();
    if (!source?.image_path) throw new Error("Choose an image for this listing.");
    objectPath = source.image_path;
  }

  const { data: product, error } = await supabase.rpc("create_product", {
    p_user_id: user.id,
    p_page_id: pageId,
    p_title: title,
    p_link: JSON.stringify(links),
    p_image_path: objectPath,
    p_description: description,
    p_starting_price: startingPrice,
    p_currency_code: currencyCode ?? "INR",
    p_currency_symbol: currencySymbol ?? "₹",
  });

  if (error) throw new Error(error.message);

  const { error: detailsError } = await supabase
    .from("products")
    .update({
      action_text: String(formData.get("action_text") ?? "").trim().slice(0, 50) || null,
      store_platform: JSON.stringify(platforms),
      show_price: showPrice,
      primary_country_id: primaryCountryId,
      primary_country_name: primaryCountryName,
    })
    .eq("id", product.id);
  if (detailsError) throw new Error("Product created. Edit it to retry saving button and store details.");

  revalidatePath("/dashboard/links-products");
  return product;
}

/** Mirrors Laravel ProductController::update()/updateImage() — combined
 * into one action here for simplicity (image is optional; when omitted,
 * the existing image_path is left untouched). */
export async function updateProductAction(formData: FormData) {
  await requireFeature("products");
  const user = await getCurrentUser();
  if (!user) throw new Error("Not authenticated");

  const productId = Number(formData.get("id"));
  const title = String(formData.get("title") ?? "").trim();
  const description = normalizeDescriptionToHtml((formData.get("description") as string) || null) || null;
  const priceRaw = formData.get("starting_price") as string;
  const startingPrice = priceRaw ? Number(priceRaw) : null;
  const showPrice = formData.get("show_price") === "on";
  const currencyCode = (formData.get("currency_code") as string) || "INR";
  const currencySymbol = (formData.get("currency_symbol") as string) || "₹";
  const primaryCountryId = formData.get("primary_country_id") ? Number(formData.get("primary_country_id")) : null;
  const primaryCountryName = (formData.get("primary_country_name") as string) || null;
  const platforms = formData.getAll("store_platform[]").map(String).filter(Boolean);
  const links = formData.getAll("product_link[]").map(String).filter(Boolean);
  links.forEach(listingUrl);
  const imageFile = formData.get("image") as File | null;

  if (!title || title.length > 100) throw new Error("Product title must be 100 characters or fewer.");
  if (links.length === 0) throw new Error("At least one store link is required");

  const supabase = await createClient();
  const { data: current, error: readError } = await supabase.from("products")
    .select("link,master_id,link_revision").eq("id", productId).eq("user_id", user.id).single();
  if (readError || !current) throw new Error("Could not load this product.");
  const update: Record<string, unknown> = {
    title,
    description,
    starting_price: startingPrice,
    show_price: showPrice,
    currency_code: currencyCode,
    currency_symbol: currencySymbol,
    primary_country_id: primaryCountryId,
    primary_country_name: primaryCountryName,

    action_text: String(formData.get("action_text") ?? "").trim().slice(0, 50) || null,
    store_platform: JSON.stringify(platforms),
    updated_at: new Date().toISOString(),
  };

  if (imageFile && imageFile.size > 0) {
    const imageBuffer = Buffer.from(await imageFile.arrayBuffer());
    const webpBuffer = await resizeToWebp(imageBuffer, 800, 800);
    const objectPath = `products/${crypto.randomUUID()}.webp`;
    await uploadPublicObject(objectPath, webpBuffer, "image/webp");
    update.image_path = objectPath;
  }

  const revision=Number(formData.get("revision"));
  if(current.link_revision!==revision)throw Error("Product links changed. Refresh before editing.");
  const changed=JSON.stringify(parseStringArray(current.link))!==JSON.stringify(links);
  if (changed) {
    await commit(current.master_id, revision, links, "editor", null, {...update, id:productId});
  } else {
    const {error}=await supabase.from("products").update(update).eq("id",productId)
      .eq("user_id",user.id).eq("link_revision",revision).select("id").single();
    if(error)throw new Error(error.message);
  }

  revalidatePath("/dashboard/pages");
  revalidatePath("/dashboard/links-products");
}

export async function deleteProductAction(productId: number) {
  await requireFeature("products");
  const user = await getCurrentUser();
  if (!user) throw new Error("Not authenticated");

  const supabase = await createClient();
  const { error } = await supabase.from("products").delete().eq("id", productId).eq("user_id", user.id);
  if (error) throw new Error(error.message);

  revalidatePath("/dashboard/links-products");
}

export async function findCompatibleProducts(pageId: number, title: string, links: string[], platforms: string[], currency: string) {
  await requireFeature("products");
  const user = await getCurrentUser();
  if (!user || !title || !links.length || links.length > 20) return [];
  const db = await createClient();
  const { data: page } = await db.from("pages").select("id").eq("id", pageId)
    .eq("user_id", user.id).is("deleted_at", null).maybeSingle();
  if (!page) return [];
  const [candidates, existing] = await Promise.all([
    dashboardRows((from, to) => db.from("products").select("id,master_id,title,link,store_platform", { count: "exact" })
      .eq("user_id", user.id).eq("title", title).eq("currency_code", currency).order("id").range(from, to)),
    dashboardRows((from, to) => db.from("products").select("master_id", { count: "exact" })
      .eq("user_id", user.id).eq("page_id", pageId).order("id").range(from, to)),
  ]);
  const exact = candidates.filter((item) => JSON.stringify(parseStringArray(item.link)) === JSON.stringify(links) &&
    JSON.stringify(parseStringArray(item.store_platform)) === JSON.stringify(platforms));
  const attached = new Set(existing.map((item) => item.master_id));
  return Array.from(new Map(exact.filter((item) => !attached.has(item.master_id)).map((item) => [
    item.master_id, { id: item.id, master: item.master_id, title: item.title },
  ])).values());
}
