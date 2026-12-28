import PageTemplate from "./PageTemplate";
import { initial } from "@/lib/builder";
import type { Metadata, Template } from "@/lib/templates";

function art(background: string, body: string) {
  return (
    "data:image/svg+xml," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400"><rect width="600" height="400" fill="${background}"/>${body}</svg>`,
    )
  );
}
const cover = art(
  "#f9cfa5",
  '<circle cx="380" cy="172" r="62" fill="#fff4cf"/><path fill="#df8566" d="M0 170L145 115 360 240 600 98V400H0"/><path fill="#205457" d="M0 80L270 268 600 175V400H0"/><path fill="#102f37" d="M0 200L350 330 600 190V400H0"/>',
);
const logo = art(
  "#143f45",
  '<text x="300" y="263" font-size="190" font-family="Georgia" fill="#ffdfb2" text-anchor="middle">FS</text>',
);
const products = [
  [
    "Field notebook",
    "#e8cbb3",
    '<g transform="rotate(-16 300 200)"><rect x="204" y="72" width="192" height="264" rx="10" fill="#734533"/><rect x="197" y="64" width="192" height="264" rx="10" fill="#154549"/><path stroke="#ddb87d" stroke-width="7" d="M355 64v264"/><circle cx="285" cy="173" r="26" fill="#dab67e"/></g>',
    "Linen cover • Dotted pages",
  ],
  [
    "Trail flask",
    "#cddbd3",
    '<rect x="255" y="52" width="90" height="80" rx="14" fill="#262d30"/><rect x="229" y="108" width="142" height="245" rx="36" fill="#ce6435"/>',
    "Steel • Twist cap",
  ],
  [
    "Pocket camera",
    "#f1d998",
    '<rect x="125" y="100" width="350" height="210" rx="28" fill="#264142"/><circle cx="317" cy="205" r="79" fill="#17282f" stroke="#ddd" stroke-width="12"/><circle cx="300" cy="180" r="26" fill="#50818b"/>',
    "Compact body • Wrist strap",
  ],
].map(([title, bg, shape, description], id) => ({
  id,
  title,
  description,
  image_path: art(bg, shape),
  link: ["https://example.org"],
  store_platform: [],
  show_price: false,
  starting_price: null,
  currency_symbol: null,
}));
const links = [
  {
    id: 1,
    title: "Weekend field guides",
    description: null,
    button_text: null,
    image_path: null,
    open_in_new_tab: false,
  },
];
export function TemplateDemo({ id }: { id: Template }) {
  return (
    <div inert>
      <PageTemplate
        d={{
          ...initial("My trail essentials", "", [products, links], null),
          template: id,
        }}
        brand={{
          enabled: true,
          hidden: [],
          social: [],
          cover,
          logo,
          name: "Field Studio",
          bio: "Notes and tools for days outdoors.",
        }}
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
