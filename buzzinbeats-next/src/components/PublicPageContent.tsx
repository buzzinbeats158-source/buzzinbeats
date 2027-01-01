import { headers } from "next/headers";
import { assignedBrand } from "@/lib/data/brand-profiles";
import { preferredPublicUrl, directDestination } from "@/lib/premium/public-destination";
import { publicPageUrl } from "@/lib/public-page-url";
import PublicLandingPageFooter, {CommissionNotice} from "@/components/PublicLandingPageFooter";
import { canUseModule } from "@/lib/data/modules";
import {landingBrand,pageBrand,publicBrand,templateBrand} from "@/lib/brand"
import {BrandStack} from "@/components/Brand"
import { builderChrome } from "@/components/BuilderChrome";
import StoreListings from "@/components/StoreListings";
import { catalogue } from "@/lib/data/catalogue";
import BuilderView from "@/components/BuilderView";
import { createAdminClient } from "@/lib/supabase/admin";
import { activeSubscription } from "@/lib/data/features";
import { getPlanConfig, landingPermissions } from "@/lib/data/subscription-plans";
import { redirect, notFound } from "next/navigation";
import { loadPublicPage } from "@/lib/data/public-page";
import SiteFooter from "@/components/SiteFooter";
import PublicPageHeader, {
  hasPersonalBranding,
} from "@/components/PublicPageHeader";
import {
  AboutSection,
  ContactSection,
  ServicesSection,
  SocialLinksSection,
} from "@/components/PublicBrandingSections";
import ProductClassicGrid from "@/components/ProductClassicGrid";
import RedirectLinkSection from "@/components/RedirectLinkSection";
import DigitalProductSection from "@/components/DigitalProductSection";
import { arrange, placement } from "@/lib/page-layout";
import AffiliateDisclosure from "@/components/AffiliateDisclosure";
import { hasTaggedAmazonProduct } from "@/lib/public-page/affiliate";


export type Props = {
  params: Promise<{ username: string; slug: string }>;
};

// Decode each encoded path segment once, preserving literal percent signs.
function pageAddress({ username, slug }: Awaited<Props["params"]>) {
  try {
    return { username: decodeURIComponent(username), slug: decodeURIComponent(slug) };
  } catch {
    notFound();
  }
}

