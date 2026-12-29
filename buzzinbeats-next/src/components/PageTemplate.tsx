/* eslint-disable @next/next/no-img-element */
import { FiPhone, FiMail, FiGlobe, FiMapPin } from "react-icons/fi";
import { FaWhatsapp } from "react-icons/fa6";
import Link from "next/link";
import type { Design, Block } from "@/lib/builder";
import { actions, type Brand } from "@/lib/brand";
import { templatePreferences, type Template } from "@/lib/templates";
import {
  socialLinkLabel,
  socialLinkIcon,
} from "@/lib/public-page/social-platforms";
import { parseStringArray } from "@/lib/public-page/store-configs";
import { publicStorageUrl } from "@/lib/storage";
import { normalizeDescriptionToHtml } from "@/lib/richtext-core";
import type ProductClassicGrid from "./ProductClassicGrid";
import type RedirectLinkSection from "./RedirectLinkSection";
import SocialIcon from "./SocialIcon";
import "./templates.css";

type Product = React.ComponentProps<
  typeof ProductClassicGrid
>["products"][number];
type External = React.ComponentProps<
  typeof RedirectLinkSection
>["items"][number];
type Node = React.ReactNode;
export interface TemplateData {
  d: Design;
  brand?: Brand;
  products: Product[];
  links: External[];
  share?: Node;
  children?: Node;
  extra?: (block: Block) => Node;
}
const contactIcons: Record<string, React.ElementType> = {
  call: FiPhone,
  mail: FiMail,
  language: FiGlobe,
  map: FiMapPin,
  chat: FaWhatsapp,
};
function identityLinks({ d, brand: b }: Pick<TemplateData, "d" | "brand">) {
  const p = d.brand ?? {};
  const social =
    p.social !== false &&
    b?.social.filter((x) => !p.ids || p.ids.includes(x.id));
  const contacts =
    (b &&
      p.contact !== false &&
      actions(b).filter(
        ([label, url]) =>
          (!p.contactIds || p.contactIds.includes(String(label))) &&
          !(social && social.some((x) => x.url === url)),
      )) ||
    [];
  return { social, contacts };
}

