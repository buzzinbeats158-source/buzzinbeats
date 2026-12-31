import countryToCurrency from "country-to-currency";
import { headers } from "next/headers";
import { assignedBrand } from "@/lib/data/brand-profiles";
import ProductForm from "@/components/ProductForm";
import LinkHealth from "@/components/LinkHealth";
import {publishingDomain} from "@/components/PublishingDomain";
import { savedProducts } from "@/lib/saved-products";
import {templateLibrary} from "@/lib/data/templates";
import { createHash } from "node:crypto";
import {selectable, templatePreferences} from "@/lib/templates";
import Link from "next/link";
import { getOwner } from "@/lib/data/admin";
import { canUseModule } from "@/lib/data/modules";
import { builderChrome } from "@/components/BuilderChrome";
import { loadPageOwner, loadBranding } from "@/lib/data/public-page";
import { activeSubscription } from "@/lib/data/features";
import { getPlanConfig, landingPermissions } from "@/lib/data/subscription-plans";
import { customerFeatures, requireFeature } from "@/lib/data/features";
import { revalidatePath } from "next/cache";
import { catalogue } from "@/lib/data/catalogue";
import { notFound, redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { initial, validate, type Design } from "@/lib/builder";
import { hasActiveSubscription, freePageAllowed } from "@/lib/data/public-page";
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
import DirectLinkSettings from "@/components/DirectLinkSettings";
import { listingUrl } from "@/lib/listing-url";
import PageHeaderCard from "@/components/PageHeaderCard";
import PageContentManager from "@/components/PageContentManager";
import { publicPageUrl } from "@/lib/public-page-url";
import {landingBrand,pageBrand,publicBrand, readBrand, templateBrand} from "@/lib/brand"

async function readSnapshot(db: ReturnType<typeof createAdminClient>, ownerId: number, pageId: number) {
  const results = await Promise.all(
    ["products", "redirect_links", "digital_products"].map(async (table, i) => {
      async function query(includeIcon: boolean) {
        let q = db
          .from(table)
          .select(
            [
              "id,title,description,image_path,show_price,starting_price,currency_symbol,action_text,store_platform,link,created_at",
              "id,title,description,image_path,button_text,open_in_new_tab,destination_url,created_at" + (includeIcon ? ",icon_name" : ""),
              "id,title,price,currency_code,description,cover_image_path,currency_symbol,delivery_note,created_at",
            ][i],
          )
          .eq("page_id", pageId)
          .eq("user_id", ownerId)
          .order("serial_number");
        if (i) q = q.is("deleted_at", null).eq("status", "active");
        return q;
      }
      const result = await query(i === 1);
      // Older installations predate the optional redirect icon column.
      if (i === 1 && result.error?.code === "42703" && result.error.message.includes("icon_name")) {
        return query(false);
      }
      return result;
    }),
  );
  if (results.some((r) => r.error)) throw Error("Could not read content");
  return results.map(
    (r) => (r.data ?? []) as unknown as { id: number }[],
  );
}

function draftHash(layout: Design) {
  const json = JSON.stringify(layout, (_, value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));
  });
  return createHash("sha256").update(json).digest("hex");
}

