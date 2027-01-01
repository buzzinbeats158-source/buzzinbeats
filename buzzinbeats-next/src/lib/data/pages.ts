"use server";
import { cookies } from "next/headers";
import { canUseModule } from "@/lib/data/modules";
import { startingTemplate } from "./templates";
import { activeSubscription, customerFeatures, requireFeature } from "@/lib/data/features";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/data/current-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

function slugify(title: string) {
  return title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export async function createPageAction(formData: FormData) {
  await requireFeature("create");
  const user = await getCurrentUser();
  if (!user) throw new Error("Not authenticated");

  const mode = String(formData.get("mode") ?? "links");
  if (!["links","store","direct"].includes(mode)) throw Error("Choose a creation method");
  if (!await canUseModule(mode === "store" ? "store" : "links")) throw Error("Workspace unavailable");
  if (mode === "store") await requireFeature("digital");
  let destination = "";
  if (mode === "direct") {
    await requireFeature("redirects");
    const input = String(formData.get("destination") ?? "").trim();
    const withScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(input) ? input : `https://${input}`;
    let url: URL;
    try {
      url = new URL(withScheme);
    } catch {
      throw Error("Enter a valid website address, such as amazon.in");
    }
    if (!["http:","https:"].includes(url.protocol) || url.username || url.password) throw Error("Enter an HTTP or HTTPS destination");
    destination = url.href;
    if (destination.length > 4096) throw Error("Destination URLs must be 4,096 characters or fewer.");
  }
  const title = String(formData.get("title") ?? "").trim();
  const description = (formData.get("description") as string) || null;
  if (!title) throw new Error("Title is required");

  const supabase = await createClient();
  const { limit, activeCount } = await getPlanUsage(user.id, user.bypass_subscription ?? false);
  if (activeCount >= limit) throw new Error("Landing page limit reached. Deactivate a page or upgrade your plan.");
  const baseSlug = String(formData.get("slug") ?? slugify(title));
  if (title.length > 50 || (description?.length ?? 0) > 150 || baseSlug.length > 100)
    throw new Error("The page name, description or slug is too long.");
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(baseSlug)) throw new Error("Choose a valid slug.");
  const { error: migrationError } = await supabase.from("pages").select("content_layout,workspace").limit(0);
  if (migrationError) {
    if (migrationError.code === "42703" || migrationError.code === "PGRST204")
      throw new Error("Draft creation requires the page editor migration.");
    throw new Error("Could not check the page settings. Refresh and try again.");
  }
  let startingId;
  if (mode === "links" && (await customerFeatures()).layouts) {
    const subscription = await activeSubscription(user.id);
    startingId = (await startingTemplate(user.id, subscription?.plan === "pro")).selected?.id;
  }
  const requestedBrand=String(formData.get("brand")||"");
  const brandId=mode==="store"?"":requestedBrand||await (await import("./brand-profiles")).ensureDefaultBrand(user.id);
  const brandDomain = String(formData.get("brandDomain") || "");
  const newAssignment = mode !== "store" && (brandId || formData.has("brandDomain"));
  let validatedDomain;
  if (brandDomain && newAssignment) {
    const { validatedBrandDomain } = await import("./brand-profiles");
    validatedDomain = await validatedBrandDomain(user.id, brandId, brandDomain);
    if(formData.has("displayedDomain") && formData.get("displayedDomain")!==(validatedDomain||""))
      throw Error("The public domain changed. Refresh and review the address before creating your page.");
  }
  if (newAssignment && (requestedBrand||brandDomain)) await requireFeature("branding");
  const creationClient = newAssignment
    ? createAdminClient()
    : supabase;
  const draftId=newAssignment && formData.get("draftId");
  const rememberChoice=!draftId && newAssignment && formData.has("brandPreference");
  const { data: page, error } = await creationClient.rpc(draftId?"create_from_link_draft":rememberChoice?"create_with_brand_preference":newAssignment ? "create_branded_workspace_page" : "create_workspace_page", {
    p_mode: mode,
    p_url: destination,
    p_remember: formData.has("remember"),
    p_title: title,
    p_slug: baseSlug,
    p_description: description,
    ...(newAssignment ? {
      ...(rememberChoice?{p_remember_brand:formData.get("brandPreference")==="yes"}:{}),
      ...(draftId?{p_draft_id:draftId}:{}),
      p_owner_id: user.id,
      p_page_limit: Number.isFinite(limit) ? limit : null,
      p_brand: brandId || null,
      p_domain: validatedDomain ?? null,
      p_follow_primary: brandDomain === "primary",
    } : {}),
  });
  if (error?.code === "23505" && error.message?.startsWith("Branded path")) throw Error("This domain path is reserved. Choose another domain or use the standard address.");
  if (error?.code === "23505") throw new Error("This address is reserved. Choose another slug.");
  if (error) throw new Error(error.message);
  if (mode === "links") {
    const { data: snapshot, error: snapshotError } = await supabase.from("pages")
      .update({ content_layout: { ...page.content_layout, startingTemplate: startingId,
        startingBrand: { category: false, tagline: false, bio: false, address: false, hours: false,
          contactIds: ["WhatsApp Chat"], footerName: true, share: true } } })
      .eq("id", page.id).eq("user_id", user.id).eq("is_published", false)
      .select("id").single();
    if (snapshotError || !snapshot) throw Error("Draft created, but the starting template could not be saved. Open it from My Pages.");
  }
  revalidatePath("/dashboard/pages");
  return page;
}

