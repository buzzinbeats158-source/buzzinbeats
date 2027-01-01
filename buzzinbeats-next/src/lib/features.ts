import { linksProductsPath } from "./links-products";

export const features = {
  broadcast: ["Broadcast", "Schedule and publish social posts."],
  pages: ["My Pages", "Manage existing pages, edit content and download QR codes."],
  create: ["Create New Page", "Create pages and edit page details and QR styles."],
  products: ["Products", "Manage product links and prices."],
  redirects: ["Redirect Links", "Manage direct links in page content."],
  digital: ["Digital Products", "Manage downloadable products."],
  analytics: ["Analytics", "See performance reports and dashboard rankings."],
  store: ["Store", "Manage store connections."],
  health: ["Link Health", "Review broken product links."],
  layouts: ["Page Templates", "Choose a template for a landing page."],
  branding: ["Brands & Domains", "Manage public brand profiles and domains."],
  settings: ["Settings", "Manage affiliate settings and page recovery."],
  amazon: ["Amazon Import", "Import products by ASIN and configure the affiliate ID."],
} as const;

export type Feature = keyof typeof features;
export type Flags = Record<Feature, boolean>;
export const keys = Object.keys(features) as Feature[];

export function routeFeature(path: string): Feature | undefined {
  const routes: Record<string, Feature> = {
    "/dashboard/broadcast": "broadcast", "/api/broadcast": "broadcast",
    "/dashboard/pages/create": "create", "/dashboard/pages": "pages",
    "/dashboard/products": "products", "/dashboard/redirect-links": "redirects",
    "/dashboard/orders":"digital", "/dashboard/inventory":"digital", "/dashboard/digital-products": "digital", "/dashboard/analytics": "analytics",
    "/dashboard/store": "settings", "/dashboard/link-monitor": "health",
    "/dashboard/landing-layouts": "layouts", "/dashboard/settings": "settings",
    "/dashboard/brands": "branding", "/dashboard/domains": "branding",
    "/dashboard/brands-domains": "branding",
    "/profile/branding": "branding", "/profile/domains": "branding",
    "/profile/integrations": "settings", "/profile/notifications": "settings",
  };
  if (path === "/api/pages" || path === "/api/pages/qr-preview") return "create";
  if (/^\/api\/pages\/[^/]+\/products\/auto-add/.test(path)) return "amazon";
  if (path.startsWith("/api/pages/")) return "pages";
  const match = Object.keys(routes).find(prefix => path === prefix || path.startsWith(prefix + "/"));
  return match ? routes[match] : undefined;
}

export function visible(flags: Flags, path: string) {
  if (path === linksProductsPath || path.startsWith(linksProductsPath + "/")) {
    return flags.products || flags.redirects || flags.health;
  }
  const key = routeFeature(path);
  return !key || flags[key];
}
