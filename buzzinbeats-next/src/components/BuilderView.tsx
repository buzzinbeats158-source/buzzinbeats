import PublicLandingPageFooter, {CommissionNotice} from "./PublicLandingPageFooter";
import PageTemplate from "./PageTemplate"
import {templates} from "@/lib/templates"
import { LAYOUTS } from "@/lib/landing-layouts";
import { hasTaggedAmazonLink } from "@/lib/public-page/affiliate";
import LandingShare from "./LandingShare";
import { BrandStack, BrandPart } from "./Brand";
import type { Brand } from "@/lib/brand";
import "./visual.css";
import Link from "next/link";
import ProductClassicGrid from "./ProductClassicGrid";
import RedirectLinkSection from "./RedirectLinkSection";
import DigitalProductSection from "./DigitalProductSection";
import type { Design, Block } from "@/lib/builder";
import {
  socialLinkColor,
  socialLinkIcon,
  socialLinkLabel,
  type SocialLinkRow,
} from "@/lib/public-page/social-platforms";

type Product = React.ComponentProps<
  typeof ProductClassicGrid
>["products"][number];
type Redirect = React.ComponentProps<
  typeof RedirectLinkSection
>["items"][number];
type Digital = React.ComponentProps<
  typeof DigitalProductSection
>["items"][number];
type Row = Product | Redirect | Digital;
type RowWrapper = (block: Block, ref: string, node: React.ReactNode) => React.ReactNode;
function safe(url = "") {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" ? parsed.href : "";
  } catch {
    return "";
  }
}
function Content({
  b,
  rows,
  socialLinks,
  design,
  wrapRow,
}: {
  b: Block;
  design: Design;
  wrapRow?: RowWrapper;
  rows: Row[];
  socialLinks: SocialLinkRow[];
}) {
  const landing = (b.kind === 0 || b.kind === 3) && design.landingLayout;
  const url = safe(b.url);
  const platform = url.match(
    /^https:\/\/(?:www\.)?(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([\w-]+)/i,
  );
  return (
    <>
      {!b.noTitle && b.title && (
        <h3 style={{ fontSize: 24, fontWeight: 750 }}>{b.title}</h3>
      )}
      {b.kind === 4 && <p className="whitespace-pre-wrap">{b.text}</p>}
      {b.kind === 5 && url && (
        <a href={safe(b.text) || undefined}>
          {/* Creators host banners on arbitrary HTTPS domains. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            loading="lazy"
            className="w-full"
            src={url}
            alt={b.title || ""}
          />
        </a>
      )}
      {b.kind === 6 &&
        url &&
        (platform ? (
          <iframe
            title={b.title || "Video"}
            className="aspect-video w-full"
            src={"https://www.youtube-nocookie.com/embed/" + platform[1]}
            allowFullScreen
          />
        ) : (
          <video className="w-full" src={url} controls />
        ))}
      {b.kind === 7 && (
        <div className="flex flex-wrap gap-4">
          {(b.socialIds?.length
            ? socialLinks.filter((social) => b.socialIds?.includes(social.id))
            : b.text
                ?.split("\n")
                .filter(safe)
                .map((link, i) => ({
                  id: -i - 1,
                  platform: "custom",
                  label: link.split("/")[2],
                  url: link,
                  icon: "language",
                }))
          )?.map((social) => (
            <a
              key={social.id}
              href={safe(social.url) || undefined}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2"
              style={{ color: socialLinkColor(social) }}
            >
              <span className="material-symbols-outlined">
                {socialLinkIcon(social)}
              </span>
              <span>{socialLinkLabel(social)}</span>
            </a>
          ))}
        </div>
      )}
      {b.kind === 8 && (
        <a
          className="inline-block bg-green-700 px-5 py-3 text-white"
          href={
            "https://wa.me/" +
            b.url?.replace(/\D/g, "") +
            "?text=" +
            encodeURIComponent(b.text || "")
          }
        >
          {b.button || "WhatsApp"}
        </a>
      )}
      {b.kind === 9 && (
        <div style={{ paddingBlock: b.gap ?? 16 }}>
          <hr />
        </div>
      )}
      <div
        data-layout={landing ? undefined : b.layout}
        className={
          landing ? "landing-items" : "bb-items " +
          (b.layout === "Carousel"
            ? "flex snap-x gap-3 overflow-x-auto *:min-w-[80%]"
            : b.layout === "Grid"
              ? "grid grid-cols-[repeat(auto-fit,minmax(min(230px,100%),1fr))] gap-3"
              : "grid gap-3")
        }
      >
        {rows.map((row) => {
          const card = (
          <div
            key={row.id}
            className="min-w-0 [&_h2]:hidden [&_.grid]:!grid-cols-1 [&_section]:!my-0"
          >
            {b.kind === 1 && "button_text" in row ? (
              <RedirectLinkSection
                items={[b.button ? { ...row, button_text: b.button } : row]}
                showcaseLayout={design.showcaseLinks}
              />
            ) : b.kind === 2 && "price" in row ? (
              <DigitalProductSection items={[row]} />
            ) : "store_platform" in row ? (
              <ProductClassicGrid products={[row]} buttonLabel={b.button} marketplaceTabs={landing === "tabbed_marketplace"} showcaseLayout={landing ? "Classic Card" : design.showcaseLayout} />
            ) : null}
          </div>
          );
          const ref = (b.kind === 3 ? 0 : b.kind) + "-" + row.id;
          return wrapRow ? wrapRow(b, ref, card) : card;
        })}
      </div>
    </>
  );
}
export default function BuilderView({
  d,
  groups,
  wrap,
  wrapRow,
  children,
  brand,
  socialLinks = [],
  shareUrl,
  linkPage = false,
}: {
  d: Design;
  linkPage?: boolean;
  shareUrl?: string | null;
  groups: Row[][];
  wrapRow?: RowWrapper;
  wrap?: (id: string, node: React.ReactNode) => React.ReactNode;
  children?: React.ReactNode;
  brand?: Brand;
  socialLinks?: SocialLinkRow[];
}) {
  if (d.template && Object.hasOwn(templates,d.template)) {
    return <PageTemplate d={d} brand={brand} products={groups[0] as Product[]} links={groups[1] as Redirect[]}
      shareUrl={shareUrl}
      extra={b=><Content b={b} design={d} rows={[]} socialLinks={socialLinks}/>}>
      {children}
    </PageTemplate>
  }
  const preset = LAYOUTS.find(layout => layout.key === d.landingLayout);
  const share = preset && <LandingShare title={d.title} url={shareUrl} />;
  const stack = brand && linkPage ? <BrandStack brand={brand} design={d} kinds={[11,10,12,7,14]}/> : brand && <BrandStack brand={brand} design={d} kinds={preset?.top} />;
  const profile = preset && stack ? <div className="landing-profile">{stack}</div> : stack;
  const rows = new Map(
    groups.flatMap((g, i) => g.map((r) => [i + "-" + r.id, r] as const)),
  );
  const affiliate = linkPage && d.blocks.some(b=>!b.hidden && b.refs.some(ref=>{
    if (!ref.startsWith("0-") || b.hiddenRefs?.includes(ref)) return false;
    const row = rows.get(ref);
    return !!row && "store_platform" in row && hasTaggedAmazonLink(row);
  }));
  const frame = wrap ?? ((id, node) => <div key={id} className={(d.landingLayout || d.showcaseLayout) && d.blocks.some(b => b.id === id && b.kind === 0) ? "showcase-product-slot" : undefined}>{node}</div>);
  return (
    <div
      data-theme={d.theme}
      style={{
        background: d.background,
        color: d.ink,
        fontFamily:
          d.font === "system-ui" && brand?.font && brand.font !== "inherit"
            ? brand.font
            : d.font,
        minHeight: "100%",
        fontSize: d.fontSize,
        overflowWrap: "anywhere",
      }}
    >
      <main
        style={{ maxWidth: d.width, gap: d.gap }}
        className="showcase-page mx-auto grid grid-cols-1 p-5"
        data-landing={d.landingLayout}
        data-product-layout={d.showcaseLayout}
      >
        {frame(
          "Header",
          <header className="py-8 text-center">
            <h1 className="text-4xl font-black">{d.title}</h1>
            <p className="mt-3">{d.description}</p>
          </header>,
        )}
        {profile && (wrap ? frame("Profile", profile) : profile)}
        {!linkPage && preset?.share === "header" && share}
        {children}
        {affiliate && <CommissionNotice/>}
        {d.blocks.map((b) =>
          b.hidden || (linkPage && b.kind === 13) ||
          (b.refs.length > 0 && b.refs.every(ref => b.hiddenRefs?.includes(ref))) ||
          ((b.kind === 7 || b.kind >= 10) &&
            d.blocks.find((x) => x.kind === b.kind && !x.hidden) !== b)
            ? null
            : frame(
                b.id,
                <section
                  style={
                    {
                      color: b.color || d.ink,
                      borderRadius: b.radius ?? d.radius,
                      boxShadow: ["Shadow", "Raised"].includes(b.card || d.card)
                        ? "0 4px 16px #0002"
                        : undefined,
                      border:
                        (b.card || d.card) === "Outline"
                          ? "1px solid #9996"
                          : undefined,
                      padding: (b.card || d.card) === "Plain" ? 0 : 12,
                      "--ratio": b.ratio ?? d.imageRatio,
                      "--bb": b.accent || d.accent,
                      "--round": (d.buttonRadius ?? b.radius ?? d.radius) + "px",
                      "--showcase-radius": (b.radius ?? d.radius) + "px",
                      "--showcase-shadow": (b.card || d.card) === "Shadow" ? "0 4px 16px #0002" : "none",
                    } as React.CSSProperties
                  }
                  className={
                    brand && (b.kind >= 10 || (b.kind === 7 && !b.text))
                      ? "empty:hidden space-y-3"
                      : (b.noImage && !(d.landingLayout && (b.kind === 0 || b.kind === 3)) ? "bb-hide " : "") +
                        "space-y-3 [&_a]:!rounded-[var(--round)] [&_button]:!rounded-[var(--round)] [&_a.flex]:!bg-[var(--bb)] [&_a.bg-primary]:!bg-[var(--bb)] [&_button]:!bg-[var(--bb)] " +
                        (b.noImage && !(d.landingLayout && (b.kind === 0 || b.kind === 3)) ? "[&_img]:hidden " : "") +
                        (b.noPrice ? "[&_.builder-price]:hidden " : "")
                  }
                >
                  {brand &&
                  (b.kind >= 10 ||
                    (b.kind === 7 &&
                      (!b.text || b.socialIds?.length || d.brand?.ids))) ? (
                    <BrandPart
                      brand={brand}
                      design={d}
                      kind={b.kind}
                      prefs={{
                        ...d.brand,
                        ids:
                          d.brand?.ids ??
                          (b.socialIds?.length ? b.socialIds : undefined),
                      }}
                    />
                  ) : (
                    <Content
                      b={b}
                      design={d}
                      wrapRow={wrapRow}
                      socialLinks={d.brand?.social === false ? [] : socialLinks}
                      rows={b.refs
                        .filter(ref => !b.hiddenRefs?.includes(ref))
                        .map((k) => rows.get(k))
                        .filter((row): row is Row => !!row)}
                    />
                  )}
                </section>,
              ),
        )}
        {frame(
          "Footer",
          linkPage ? <PublicLandingPageFooter brand={brand} prefs={d.brand} title={d.title} url={shareUrl??null} affiliate={affiliate}/> :
          <footer className="py-6 text-center text-sm">
            {preset && brand && <BrandStack brand={brand} design={d} kinds={preset.bottom} />}
            {preset?.share === "footer" && share}
            {d.branding && (
              <Link href="/" style={{ color: d.accent }}>
                Powered by BuzzinBeats
              </Link>
            )}
          </footer>,
        )}
      </main>
    </div>
  );
}
