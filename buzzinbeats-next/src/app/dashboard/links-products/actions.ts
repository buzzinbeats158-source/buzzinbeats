"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/data/current-user";
import { customerFeatures, requireFeature } from "@/lib/data/features";
import { recheck } from "@/lib/data/master-links";
import { commit } from "@/lib/data/commit-links";
import { freezeLegacyLinkPage } from "@/lib/data/page-snapshots";
import { createProductAction } from "@/lib/data/products";
import { dashboardRows } from "@/lib/data/dashboard-rows";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseStringArray } from "@/lib/public-page/store-configs";
import { listingUrl } from "@/lib/listing-url";
import { linksProductsPath, redirectIcons } from "@/lib/links-products";
import { normalizeDescriptionToHtml } from "@/lib/richtext";
import { resizeToWebp } from "@/lib/image";
import { uploadPublicObject } from "@/lib/storage/r2";
import { publicPagePath, publicPageUrl } from "@/lib/public-page-url";
import { preferredPublicUrl } from "@/lib/premium/public-destination";

type Field = "title" | "description" | "image_path" | "destination_url" | "status" | "icon_name";

export async function editItem(kind: "product" | "redirect", id: number, expected: string, field: Field, form: FormData) {
  if (kind !== "product" && kind !== "redirect") return { error: "Unknown item type." };
  if (!["title", "description", "image_path", "destination_url", "status", "icon_name"].includes(field)) return { error: "Unknown field." };
  try {
    await requireFeature(kind === "product" ? "products" : "redirects");
    const user = await getCurrentUser();
    if (!user) throw Error("Sign in to edit this item.");
    const db = createAdminClient();
    const item = await db.from("dashboard_link_items").select("kind,edit_token,pages")
      .eq("user_id", user.id).eq("item_key", kind + ":" + id).single();
    if (item.error || item.data.edit_token !== expected) throw Error("This item changed. Refresh the table and try again.");
    let value: string | null = String(form.get("value") ?? "").trim();
    if (field === "title") {
      if (item.data.kind === "direct") await requireFeature("create");
      const max = item.data.kind === "direct" ? 50 : 255;
      if (!value || value.length > max) throw Error(`Enter a name of up to ${max} characters.`);
    }
    if (field === "status" && (item.data.kind !== "direct" || !["active", "inactive"].includes(value))) {
      throw Error("Choose an applicable activation status.");
    }
    if (field === "icon_name" && (kind !== "redirect" || !Object.hasOwn(redirectIcons, value))) throw Error("Choose a supported icon.");
    if (field === "description") {
      if (value.length > 10000) throw Error("Enter a description of up to 10,000 characters.");
      value = normalizeDescriptionToHtml(value) || null;
    }
    if (field === "destination_url") {
      if (kind === "product") throw Error("Use the shared affiliate destination editor.");
      const url = listingUrl(value ?? "");
      value = url.href;
      const directPages = await dashboardRows((from, to) => db.from("pages")
        .select("id,user_id,workspace,brand_id,public_origin,public_username,slug", { count: "exact" })
        .eq("user_id", user.id).eq("workspace", "direct").is("deleted_at", null).order("id").range(from, to));
      const path = url.pathname.replace(/\/+$/, "");
      const branded = await Promise.all(directPages.map(preferredPublicUrl));
      const directAddresses = new Set([
        ...directPages.filter((page) => page.public_origin && page.public_username && page.slug).map(publicPageUrl),
        ...branded.filter(Boolean),
      ]);
      if (/\/(?:redirect-link\/track|api\/public-qr)\//.test(path) || directAddresses.has(url.origin + path)) {
        throw Error("Choose a destination that does not route through an owned direct link or a tracking address.");
      }
    }
    if (field === "image_path") {
      const image = form.get("image");
      if (!(image instanceof File) || image.size === 0 || image.size > 4_000_000 || !/^image\/(jpeg|png|webp|gif)$/.test(image.type)) {
        throw Error("Choose a JPEG, PNG, WebP or GIF image under 4 MB.");
      }
      value = `${kind === "product" ? "products" : "redirect-links"}/${crypto.randomUUID()}.webp`;
      await uploadPublicObject(value, await resizeToWebp(Buffer.from(await image.arrayBuffer()), 800, 800), "image/webp");
    }
    const result = kind === "product"
      ? await db.rpc("edit_master_metadata", { owner_id: user.id, mid: id, expected, field_name: field, value, resolve_conflict: form.get("resolve") === "on" })
      : await db.rpc("edit_dashboard_redirect", { owner_id: user.id, rid: id, expected, field_name: field, value });
    if (result.error) {
      if (result.error.message === "Conflicting placement values") throw Error("Confirm that this value should replace the different placement values.");
      throw Error("The edit could not be saved. Refresh the table and try again.");
    }
    let message = "Saved.";
    if (field === "destination_url" && form.get("check") === "yes" && (await customerFeatures()).health) {
      const check = await db.rpc("queue_redirect_check", { owner_id: user.id, rid: id });
      message = check.data ? "Saved. Verification queued." : "Saved. A check could not be queued.";
    }
    revalidatePath(linksProductsPath);
    for (const page of item.data.pages) {
      revalidatePath(`/dashboard/pages/${page.id}`);
      if (page.public_username && page.slug) revalidatePath(publicPagePath(page));
    }
    return { message };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not save this edit." };
  }
}

