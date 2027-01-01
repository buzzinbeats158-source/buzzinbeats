export const linksProductsPath = "/dashboard/links-products";

export type DashboardSearch = Record<string, string | string[] | undefined>;

export function linksProductsUrl(params: DashboardSearch = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value != null) for (const entry of [value].flat()) query.append(key, entry);
  }
  return linksProductsPath + (query.size ? "?" + query : "");
}

export function productHealthUrl(id: number | string) {
  return linksProductsUrl({ filter: "attention", product: String(id) });
}

export const redirectIcons = {
  open_in_new: "Default link",
  language: "Website",
  shopping_bag: "Shopping",
  play_circle: "Video",
  article: "Article",
  download: "Download",
  map: "Location",
} as const;
