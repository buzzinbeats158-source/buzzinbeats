import type { Brand } from "@/lib/brand";
import PageTemplate from "./PageTemplate";
import { initial } from "@/lib/builder";
import type { Metadata, Template } from "@/lib/templates";

const products = [
  ["Ceramic mug", "mug", "Matte white finish • Rounded handle"],
  [
    "Over-ear headphones",
    "headphones",
    "Padded ear cups • Adjustable headband",
  ],
  ["Minimal wristwatch", "watch", "Round dial • White strap"],
  ["Running shoe", "shoe", "Red mesh upper • Lace-up design"],
].map(([title, photo, description], id) => ({
  id,
  title,
  description,
  image_path: "/template-demo/" + photo + ".webp",
  link: ["https://example.org"],
  store_platform: [],
  show_price: false,
  starting_price: null,
  currency_symbol: null,
}));
const links = [
  {
    id: 1,
    title: "Read my gift guide",
    description: null,
    button_text: null,
    image_path: null,
    open_in_new_tab: false,
  },
];
export function TemplateDemo({ id, brand }: { id: Template; brand?: Brand }) {
  return (
    <div
      inert
      className={[
        brand?.name &&
          brand.primary &&
          "[&_.pt-copy_h1]:text-[color:var(--preview-name)]!",
        brand?.font &&
          brand.font !== "inherit" &&
          "[&_.pt-copy]:[font-family:var(--preview-font)]! [&_.pt-copy_h1]:[font-family:inherit]!",
        brand?.shape && "[&_.pt-avatar]:[border-radius:var(--preview-shape)]!",
      ]
        .filter(Boolean)
        .join(" ")}
      style={
        brand
          ? ({
              "--preview-name": brand.name ? brand.primary : undefined,
              "--preview-font": brand.font,
              "--preview-shape":
                brand.shape === "Circle"
                  ? "50%"
                  : brand.shape === "Square"
                    ? "0"
                    : "12px",
            } as React.CSSProperties)
          : undefined
      }
    >
      <PageTemplate
        d={{
          ...initial(
            "Discover Your Next Favourite",
            "My picks for home, work and weekends.",
            [products, links],
            null,
          ),
          template: id,
          brand: brand?.hidden.includes("cover") ? { cover: false } : undefined,
        }}
        brand={
          brand ?? {
            enabled: true,
            hidden: [],
            social: ["instagram", "youtube", "facebook", "linkedin"].map(
              (platform, id) => ({
                platform,
                id,
                url: "https://example.org",
                icon: null,
                label: null,
              }),
            ),
            category: "Creator tools",
            email: "support@buzzinbeats.com",
            website: "https://buzzinbeats.com",
            logo: "/images/logo.png",
            name: "BuzzinBeats",
            bio: "Create landing pages for your products and links.",
          }
        }
        products={products}
        links={links}
      />
    </div>
  );
}
export function TemplateThumbnail({ item }: { item: Metadata }) {
  return (
    <div className="pt-thumb" aria-hidden>
      {item.thumbnail ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={item.thumbnail} alt="" loading="lazy" />
      ) : (
        <div>
          <TemplateDemo id={item.id} />
        </div>
      )}
    </div>
  );
}