export async function generateMetadata({ params }: Props) {
  const { username, slug } = pageAddress(await params);
  const { data } = await createAdminClient()
    .from("pages")
    .select("title,description,content_layout,user_id,brand_id,workspace")
    .eq("public_username", username)
    .eq("slug", slug)
    .eq("is_published", true)
    .eq("status", "active")
    .is("deleted_at", null)
    .maybeSingle();
  if (!data) return {};
  const d = data.content_layout?.design;
  const title = d?.seo || data.title,
    description = d?.summary || data.description;
  const {data:profile}=await createAdminClient().from("users").select("brand_settings,public_branding_enabled").eq("id",data.user_id).maybeSingle()
 const selected = await assignedBrand(data);
 const icon = selected ? selected.enabled && selected.favicon : profile?.public_branding_enabled && profile.brand_settings?.favicon
  return { title, description,...(icon&&/^https?:\/\//i.test(icon)?{icons:{icon}}:{}), openGraph: { title, description } };
}
export async function renderPublicPage({ params }: Props, brandedRequest: boolean) {
  const { username, slug } = pageAddress(await params);
  let preferred: string | null = null;
  const result = await loadPublicPage(username, slug, async page => {
    if (page.workspace === "direct") {
      const destination = await directDestination(page, (await headers()).get("user-agent"));
      if (!destination) notFound();
      redirect(destination);
    }
    preferred = await preferredPublicUrl(page);
    if (preferred && !brandedRequest) redirect(preferred);
  });

  if (result.kind === "not_found") notFound();

  if (result.kind === "draft")
    return (
      <main className="py-32 text-center text-3xl font-bold">Coming Soon</main>
    );
  if (result.kind === "inactive") {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-2 px-6 text-center">
        <h1 className="text-xl font-semibold">
          This page isn&apos;t available right now
        </h1>
      </main>
    );
  }

  if (result.kind === "subscription_required") {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-2 px-6 text-center">
        <h1 className="text-xl font-semibold">
          This creator&apos;s page is temporarily unavailable
        </h1>
        <p className="text-sm text-neutral-500">
          Their subscription needs to be renewed.
        </p>
      </main>
    );
  }

  const {
    owner,
    page,
    products,
    redirectLinks,
    digitalProducts,
    sections,
    socialLinks: userSocialLinks,
    landingSections: accountSections,
  } = result;
  if (page.workspace === "store" && !await canUseModule("store")) return <main className="p-12 text-center">Store temporarily unavailable</main>;
  const subscription = await activeSubscription(owner.id);
  const plans = await getPlanConfig(subscription?.plan);
  const plan = landingPermissions(plans, subscription?.plan, owner.bypass_subscription);
  const { showProfile } = plan;
  const socialLinks = plan.showSocial ? userSocialLinks : [];
  const selectedBrand = await assignedBrand(page);
  const landingSections = selectedBrand?.legacy?.sections ?? accountSections;
  if (selectedBrand && !plan.showSocial) selectedBrand.social = [];
  const eligibleBrand = selectedBrand ? publicBrand(selectedBrand, showProfile, username) :
    pageBrand(owner, socialLinks, showProfile, username);
  const brand = page.workspace === "links" ? landingBrand(eligibleBrand) : eligibleBrand;
  if (!plan.showContacts) {
    for (const key of ["phone", "email", "whatsapp", "website", "maps"] as const) delete brand[key];
  }
  const modern = selectedBrand ? !selectedBrand.legacy : !!owner.brand_settings;
  const linkPage = page.workspace === "links";
  const shareUrl = linkPage ? preferred ?? publicPageUrl(page) : null;
  const brandOwner = selectedBrand ? {
    ...owner,
    ...selectedBrand.legacy,
    services_text: selectedBrand.enabled ? selectedBrand.services ?? null : null,
  } : owner;
  const personalBranding = hasPersonalBranding(brandOwner);

  // content_page_sections holds at most one row per section_type (product /
  // redirect_link / digital_product), ordered by section_order — map each
  // to its already-fetched item list, matching the old Laravel page's
  // per-section item loading.
  const sectionRenderers: Record<string, () => React.ReactNode> = {
    product: () =>
      products.length > 0 ? <ProductClassicGrid products={products} /> : null,
    redirect_link: () => <RedirectLinkSection items={redirectLinks} />,
    digital_product: () => <DigitalProductSection items={digitalProducts} />,
  };
  const orderedSectionTypes =
    sections.length > 0
      ? sections.map((s) => s.section_type)
      : ["product", "redirect_link", "digital_product"];

  if (page.content_layout?.design) {
    const { design, records } = page.content_layout;
    const chrome = builderChrome({owner: brandOwner,socialLinks,landingSections,showProfile,showContacts: plan.showContacts});
    if (linkPage && design.template) return (
      <BuilderView linkPage shareUrl={shareUrl} d={design} groups={records} brand={design.branding ? (modern ? brand : templateBrand(brand, brandOwner, landingSections, showProfile)) : undefined} socialLinks={brand.social}>
        {design.branding && chrome.services}
      </BuilderView>
    );
    return (
      <>
        {(!page.workspace || design.branding) && !modern&&!design.brand&&chrome.header}
        <BuilderView linkPage={linkPage} shareUrl={shareUrl ?? undefined} d={design} groups={records} brand={(!page.workspace || design.branding) && (modern||design.brand)?brand:undefined} socialLinks={brand.social}>{(!page.workspace || design.branding) && (modern||design.brand?chrome.services:chrome.sections)}</BuilderView>
        {page.workspace==="store" && <StoreListings page={page.id} items={await catalogue(page.user_id,page.content_layout.catalogue??[])}/>}
        {!linkPage && <AffiliateDisclosure products={records[0]} />}
        {!linkPage && design.branding && chrome.footer}
      </>
    );
  }
  return (
    <div className={linkPage ? "bg-white" : "min-h-screen bg-white"}>
      {!modern&&showProfile && (
        <PublicPageHeader owner={brandOwner} socialLinks={brand.social} />
      )}

      <main className={linkPage ? "mx-auto max-w-7xl px-4 py-6" : "mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8"}>
        <header className="mb-20 text-center">
          <h1 className="mb-6 text-4xl font-black tracking-tight text-slate-900 lg:text-7xl">
            {page.title}
          </h1>
          {page.description && page.description.trim() !== "" && (
            <p className="mx-auto max-w-2xl text-lg font-medium leading-relaxed text-slate-500 lg:text-xl">
              {page.description}
            </p>
          )}
        </header>

        {!modern&&showProfile && (
          <AboutSection owner={brandOwner} landingSections={landingSections} />
        )}
        <SocialLinksSection
          socialLinks={modern ? [] : brand.social}
          landingSections={landingSections}
        />
        {modern&&<BrandStack brand={brand} kinds={linkPage ? [11,10,12,7,14] : undefined}/>}
        <ServicesSection owner={brandOwner} landingSections={landingSections} />
        {!modern && plan.showContacts && <ContactSection owner={brandOwner} landingSections={landingSections} />}

        {linkPage && products.length > 0 && <CommissionNotice/>}
        <div className={linkPage ? "space-y-4" : "mb-32 space-y-20"}>
          {page.content_layout?.mode ? (
            <div className={page.content_layout.mode === "Vertical"
              ? "grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
              : "grid grid-cols-2 gap-4"}>
              {arrange(
                [products, redirectLinks, digitalProducts],
                page.content_layout,
              )
                .filter(
                  (item) => !page.content_layout.hidden.includes(item.key),
                )
                .map(({ key, type, row }) => (
                  <div
                    key={key}
                    className={placement(page.content_layout, key)}
                  >
                    {type === 0 ? (
                      <ProductClassicGrid products={[row]} fillCell />
                    ) : type === 1 ? (
                      <RedirectLinkSection items={[row]} />
                    ) : (
                      <DigitalProductSection items={[row]} />
                    )}
                  </div>
                ))}
            </div>
          ) : (
            orderedSectionTypes.map((type) => (
              <div key={type}>{sectionRenderers[type]?.()}</div>
            ))
          )}
          {products.length === 0 &&
            redirectLinks.length === 0 &&
            digitalProducts.length === 0 && (
              <div className="rounded-[3rem] border border-dashed border-slate-200 bg-slate-50 py-20 text-center">
                <span className="material-symbols-outlined mb-4 text-6xl text-slate-300">
                  layers
                </span>
                <p className="text-lg font-bold text-slate-500">
                  Nothing shared here yet.
                </p>
              </div>
            )}
        </div>

        {linkPage ? <PublicLandingPageFooter title={page.title} url={shareUrl} brand={modern ? brand : undefined} affiliate={hasTaggedAmazonProduct(products)}/> : <AffiliateDisclosure products={products} />}
      </main>

      {!linkPage && !personalBranding && <SiteFooter />}
    </div>
  );
}