export default async function PageDetailsPage({
  params,
  searchParams,
}: {
  searchParams: Promise<{ product?: string; preview?: string; studio?:string; qr?:string }>;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const pageId = Number(id);
  const [features, user] = await Promise.all([customerFeatures(), getCurrentUser()]);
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
  const store = page.workspace === "store";
  if (!await canUseModule(store ? "store":"links")) redirect("/dashboard");
  const flags = {
    ...features,
    products: !store && features.products,
    redirects: !store && features.redirects,
    digital: store && features.digital,
    amazon: !store && process.env.NODE_ENV === "development" && !!(await getOwner()),
  };
  const [account, entitlement] = await Promise.all([
    loadPageOwner(user.id), activeSubscription(user.id),
  ]);
  if (!account) notFound();
  const [
    profile, planConfig, publicAccess, templateOptions, inventory,
    { data: state, error: stateError }, { data: library },
    { data: products }, { data: redirectLinks }, { data: digitalProducts },
    { data: countries }, { data: userStores },
  ] = await Promise.all([
    loadBranding(account),
    getPlanConfig(entitlement?.plan),
    account.bypass_subscription === true || hasActiveSubscription(user.id).then(active => active || (!store && freePageAllowed(user.id,pageId))),
    page.workspace === "links" ? templateLibrary() : [],
    store && flags.digital ? catalogue(user.id) : [],
    createAdminClient().from("page_builder_state")
      .select("draft")
      .eq("page_id", pageId)
      .maybeSingle(),
    flags.products
      ? supabase
          .from("products")
          .select(
            "id,master_id,title,description,starting_price,show_price,primary_country_id,primary_country_name,currency_code,currency_symbol,image_path,health_status,link,action_text,store_platform",
          )
          .eq("user_id", user.id)
          .neq("page_id", pageId)
          .order("created_at", { ascending: false })
      : { data: [] },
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
  const countryCode = ((await headers()).get("x-vercel-ip-country") ?? "").toUpperCase();
  const regionalCurrency = countryToCurrency[countryCode as keyof typeof countryToCurrency];
  const region = regionalCurrency ? countryCode : "IN";
  const country = countries?.find((entry) => entry.code === region);
  const currencyCode = country?.currency_code ?? regionalCurrency ?? "INR";
  const defaultCountry = {
    id: country?.id ?? null,
    code: region,
    name: country?.name ?? new Intl.DisplayNames(["en"], { type: "region" }).of(region) ?? region,
    currency_code: currencyCode,
    currency_symbol: country?.currency_symbol ?? new Intl.NumberFormat("en", {
      style: "currency",
      currency: currencyCode,
      currencyDisplay: "narrowSymbol",
    }).formatToParts(0).find((part) => part.type === "currency")?.value ?? currencyCode,
  };
  const {showProfile: allowed, showSocial, showContacts} = landingPermissions(planConfig, entitlement?.plan, account.bypass_subscription);
  const visibleSocial = showSocial ? profile.socialLinks : [];
  const inheritedBrand = await assignedBrand(page);
  if (inheritedBrand && !showSocial) inheritedBrand.social = [];
  const eligibleBrand = inheritedBrand ? publicBrand(inheritedBrand, allowed, page.public_username)
    : pageBrand(account, visibleSocial, allowed, page.public_username);
  const brand = page.workspace === "links" ? landingBrand(eligibleBrand) : eligibleBrand;
  const { logo, cover, name, category, tagline, bio } = inheritedBrand ?? readBrand(account, profile.socialLinks);
  if (!showContacts) {
    for (const key of ["phone","email","whatsapp","website","maps"] as const) delete brand[key];
  }
  const brandingOwner = inheritedBrand ? {
    ...account, ...inheritedBrand.legacy,
    services_text: inheritedBrand.enabled ? inheritedBrand.services ?? null : null,
  } : account;
  const brandSections = inheritedBrand?.legacy?.sections ?? profile.landingSections;
  const modernBranding = inheritedBrand ? !inheritedBrand.legacy : !!account.brand_settings;
  const chrome = builderChrome({ owner: brandingOwner, landingSections: brandSections,
    socialLinks: brand.social, showProfile: allowed, showContacts,
  });


  const standardUrl = publicPageUrl(page);
  const {url:publicUrl,selector}=store?{url:standardUrl,selector:null}:await publishingDomain(pageId,standardUrl,page.slug);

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

  if (stateError)
    throw Error("Apply the page builder migration before opening this editor");
  const groups = [
    normalizedProducts,
    normalizedRedirectLinks,
    normalizedDigitalProducts,
  ];
  const legacyLayout = page.content_layout?.mode ? page.content_layout : null;
  const defaultDesign = initial(page.title, page.description, groups, legacyLayout);

  if (page.workspace === "links" && page.content_layout?.startingBrand) defaultDesign.brand = page.content_layout.startingBrand;
  const pro = entitlement?.plan==="pro";
  if (page.content_layout?.startingTemplate && !page.is_published && flags.layouts) {
    defaultDesign.template = templateOptions.find(x => x.id === page.content_layout.startingTemplate && selectable(x, pro))?.id
      ?? templateOptions.find(x => x.primary && selectable(x, pro))?.id;
  } else if (!page.content_layout && !page.is_published && flags.layouts) {
    defaultDesign.template = templateOptions.find(x=>x.primary && selectable(x,pro))?.id;
  }
  const base: Design =
    state?.draft ??
    page.content_layout?.design ??
    defaultDesign;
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

  async function saveLayout(input: Design, publish = false, freeze = false) {
    "use server";
    await requireFeature("pages");
    const owner = await getCurrentUser();
    if (!owner || owner.id !== user!.id) throw Error("Access denied");
    validate(input);
    const permissions = await customerFeatures();
    if (input.template && input.template !== (state?.draft?.template ?? page.content_layout?.design?.template)) {
      const item = (await templateLibrary()).find(x=>x.id===input.template);
      if (page.workspace!=="links" || !permissions.layouts || !item ||
          !selectable(item,(await activeSubscription(owner.id))?.plan==="pro"))
        throw Error("This template is unavailable for your page.");
    }
    if (input.landingLayout && !permissions.layouts && input.landingLayout !== design.landingLayout) {
      throw Error("Page templates are unavailable on your current plan.");
    }
    if (input.catalogue !== undefined) {
      if (!store || !permissions.digital || !Array.isArray(input.catalogue) || input.catalogue.length>200 ||
        input.catalogue.some(id=>typeof id!=="string" || !/^[0-9a-f-]{36}$/.test(id)) ||
        new Set(input.catalogue).size!==input.catalogue.length) throw Error("Invalid catalogue selection");
      if ((await catalogue(owner.id,input.catalogue)).length!==input.catalogue.length) throw Error("Refresh your catalogue selection");
    }
    const locked = [
      !permissions.products || store,
      !permissions.redirects || store,
      !permissions.digital || !store,
    ];
    for (const b of input.blocks) {
      if (page.workspace && b.refs.some(ref => store ? !/^2-[0-9]+$/.test(ref) : !/^[01]-[0-9]+$/.test(ref)))
        throw Error("Invalid workspace reference");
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
      known: [...new Set([...known, ...(input.known ?? []), ...input.blocks.flatMap((b) => b.refs)])],
    };
    if (!freeze) {
      const { error } = await db
        .from("page_builder_state")
        .upsert({ page_id: pageId, draft });
      if (error) throw Error("Save failed");
    }
    if (publish !== true) return;
    const records = await readSnapshot(db, owner.id, pageId);
    const keys = records.flatMap((rows, i) =>
      rows.map((row) => i + "-" + row.id),
    );
    const visible = new Set(
      input.blocks.filter((b) => !b.hidden).flatMap((b) => b.refs.filter(ref => !b.hiddenRefs?.includes(ref))),
    );
    {
      const content_layout = {
        ...(store ? {catalogue:input.catalogue??[]} : {}),
        mode: "Vertical",
        wide: [],
        compact: [],
        order: [...visible],
        hidden: keys.filter((k) => !visible.has(k)),
        known: draft.known,
        publishedHash: draftHash(draft),
        design: {
          ...input,
          ...(input.template ? { brand: templatePreferences(input) } : {}),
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
      revalidatePath(new URL(standardUrl).pathname);
    }
  }

  async function freezeLegacy() {
    "use server";
    if (!page.is_published || page.content_layout?.design) return;
    await requireFeature("pages");
    const owner = await getCurrentUser();
    if (owner?.id !== user!.id) throw Error("Access denied");
    const db = createAdminClient();
    const { data } = await db
      .from("pages")
      .select("content_layout, is_published")
      .eq("id", pageId)
      .eq("user_id", owner.id)
      .single();
    if (!data) throw Error("Could not read the published page.");
    if (!data.is_published || data.content_layout?.design || data.content_layout?.legacyRecords) return;
    if (page.workspace === "links") {
      const legacyRecords = await readSnapshot(db, owner.id, pageId);
      let write = db.from("pages")
        .update({ content_layout: { ...data.content_layout, legacyRecords } })
        .eq("id", pageId)
        .eq("user_id", owner.id)
        .eq("is_published", true)
        .is("deleted_at", null);
      write = data.content_layout === null
        ? write.is("content_layout", null)
        : write.eq("content_layout", JSON.stringify(data.content_layout));
      const { data: savedSnapshot, error } = await write.select("id").maybeSingle();
      if (error || !savedSnapshot) throw Error("The published page changed. Refresh before editing content.");
      return;
    }
    await saveLayout(
      initial(page.title, page.description, groups, legacyLayout),
      true,
      true,
    );
  }
  async function createProduct(formData: FormData) {
    "use server";
    await freezeLegacy();
    formData.set("page_id",String(pageId));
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
    formData.set("page_id",String(pageId));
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
    formData.set("page_id",String(pageId));
    await createDigitalProductAction(formData);
  }
  async function updateDigitalProduct(formData: FormData) {
    "use server";
    await freezeLegacy();
    await updateDigitalProductAction(formData);
  }

  if (page.workspace === "direct") {
    const target = redirectLinks?.[0];
    const targetId = target?.id;

    async function renameLink(formData: FormData) {
      "use server";
      await requireFeature("create");
      const owner = await getCurrentUser();
      if (!owner || owner.id !== user!.id) throw Error("Access denied");
      const title = String(formData.get("title") ?? "").trim();
      if (!title || title.length > 50) throw Error("Enter a link name of up to 50 characters.");

      const db = await createClient();
      const { error } = await db.from("pages")
        .update({ title, updated_at: new Date().toISOString() })
        .eq("id", pageId)
        .eq("user_id", owner.id)
        .eq("workspace", "direct")
        .is("deleted_at", null)
        .select("id")
        .single();
      if (error) throw Error("Could not rename this link.");
      revalidatePath(`/dashboard/pages/${pageId}`);
      revalidatePath("/dashboard/pages");
      revalidatePath("/dashboard/redirect-links");
    }

    async function editDestination(formData: FormData) {
      "use server";
      await requireFeature("redirects");
      const owner = await getCurrentUser();
      if (!owner || owner.id !== user!.id || targetId == null) throw Error("Access denied");
      let destination: string;
      try {
        destination = listingUrl(String(formData.get("destination_url") ?? "").trim()).href;
      } catch {
        throw Error("Enter a valid HTTP or HTTPS destination URL.");
      }

      const db = await createClient();
      const { error } = await db.from("redirect_links")
        .update({ destination_url: destination, updated_at: new Date().toISOString() })
        .eq("id", targetId)
        .eq("page_id", pageId)
        .eq("user_id", owner.id)
        .is("deleted_at", null)
        .select("id")
        .single();
      if (error) throw Error("Could not save the destination.");
      revalidatePath(`/dashboard/pages/${pageId}`);
      revalidatePath("/dashboard/redirect-links");
      revalidatePath(new URL(standardUrl).pathname);
    }

    return (
      <DirectLinkSettings
        pageId={pageId}
        title={page.title}
        pageNumber={page.page_number}
        published={page.is_published}
        publicUrl={publicUrl}
        destination={target?.destination_url}
        clicks={target?.clicks ?? 0}
        active={target?.status === "active"}
        domainSelector={selector}
        qrRetry={(await searchParams).qr === "retry"}
        renameAction={flags.create ? renameLink : undefined}
        destinationAction={target && flags.redirects ? editDestination : undefined}
      />
    );
  }
  const productId = Number((await searchParams).product);
  const editing = flags.products && normalizedProducts.find(row => Number(row.id) === productId);
  if (editing) {
    return <div className="mx-auto max-w-2xl space-y-4">
      <Link href={`/dashboard/pages/${pageId}`} className="font-bold text-primary">← {page.title}</Link>
      <h1 className="text-2xl font-bold">Edit product</h1>
      {flags.health && <LinkHealth status={editing.health_status} />}
      <ProductForm pageId={pageId} countries={countries ?? []} defaultCountry={defaultCountry}
        userStores={flags.store ? (userStores ?? []) : []}
        defaultShowPrice={user.show_price_pref ?? true} editing={editing}
        createAction={createProduct} updateAction={updateProduct} />
    </div>;
  }
  return (
    <PageContentManager
      inventory={inventory}
      studioReady={!!process.env.STUDIO_PROVIDER_URL?.startsWith("https://") && !!process.env.STUDIO_PROVIDER_TOKEN}
      startStudio={(await searchParams).studio==="1"}
      workspace={page.workspace}
      initialPreview={(await searchParams).preview === "1"}
      qrColor={page.qr_color}
      hasQrLogo={!!page.qr_logo_path}
      share={<>
        {selector}
        <PageHeaderCard
          flags={flags}
          page={{ ...page, is_published: true }}
          publicUrl={publicUrl}
        />
      </>}
      previewHeader={modernBranding ? null : chrome.header}
      previewSections={modernBranding ? chrome.services : chrome.sections}
      previewServices={chrome.services}
      previewFooter={chrome.footer}
      publicAccess={publicAccess}
      published={page.is_published}
      publicUrl={publicUrl}
      key={[flags.products, flags.redirects, flags.digital].join(":")}
      flags={flags}
      pageId={pageId}
      pageNumber={page.page_number}
      library={page.workspace === "links" ? savedProducts(library ?? [], products ?? []) : library ?? []}
      brand={brand} templateProfile={modernBranding ? brand : templateBrand(brand,brandingOwner,brandSections,allowed)}
      savedProfile={{ logo, cover, name, category, tagline, bio }}
      profileAllowed={allowed}
      modern={modernBranding}

      templateOptions={templateOptions} pro={pro}
      matchesPublication={!added.length && !!page.content_layout?.design &&
        (!state?.draft || page.content_layout.publishedHash === draftHash(state.draft))}
      initialLayout={design}
      freezeLegacy={freezeLegacy}
      saveLayout={saveLayout}

      countries={countries ?? []} defaultCountry={defaultCountry}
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
