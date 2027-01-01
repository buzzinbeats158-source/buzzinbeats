import MarketplaceTabs from "./MarketplaceTabs";
import { parseStringArray, storeConfigFor } from "@/lib/public-page/store-configs";
import { publicStorageUrl } from "@/lib/storage";
import { addVisibleDefaultBullets, normalizeDescriptionToHtml } from "@/lib/richtext-core";

type Product = {
  id: number;
  title: string;
  description: string | null;
  image_path: string | null;
  show_price: boolean | null;
  starting_price: number | string | null;
  currency_symbol: string | null;
  action_text?: string | null;
  store_platform: unknown;
  link: unknown;
};

export default function ProductClassicGrid({
  products,
  fillCell = false,
  renderActions,buttonLabel,showcaseLayout, marketplaceTabs,
}: {
  fillCell?: boolean;
  marketplaceTabs?: boolean;
  products: Product[];buttonLabel?:string;
  showcaseLayout?: import("@/lib/builder").ShowcaseLayout;
  /** Optional per-card corner overlay (edit/delete) — the dashboard preview passes this; the public page never does. */
  renderActions?: (product: Product) => React.ReactNode;
}) {
  if (products.length === 0) return null;

  const colCount = Math.max(1, Math.min(4, products.length));
  const maxStyle = colCount < 4 ? { maxWidth: `${colCount * 280 + (colCount - 1) * 32}px` } : undefined;
  const gridColsClass =
    { 1: "lg:grid-cols-1", 2: "lg:grid-cols-2", 3: "lg:grid-cols-3", 4: "lg:grid-cols-4" }[colCount] ?? "lg:grid-cols-4";

  return (
    <div className={fillCell ? "h-full w-full" : "mx-auto w-full"} style={showcaseLayout || fillCell ? undefined : maxStyle}>
      <div className={fillCell ? "grid h-full grid-cols-1" : `grid grid-cols-1 gap-6 sm:grid-cols-2 lg:gap-8 ${gridColsClass}`}>
        {products.map((product) => {
          const platforms = parseStringArray(product.store_platform);
          const links = parseStringArray(product.link);
          const imageUrl = publicStorageUrl(product.image_path);
          const price = product.starting_price !== null ? Number(product.starting_price) : null;
          const descriptionHtml = addVisibleDefaultBullets(normalizeDescriptionToHtml(product.description));

          const buttons = links.map((url, i) => {
            if (!url) return null;
            const storeName = platforms[i] || "Store";
            const conf = storeConfigFor(storeName);
            return (
              <a
                key={i}
                href={`/product/track/${product.id}/${i}`}
                target="_blank"
                rel="noopener noreferrer"
                style={{ backgroundColor: conf.color, color: conf.text }}
                className="flex w-full items-center justify-center gap-2 rounded-lg px-4 py-3 text-base font-bold shadow-md transition-all hover:brightness-110"
              >
                <span className="material-symbols-outlined text-xl">shopping_cart</span>
                 {product.action_text || [buttonLabel || "Buy on", storeName].join(" ")}
              </a>
            );
          }).filter(Boolean);

          return (
            <div
              key={product.id}
              data-showcase={showcaseLayout}
              className={showcaseLayout ? "showcase-card" : "group relative flex h-full flex-col rounded-[2rem] border border-primary/5 bg-white p-4 shadow-lg transition-all hover:-translate-y-2 hover:shadow-primary/20"}
            >
              {renderActions && <div className="absolute right-3 top-3 z-10 flex items-center gap-1">{renderActions(product)}</div>}
              <div className="showcase-image relative mb-6 flex aspect-square w-full items-center justify-center overflow-hidden rounded-2xl bg-slate-50 p-4">
                {imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={imageUrl}
                    alt={product.title}
                    className="h-full w-full object-contain transition-transform duration-500 group-hover:scale-110"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-slate-100 text-slate-300">
                    <span className="material-symbols-outlined text-6xl">image</span>
                  </div>
                )}
              </div>
              <div className="showcase-details flex flex-grow flex-col px-2 text-center">
                <h3 className="mb-2 text-xl font-bold text-slate-900">{product.title}</h3>
                {descriptionHtml && (
                  <div
                    className="showcase-description rt-content mb-4 flex-grow text-sm leading-snug text-slate-500"
                    dangerouslySetInnerHTML={{ __html: descriptionHtml }}
                  />
                )}
                {product.show_price && price !== null && (
                  <div className="builder-price mb-4 text-2xl font-black text-primary">
                    {product.currency_symbol ?? "$"}
                    {price.toFixed(2)}
                  </div>
                )}
                <div className="showcase-links flex flex-col gap-2">
                  {marketplaceTabs && links.filter(Boolean).length > 1
                    ? <MarketplaceTabs stores={links.flatMap((url, i) => url ? [platforms[i] || "Store"] : [])}>{buttons}</MarketplaceTabs>
                    : buttons}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
