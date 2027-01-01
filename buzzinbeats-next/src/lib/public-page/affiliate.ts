import { parseStringArray } from "./store-configs";

type ProductLinkSource = {
  store_platform: unknown;
  link: unknown;
};

/** True only when a product has a direct Amazon destination with a tag. */
export function hasTaggedAmazonLink(product: ProductLinkSource): boolean {
  const platforms = parseStringArray(product.store_platform);
  const links = parseStringArray(product.link);

  return links.some((rawUrl, index) => {
    const platform = (platforms[index] ?? "").trim().toLowerCase();
    if (platform !== "amazon") return false;

    try {
      const url = new URL(rawUrl);
      const host = url.hostname.toLowerCase();
      const isAmazonHost = /(^|\.)amazon\.[a-z]{2,3}(?:\.[a-z]{2})?$/.test(host);
      return url.protocol === "https:" && isAmazonHost && Boolean(url.searchParams.get("tag")?.trim());
    } catch {
      return false;
    }
  });
}

export function hasTaggedAmazonProduct(products: ProductLinkSource[]): boolean {
  return products.some(hasTaggedAmazonLink);
}
