import { builderChrome } from "@/components/BuilderChrome";
import { loadPageOwner, loadBranding } from "@/lib/data/public-page";
import { activeSubscription } from "@/lib/data/features";
import { getPlanConfig } from "@/lib/data/subscription-plans";
import { customerFeatures, requireFeature } from "@/lib/data/features";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { initial, validate, type Design } from "@/lib/builder";
import { hasActiveSubscription } from "@/lib/data/public-page";
import { getCurrentUser } from "@/lib/data/current-user";
import { createClient } from "@/lib/supabase/server";
import { createProductAction, updateProductAction } from "@/lib/data/products";
import {
  createRedirectLinkAction,
  updateRedirectLinkAction,
} from "@/lib/data/redirect-links";
import {
  createDigitalProductAction,
  updateDigitalProductAction,
} from "@/lib/data/digital-products";
import { normalizeDescriptionToHtml } from "@/lib/richtext";
import PageHeaderCard from "@/components/PageHeaderCard";
import PageContentManager from "@/components/PageContentManager";
import { publicPageUrl } from "@/lib/public-page-url";
import { SOCIAL_PLATFORMS, type SocialLinkRow } from "@/lib/public-page/social-platforms";

export default async function PageDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const pageId = Number(id);
  const flags = await customerFeatures();
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const supabase = await createClient();

  const { data: page } = await supabase
    .from("pages")
    .select("*")
    .eq("id", pageId)
    .eq("user_id", user!.id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!page) notFound();
  const account = await loadPageOwner(user.id);
  if (!account) notFound();
  const [profile, entitlement] = await Promise.all([loadBranding(account), activeSubscription(user.id)]);
  const planConfig = await getPlanConfig(entitlement?.plan);
  const chrome = builderChrome({owner:account,...profile,showProfile:planConfig[entitlement?.plan ?? "starter"]?.showProfile ?? true});
  const publicAccess = account?.bypass_subscription === true || await hasActiveSubscription(user.id);

  const [
    { data: products },
    { data: redirectLinks },
    { data: digitalProducts },
    { data: countries },
    { data: userStores },
  ] = await Promise.all([
    supabase
      .from("products")
      .select("*")
      .eq("page_id", pageId)
      .order("serial_number"),
    supabase
      .from("redirect_links")
      .select("*")
      .eq("page_id", pageId)
      .is("deleted_at", null)
      .order("serial_number"),
    supabase
      .from("digital_products")
      .select("*")
      .eq("page_id", pageId)
      .is("deleted_at", null)
      .order("serial_number"),
    supabase
      .from("countries")
      .select("id, name, code, currency_code, currency_symbol")
      .order("name"),
    supabase
      .from("user_stores")
      .select("name")
      .eq("user_id", user!.id)
      .eq("is_active", true),
  ]);

  const { data: library } = flags.products
    ? await supabase
        .from("products")
        .select(
          "id,title,description,starting_price,show_price,primary_country_id,image_path,link,store_platform",
        )
        .eq("user_id", user.id)
        .neq("page_id", pageId)
        .order("created_at", { ascending: false })
    : { data: [] };
  const { data: socialLinks } = await supabase
    .from("user_social_media")
    .select("id,platform,label,url,icon,is_enabled,sort_order")
    .eq("user_id", user.id)
    .order("sort_order");

  const publicUrl = publicPageUrl(page, process.env.NEXT_PUBLIC_SITE_URL ?? "");

  const normalizedProducts = (products ?? []).map((product) => ({
    ...product,
    description: normalizeDescriptionToHtml(product.description),
  }));
  const normalizedRedirectLinks = (redirectLinks ?? []).map((link) => ({
    ...link,
    description: normalizeDescriptionToHtml(link.description),
  }));
  const normalizedDigitalProducts = (digitalProducts ?? []).map((product) => ({
    id: product.id,
    title: product.title,
    price: product.price,
    created_at: product.created_at,
    currency_symbol: product.currency_symbol,
    delivery_note: product.delivery_note,
    original_file_name: product.original_file_name,
    cover_image_path: product.cover_image_path,
    status: product.status,
    description: normalizeDescriptionToHtml(product.description),
  }));

  const admin = createAdminClient();
  const { data: state, error: stateError } = await admin
    .from("page_builder_state")
    .select("draft")
    .eq("page_id", pageId)
    .maybeSingle();
  if (stateError)
    throw Error("Apply the page builder migration before opening this editor");
  const groups = [
    normalizedProducts,
    normalizedRedirectLinks,
    normalizedDigitalProducts,
  ];
  const base: Design =
    state?.draft ??
    page.content_layout?.design ??
    initial(page.title, page.description, groups, page.content_layout);
  const known = new Set<string>(
    state?.draft?.known ?? page.content_layout?.known ?? [],
  );
  for (const b of base.blocks) for (const key of b.refs) known.add(key);
  const added = initial(page.title, null, groups, null).blocks.filter(
    (b) => !known.has(b.id),
  );
  const design =
    state?.draft || page.content_layout?.design
      ? { ...base, blocks: [...base.blocks, ...added] }
      : base;

  async function freezeLegacy() {
    "use server";
    if (!page.is_published || page.content_layout?.design) return;
    const owner = await getCurrentUser();
    if (owner?.id !== user!.id) throw Error("Access denied");
    const db = createAdminClient();
    const { data } = await db
      .from("pages")
      .select("content_layout")
      .eq("id", pageId)
      .eq("user_id", owner.id)
      .single();
    if (data?.content_layout?.design) return;
    await saveLayout(
      initial(page.title, page.description, groups, page.content_layout),
      true,
      true,
    );
  }
  async function createProduct(formData: FormData) {
    "use server";
    await freezeLegacy();
    await createProductAction(formData);
    revalidatePath(`/dashboard/pages/${pageId}`);
  }
  async function updateProduct(formData: FormData) {
    "use server";
    await freezeLegacy();
    await updateProductAction(formData);
    revalidatePath(`/dashboard/pages/${pageId}`);
  }
  async function createRedirectLink(formData: FormData) {
    "use server";
    await freezeLegacy();
    await createRedirectLinkAction(formData);
  }
  async function updateRedirectLink(formData: FormData) {
    "use server";
    await freezeLegacy();
    await updateRedirectLinkAction(formData);
  }
  async function createDigitalProduct(formData: FormData) {
    "use server";
    await freezeLegacy();
    await createDigitalProductAction(formData);
  }
  async function updateDigitalProduct(formData: FormData) {
    "use server";
    await freezeLegacy();
    await updateDigitalProductAction(formData);
  }

  async function saveSocialLink(input: { platform: string; label: string; url: string; icon?: string }) {
    "use server";
    const owner = await getCurrentUser();
    if (!owner || owner.id !== user!.id) throw Error("Access denied");
    const platform = input.platform === "custom" ? "custom" : input.platform;
    const config = SOCIAL_PLATFORMS[platform];
    if (!config) throw Error("Choose a supported social platform");
    const label = input.label.trim().slice(0, 60);
    if (platform === "custom" && !label) throw Error("Enter a name for the custom link");
    let url: URL;
    try { url = new URL(input.url); } catch { throw Error("Enter a valid social profile URL"); }
    if (url.protocol !== "https:") throw Error("Social profile URLs must use HTTPS");
    const { data: existing } = await supabase.from("user_social_media")
      .select("id,platform,label,url,icon,is_enabled,sort_order")
      .eq("user_id", owner.id).eq("platform", platform).eq("url", url.href).maybeSingle();
    if (existing) {
      const { data, error } = await supabase.from("user_social_media")
        .update({ is_enabled: true }).eq("id", existing.id)
        .select("id,platform,label,url,icon,is_enabled,sort_order").single();
      if (error) throw Error(error.message);
      return data as SocialLinkRow & { is_enabled: boolean; sort_order: number };
    }
    const { data, error } = await supabase.from("user_social_media").insert({
      user_id: owner.id,
      platform,
      label: platform === "custom" ? label : null,
      url: url.href,
      icon: platform === "custom" && input.icon?.trim() ? input.icon.trim().slice(0, 40) : config.icon,
      is_enabled: true,
      sort_order: (socialLinks ?? []).length,
    }).select("id,platform,label,url,icon,is_enabled,sort_order").single();
    if (error) throw Error(error.message);
    revalidatePath(`/dashboard/pages/${pageId}`);
    return data as SocialLinkRow & { is_enabled: boolean; sort_order: number };
  }

  async function saveLayout(input: Design, publish = false, freeze = false) {
    "use server";
    await requireFeature("pages");
    const owner = await getCurrentUser();
    if (!owner || owner.id !== user!.id) throw Error("Access denied");
    validate(input);
    const permissions = await customerFeatures();
    const locked = [
      !permissions.products,
      !permissions.redirects,
      !permissions.digital,
    ];
    for (const b of input.blocks) {
      const type = b.kind === 3 ? 0 : b.kind;
      if (
        locked[type] &&
        !base.blocks.some((old) => JSON.stringify(old) === JSON.stringify(b))
      )
        throw Error("Content feature unavailable");
    }
    const db = createAdminClient();
    const { data: owned } = await db
      .from("pages")
      .select("id")
      .eq("id", pageId)
      .eq("user_id", owner.id)
      .is("deleted_at", null)
      .single();
    if (!owned) throw Error("Page unavailable");
    const draft = {
      ...input,
      known: [...new Set([...known, ...input.blocks.flatMap((b) => b.refs)])],
    };
    if (!freeze) {
      const { error } = await db
        .from("page_builder_state")
        .upsert({ page_id: pageId, draft });
      if (error) throw Error("Save failed");
    }
    if (publish !== true) return;
    const results = await Promise.all(
      ["products", "redirect_links", "digital_products"].map((table, i) => {
        let q = db
          .from(table)
          .select(
            [
              "id,title,description,image_path,show_price,starting_price,currency_symbol,store_platform,link",
              "id,title,description,image_path,button_text,open_in_new_tab,destination_url",
              "id,title,price,currency_code,description,cover_image_path,currency_symbol,delivery_note,created_at",
            ][i],
          )
          .eq("page_id", pageId)
          .eq("user_id", owner.id);
        if (i) q = q.is("deleted_at", null).eq("status", "active");
        return q;
      }),
    );
    if (results.some((r) => r.error)) throw Error("Could not read content");
    const records = results.map(
      (r) => (r.data ?? []) as unknown as { id: number }[],
    );
    const keys = records.flatMap((rows, i) =>
      rows.map((row) => i + "-" + row.id),
    );
    const visible = new Set(
      input.blocks.filter((b) => !b.hidden).flatMap((b) => b.refs),
    );
    {
      const content_layout = {
        mode: "Vertical",
        wide: [],
        compact: [],
        order: [...visible],
        hidden: keys.filter((k) => !visible.has(k)),
        known: draft.known,
        design: {
          ...input,
          known: undefined,
          blocks: input.blocks.filter((b) => !b.hidden),
        },
        records: records.map((rows, i) =>
          rows.filter((row) => visible.has(i + "-" + row.id)),
        ),
      };
      const { error } = await db
        .from("pages")
        .update({
          title: input.title,
          description: input.description,
          is_published: true,
          content_layout,
          updated_at: new Date().toISOString(),
        })
        .eq("id", pageId)
        .eq("user_id", owner.id)
        .is("deleted_at", null)
        .select("id")
        .single();
      if (error) throw Error("Publish failed");
      revalidatePath("/dashboard/pages");
    }
  }
  return (
    <PageContentManager
      share={
        <PageHeaderCard
          flags={flags}
          page={{ ...page, is_published: true }}
          publicUrl={publicUrl}
        />
      }
      previewHeader={chrome.header}
      previewSections={chrome.sections}
      previewFooter={chrome.footer}
      publicAccess={publicAccess}
      published={page.is_published}
      publicUrl={publicUrl}
      key={[flags.products, flags.redirects, flags.digital].join(":")}
      flags={flags}
      pageId={pageId}
      pageNumber={page.page_number}
      library={library ?? []}
      socialLinks={socialLinks ?? []}
      saveSocialLink={saveSocialLink}
      initialLayout={design}
      freezeLegacy={freezeLegacy}
      saveLayout={saveLayout}
      hasAmazonStoreId={!!user!.amazon_store_id}
      countries={countries ?? []}
      userStores={flags.store ? (userStores ?? []) : []}
      defaultShowPrice={user!.show_price_pref ?? true}
      products={flags.products ? normalizedProducts : []}
      redirectLinks={flags.redirects ? normalizedRedirectLinks : []}
      digitalProducts={flags.digital ? normalizedDigitalProducts : []}
      createProduct={createProduct}
      updateProduct={updateProduct}
      createRedirectLink={createRedirectLink}
      updateRedirectLink={updateRedirectLink}
      createDigitalProduct={createDigitalProduct}
      updateDigitalProduct={updateDigitalProduct}
    />
  );
}
