type Listing = { title: string; link: unknown };

// Imports get new row IDs. Preserve URL paths and affiliate query parameters.
export function productKey(row: Listing) {
  let links = row.link;
  if (typeof links === "string") {
    try {
      links = JSON.parse(links);
    } catch {
      /* Legacy single URL */
    }
  }
  const destinations = (Array.isArray(links) ? links : [links]).map((value) => {
    const raw = String(value).trim();
    try {
      return new URL(raw).href;
    } catch {
      return raw;
    }
  });
  return JSON.stringify([row.title.trim().toLowerCase(), destinations.sort()]);
}

export function savedProducts<T extends Listing>(
  library: T[],
  current: Listing[],
) {
  const seen = new Set(current.map(productKey));
  return library.filter((row) => {
    const key = productKey(row);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
