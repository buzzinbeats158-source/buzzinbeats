export type PublicPageAddress = {
  public_username: string;
  slug: string;
};

/** Use the page's saved address, never its owner's current display name. */
export function publicPagePath(page: PublicPageAddress) {
  if (typeof page.public_username !== "string" || !page.public_username || typeof page.slug !== "string" || !page.slug) {
    throw new Error(
      "This page's permanent address is missing. Check that the permanent URL database migration has been applied.",
    );
  }
  return `/${encodeURIComponent(page.public_username)}/${encodeURIComponent(page.slug)}`;
}

export function publicPageUrl(page: PublicPageAddress & { public_origin: string }) {
  const path = publicPagePath(page);
  if (!page.public_origin || !/^https:\/\/[a-z0-9.-]+$/.test(page.public_origin)) {
    throw new Error("This page's permanent address is missing or invalid.");
  }
  return page.public_origin + path;
}

/** The immutable platform origin hosts the stable QR resolver. */
export function permanentQrUrl(page: PublicPageAddress & { id: number | string; public_origin: string }) {
  const original = publicPageUrl(page);
  if (!/^\d+$/.test(String(page.id))) throw Error("Invalid page ID.");
  return new URL("/api/public-qr/" + page.id, original).href;
}

export function brandedHostname(domain: string) {
  return domain.includes(".") ? domain : domain + ".15bzz.com";
}

export function paidSubdomainUrl(label: string, path: string) {
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) {
    throw Error("Invalid brand name.");
  }
  return "https://" + label + ".15bzz.com/" + encodeURIComponent(path);
}