function Header({ d, brand: b }: TemplateData) {
  const p = d.brand ?? {};
  const name = p.name !== false && b?.name;
  const logo =
    p.logo !== false && (p.imageSource === "profile" ? b?.photo : b?.logo);
  const { social } = identityLinks({ d, brand: b });
  const networks =
    social && social.length > 0 ? (
      <nav className="pt-social pt-action-group" aria-label="Social media">
        {social.map((x) => (
          <a
            key={x.id}
            href={x.url}
            aria-label={socialLinkLabel(x)}
            title={socialLinkLabel(x)}
          >
            <span className="material-symbols-outlined">
              <SocialIcon platform={x.platform} fallback={socialLinkIcon(x)} />
            </span>
          </a>
        ))}
      </nav>
    ) : null;
  return (
    <header>
      <div className="pt-cover">
        {p.cover !== false && b?.cover && (
          <img src={b.cover} alt="" fetchPriority="high" />
        )}
      </div>
      <div className="pt-intro">
        {logo && <img className="pt-avatar" src={logo} alt={name || d.title} />}
        <div className="pt-copy">
          {p.category !== false && b?.category && <small>{b.category}</small>}
          <h1>{name || d.title}</h1>
          {name && name !== d.title && <strong>{d.title}</strong>}
          {p.tagline !== false && b?.tagline && <p>{b.tagline}</p>}
          {p.bio !== false && b?.bio && <p>{b.bio}</p>}
          {d.description && d.description !== b?.bio && <p>{d.description}</p>}
        </div>
      </div>
      {networks && <div className="pt-actions">{networks}</div>}
    </header>
  );
}
function Description({ text }: { text: string | null }) {
  return text ? (
    <div
      className="pt-details"
      dangerouslySetInnerHTML={{ __html: normalizeDescriptionToHtml(text) }}
    />
  ) : null;
}
function ProductCard({ item: x, b }: { item: Product; b: Block }) {
  const image =
    !b.noImage &&
    (x.image_path?.startsWith("/template-demo/")
      ? x.image_path
      : publicStorageUrl(x.image_path));
  const platforms = parseStringArray(x.store_platform);
  const destinations = parseStringArray(x.link);
  return (
    <article>
      {image && <img loading="lazy" src={image} alt={x.title} />}
      <div>
        <h3>{x.title}</h3>
        <Description text={x.description} />
        {x.show_price &&
          !b.noPrice &&
          x.starting_price != null &&
          String(x.starting_price).trim() &&
          Number.isFinite(+x.starting_price) && (
            <strong>
              {x.currency_symbol ?? "$"}
              {Number(x.starting_price).toFixed(2)}
            </strong>
          )}
        {destinations.map(
          (url, i) =>
            url && (
              <a
                className="pt-cta"
                key={i}
                target="_blank"
                rel="noopener noreferrer sponsored"
                href={`/product/track/${x.id}/${i}`}
              >
                {x.action_text || b.button || "View Product"}
                {destinations.length > 1 &&
                  platforms[i] &&
                  " · " + platforms[i]}{" "}
                ↗
              </a>
            ),
        )}
      </div>
    </article>
  );
}
function ExternalCard({ item: x, b }: { item: External; b: Block }) {
  const image = !b.noImage && publicStorageUrl(x.image_path);
  return (
    <div className="pt-link">
      {image ? (
        <img loading="lazy" alt="" src={image} />
      ) : (
        x.icon_name && (
          <span aria-hidden className="material-symbols-outlined">
            {x.icon_name}
          </span>
        )
      )}
      <div>
        <a
          href={`/redirect-link/track/${x.id}`}
          target={x.open_in_new_tab ? "_blank" : undefined}
          rel="noopener noreferrer"
        >
          {x.title}
        </a>
        <Description text={x.description} />
      </div>
      <span>{b.button || x.button_text} ↗</span>
    </div>
  );
}
type Parts = {
  intro: Node;
  products: Node;
  links: Node;
  extras: Node;
  footer: Node;
};
function Signature(p: Parts) {
  return (
    <>
      {p.intro}
      {p.extras}
      {p.products}
      {p.links}
      {p.footer}
    </>
  );
}
function Storefront(p: Parts) {
  return (
    <>
      {p.intro}
      {p.products}
      {p.links}
      {p.extras}
      {p.footer}
    </>
  );
}
function Spotlight(p: Parts) {
  return (
    <>
      {p.intro}
      {p.products}
      {p.extras}
      {p.links}
      {p.footer}
    </>
  );
}
function Monochrome(p: Parts) {
  return (
    <>
      {p.intro}
      {p.links}
      {p.products}
      {p.extras}
      {p.footer}
    </>
  );
}
function Editorial(p: Parts) {
  return (
    <>
      {p.intro}
      {p.extras}
      {p.products}
      {p.links}
      {p.footer}
    </>
  );
}
function Bento(p: Parts) {
  return (
    <div className="pt-board">
      {p.intro}
      {p.products}
      {p.links}
      {p.extras}
      {p.footer}
    </div>
  );
}
function Luxe(p: Parts) {
  return (
    <>
      {p.intro}
      {p.products}
      {p.extras}
      {p.links}
      {p.footer}
    </>
  );
}
function Vibrant(p: Parts) {
  return (
    <>
      {p.intro}
      {p.links}
      {p.products}
      {p.extras}
      {p.footer}
    </>
  );
}
function Compact(p: Parts) {
  return (
    <>
      {p.intro}
      {p.products}
      {p.links}
      {p.extras}
      {p.footer}
    </>
  );
}
function Horizon(p: Parts) {
  return (
    <>
      {p.intro}
      {p.extras}
      {p.products}
      {p.links}
      {p.footer}
    </>
  );
}
const views: Record<Template, React.ComponentType<Parts>> = {
  signature: Signature,
  storefront: Storefront,
  spotlight: Spotlight,
  monochrome: Monochrome,
  editorial: Editorial,
  bento: Bento,
  luxe: Luxe,
  vibrant: Vibrant,
  compact: Compact,
  horizon: Horizon,
};
export default function PageTemplate(data: TemplateData) {
  const { brand, extra, share } = data;
  const preferences = templatePreferences(data.d);
  const d = { ...data.d, brand: preferences };
  const { contacts } = identityLinks(data);
  const View = views[d.template ?? "signature"];
  const products = new Map(data.products.map((x) => ["0-" + x.id, x]));
  const links = new Map(data.links.map((x) => ["1-" + x.id, x]));
  const cards: Node[] = [],
    rows: Node[] = [],
    extras: Node[] = [];
  for (const b of d.blocks) {
    if (b.hidden) continue;
    if (![0, 1, 3].includes(b.kind)) {
      if (
        extra &&
        (b.kind < 7 || b.kind === 8 || b.kind === 9 || (b.kind === 7 && b.text))
      )
        extras.push(<div key={b.id}>{extra(b)}</div>);
      continue;
    }
    const list = b.kind === 1 ? rows : cards;
    const start = list.length;
    for (const ref of b.refs) {
      if (b.hiddenRefs?.includes(ref)) continue;
      const item = products.get(ref),
        link = links.get(ref),
        key = b.id + ":" + ref;
      if (item) list.push(<ProductCard key={key} item={item} b={b} />);
      if (link) list.push(<ExternalCard key={key} item={link} b={b} />);
    }
    if (list.length > start && b.title && !b.noTitle)
      list.splice(start, 0, <h2 key={b.id}>{b.title}</h2>);
  }
  return (
    <main
      data-cover={d.brand?.cover === false ? "none" : "default"}
      className="pt-root"
      data-template={d.template}
    >
      <div className="pt-body">
        <View
          intro={<Header {...data} d={d} />}
          products={
            cards.length > 0 && (
              <section aria-label="Products" className="pt-products">
                {cards}
              </section>
            )
          }
          links={
            rows.length > 0 && (
              <section aria-label="External links" className="pt-links">
                {rows}
              </section>
            )
          }
          extras={
            <>
              {data.children}
              {extras}
            </>
          }
          footer={
            <footer>
              {contacts.length > 0 && (
                <nav
                  className="pt-contact pt-action-group"
                  aria-label="Contact"
                >
                  {contacts.map(([label, url, icon]) => {
                    const Icon = contactIcons[String(icon)] ?? FiGlobe;
                    return (
                      <a
                        key={label}
                        href={url}
                        title={label}
                        aria-label={label}
                      >
                        <Icon aria-hidden="true" />
                        <span>{label}</span>
                      </a>
                    );
                  })}
                </nav>
              )}
              {d.brand?.name !== false && brand?.name && (
                <strong>{brand.name}</strong>
              )}
              {d.brand?.address !== false && brand?.address && (
                <p>{brand.address}</p>
              )}
              {d.brand?.hours !== false && brand?.hours && <p>{brand.hours}</p>}
              {cards.length > 0 && (
                <p className="pt-disclosure">
                  Affiliate disclosure · I may earn a commission from qualifying
                  purchases at no extra cost to you.
                </p>
              )}
              {share}
              {d.branding && <Link href="/">Powered by Buzzing Beat</Link>}
            </footer>
          }
        />
      </div>
    </main>
  );
}