export async function togglePublishAction(pageId: number, isPublished: boolean) {
  await requireFeature("pages");
  const user = await getCurrentUser();
  if (!user) throw new Error("Not authenticated");

  const supabase = await createClient();
  const { data: page, error } = await supabase
    .from("pages")
    .update({ is_published: isPublished, updated_at: new Date().toISOString() })
    .eq("id", pageId)
    .eq("user_id", user.id)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!page) throw new Error("Page not found or you do not have permission to change it.");
  revalidatePath("/dashboard/pages");
  revalidatePath(`/dashboard/pages/${pageId}`);
}

/**
 * Mirrors Laravel's PATCH /dashboard/page/{id}/status toggle used by
 * my-pages.blade.php's per-row switch. Enforces the same plan-limit gate
 * as activate-all below: flipping a page to "active" while a user is
 * already at (or over) their active-page limit is rejected, mirroring
 * PageController@updateStatus's subscription check.
 */
export async function togglePageStatusAction(pageId: number, status: "active" | "inactive") {
  await requireFeature("pages");
  const user = await getCurrentUser();
  if (!user) throw new Error("Not authenticated");

  const supabase = await createClient();

  if (status === "active") {
    const { limit, activeCount } = await getPlanUsage(user.id, user.bypass_subscription ?? false);
    if (limit === 0) throw new Error("No active subscription — activate a plan to enable pages.");
    if (activeCount >= limit) throw new Error(`You've reached your plan limit of ${limit} active pages.`);
  }

  const { error } = await supabase
    .from("pages")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", pageId)
    .eq("user_id", user.id);

  if (error) throw new Error(error.message);
  revalidatePath("/dashboard/pages");
  revalidatePath("/dashboard");
  return { status };
}

/** Activates the user's most recent pages up to their plan's active-page
 * limit, mirroring PageController@activateAll (activates newest first,
 * skips once the limit is hit). No-op (all inactive) when bypass or
 * plan limit is 0. */
export async function activateAllPagesAction(selectedIds?: number[]) {
  await requireFeature("pages");
  const user = await getCurrentUser();
  if (!user) throw new Error("Not authenticated");

  const supabase = await createClient();
  const { limit } = await getPlanUsage(user.id, user.bypass_subscription ?? false);

  if (limit === 0) {
    throw new Error("No active subscription — activate a plan first.");
  }

  const { data: pages,error:listError } = await supabase
    .from("pages")
    .select("id,workspace,status")
    .eq("user_id", user.id)
    .is("deleted_at", null)
    .order("id", { ascending: false });

  if (listError) throw Error("Could not check available pages.");
  const activeCount = pages.filter(p=>p.status === "active").length;
  const slots=Math.max(0,limit-activeCount);
  const candidates=pages.filter(p=>p.status!=="active" && p.workspace!=="store" && (!selectedIds?.length || selectedIds.includes(p.id))).slice(0,slots);
  if(candidates.length){
    const {error}=await supabase.from("pages").update({status:"active",updated_at:new Date().toISOString()})
      .eq("user_id",user.id).in("id",candidates.map(p=>p.id));
    if(error) throw Error(error.message);
  }

  revalidatePath("/dashboard/pages");
  revalidatePath("/dashboard");
}

/** Deactivates every page for the user, mirroring PageController@deactivateAll. */
export async function deactivateAllPagesAction(selectedIds?: number[]) {
  await requireFeature("pages");
  const user = await getCurrentUser();
  if (!user) throw new Error("Not authenticated");

  const supabase = await createClient();
  const update = supabase.from("pages")
    .update({ status: "inactive", updated_at: new Date().toISOString() })
    .eq("user_id", user.id).is("deleted_at", null);
  const { error } = selectedIds?.length
    ? await update.in("id", selectedIds)
    : await update.or("workspace.is.null,workspace.neq.store");

  if (error) throw new Error(error.message);
  revalidatePath("/dashboard/pages");
  revalidatePath("/dashboard");
}

export async function savePageTablePreferences(hiddenColumns: string[]) {
  const user = await getCurrentUser();
  if (!user) throw new Error("Not authenticated");
  const allowed = new Set(["number", "title", "content", "products", "clicks", "links", "status", "brand", "domain", "url", "preview", "edit", "qr"]);
  const hidden = [...new Set(hiddenColumns.filter(column => allowed.has(column)))];
  const { error } = await createAdminClient().from("page_table_preferences").upsert({
    user_id: user.id,
    hidden_columns: hidden,
    updated_at: new Date().toISOString(),
  }, { onConflict: "user_id" });
  if (error?.code === "PGRST205" || error?.code === "42P01") {
    (await cookies()).set("page-columns-" + user.id, hidden.join("."), {
      path: "/dashboard/pages", httpOnly: true, sameSite: "lax", maxAge: 31536000,
    });
    return;
  }
  if (error) throw new Error("Could not save column preferences.");
}

/** Shared active-page-count / plan-limit lookup used by the toggle and
 * bulk-activate actions above, and by the dashboard sidebar usage card. */
export async function getPlanUsage(userId: number, bypassSubscription: boolean) {
  const supabase = await createClient();

  const [{ count: activeCount, error: countError }, subscription] = await Promise.all([
    supabase
      .from("pages")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("status", "active")
      .is("deleted_at", null),
    activeSubscription(userId),
  ]);
  if (countError) throw new Error("Could not check page usage.");
  if (!subscription?.plan) {
    return { activeCount: activeCount ?? 0, limit: Infinity, planName: null as string | null };
  }

  if(!subscription?.plan){
    const {freeLimit}=await import("./public-page");
    const free=await freeLimit();
    if(free>0)return {activeCount:activeCount??0,limit:free,planName:"Free"};
  }
  const { getPlanConfig } = await import("./subscription-plans");
  const PLAN_CONFIG = await getPlanConfig(subscription?.plan);
  const planConfig = PLAN_CONFIG[subscription.plan];
  return { activeCount: activeCount ?? 0, limit: planConfig?.pages ?? 0, planName: planConfig?.name ?? null };
}