export async function saveAffiliateUrls(id: number, revision: number, links: string[]) {
  try {
    if (!Array.isArray(links) || links.some((link) => typeof link !== "string")) throw Error("Enter valid destination URLs.");
    await requireFeature("products");
    const user = await getCurrentUser();
    if (!user) throw Error("Sign in to edit this product.");
    const flags = await customerFeatures();
    const { data: master } = await createAdminClient().from("product_masters").select("link")
      .eq("id", id).eq("user_id", user.id).eq("revision", revision).maybeSingle();
    if (master && JSON.stringify(parseStringArray(master.link)) === JSON.stringify(links)) {
      if (!flags.health) return { message: "No destination changes." };
      return { message: await recheck(id) ? "Verification queued." : "No check queued. Check your allowance or pending jobs." };
    }
    await commit(id, revision, links, "monitor");
    return { message: flags.health ? "Saved across all placements. Verification queued." : "Saved across all placements." };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not save these URLs." };
  }
}

export async function attachToPage(sourceId: number, form: FormData) {
  const data = new FormData();
  data.set("page_id", String(form.get("page_id") ?? ""));
  data.set("source_id", String(sourceId));
  data.set("attach", "yes");
  await requireFeature("products");
  const user = await getCurrentUser();
  if (!user) throw Error("Sign in to attach this product.");
  const db = createAdminClient();
  const [source, page] = await Promise.all([
    db.from("products").select("title,link").eq("id", sourceId).eq("user_id", user.id).single(),
    db.from("pages").select("workspace").eq("id", Number(form.get("page_id"))).eq("user_id", user.id).is("deleted_at", null).single(),
  ]);
  if (!source.data || page.data?.workspace !== "links") throw Error("Choose an eligible content page.");
  data.set("title", source.data.title);
  for (const url of parseStringArray(source.data.link)) data.append("product_link[]", url);
  await freezeLegacyLinkPage(user.id, Number(data.get("page_id")));
  await createProductAction(data);
}

export async function checkRedirect(id: number) {
  await requireFeature("health");
  await requireFeature("redirects");
  const user = await getCurrentUser();
  if (!user) throw Error("Sign in to check this link.");
  const { data, error } = await createAdminClient().rpc("queue_redirect_check", { owner_id: user.id, rid: id });
  if (error) throw Error("Could not queue the link check.");
  revalidatePath(linksProductsPath);
  return Boolean(data);
}

export async function detachDraftProduct(placement: number) {
  await requireFeature("products");
  const user = await getCurrentUser();
  if (!user) throw Error("Sign in to detach this placement.");
  const { data, error } = await createAdminClient().rpc("detach_draft_product", { owner_id: user.id, pid: placement });
  if (error || !data) throw Error("Only draft-only placements without click history can be detached here.");
  revalidatePath("/dashboard", "layout");
  return { message: "Draft placement detached." };
}

export async function recheckItems(selection?: string[]) {
  await requireFeature("health");
  const user = await getCurrentUser();
  if (!user) throw Error("Sign in to check these links.");
  const flags = await customerFeatures();
  const db = createAdminClient();
  if (selection && (!Array.isArray(selection) || selection.length > 100)) throw Error("Select up to 100 items.");
  const keys = selection ? [...new Set(selection.filter((key) => /^(product|redirect):[1-9]\d{0,14}$/.test(key)))] : [];
  if (selection && !keys.length) return { message: "No items selected." };

  let query = db.from("dashboard_link_items").select("id,kind").eq("user_id", user.id)
    .in("kind", flags.redirects ? ["products", "direct", "external"] : ["products"]);
  query = selection ? query.in("item_key", keys) : query.in("health", [
    "broken", "warning", "access restricted", "unverified", "temporary issue", "rate limited",
  ]).neq("kind", "products");
  const { data, error } = await query.order("id").limit(100);
  if (error) throw Error("Could not load the selected links.");
  let queued = selection ? 0 : await recheck(null);
  let failed = 0;
  for (const item of data) {
    try {
      if (item.kind === "products") {
        queued += await recheck(item.id);
      } else {
        const result = await db.rpc("queue_redirect_check", { owner_id: user.id, rid: item.id });
        if (result.error) failed++;
        else if (result.data) queued++;
      }
    } catch {
      // Earlier jobs may already be queued. Continue without retrying those jobs.
      failed++;
    }
  }
  revalidatePath(linksProductsPath);
  if (selection) {
    const skipped = Math.max(0, selection.length - queued - failed);
    return { message: `${queued} queued · ${failed} failed · ${skipped} skipped (unavailable, pending or over allowance).` };
  }
  return { message: queued ? `${queued} checks queued.` : "No checks queued. Check your allowance or pending jobs." };
}
