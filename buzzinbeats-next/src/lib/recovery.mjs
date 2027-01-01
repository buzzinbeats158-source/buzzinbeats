// Only the authorized adapter can attest identity. Never infer identity from a title.
export function proposals(original, response) {
  const base = new URL(original);
  if (!response?.source || !Array.isArray(response.items)) return [];
  const { source } = response;
  const ids = ["asin", "gtin", "ean", "upc", "brandModel", "brandProduct"];
  return response.items
    .slice(0, 8)
    .flatMap((item) => {
      try {
        const url = new URL(item.url);
        if (
          item.verified !== true ||
          item.available !== true ||
          url.protocol !== "https:" ||
          url.username ||
          url.password ||
          url.port ||
          url.hostname !== base.hostname
        )
          return [];
        const matches = ids.filter((k) => source[k] && item[k]);
        const exact =
          matches.length > 0 &&
          matches.every(
            (k) => typeof item[k] === "string" && item[k] === source[k],
          );
        const kind = exact
          ? item.canonical === true
            ? "repair"
            : "exact"
          : "similar";
        if (
          kind === "similar" &&
          (source.unavailable !== true ||
            !source.category ||
            source.category !== item.category)
        )
          return [];
        // The adapter must return an untagged URL, and attest that the original
        // query is portable. Copy it verbatim, including repeated or encoded keys.
        if (url.search || item.queryPortable !== true) return [];
        url.search = base.search;
        url.hash = base.hash;
        if (url.href === base.href || url.href.length > 4096) return [];
        const image = new URL(item.image);
        if (
          image.protocol !== "https:" ||
          image.username ||
          image.password ||
          typeof item.title !== "string" ||
          !item.title.trim()
        )
          return [];
        if (
          kind === "similar" &&
          (!Number.isFinite(item.price) ||
            item.price < 0 ||
            item.currency !== source.currency ||
            !item.currency ||
            typeof item.description !== "string")
        )
          return [];
        const score =
          ["brand", "specifications", "features"].filter(
            (k) => source[k] && source[k] === item[k],
          ).length +
          (Math.abs(item.price - source.price) <= source.price * 0.25 ? 1 : 0);
        return [
          {
            kind,
            url: url.href,
            title: item.title.slice(0, 50),
            image: image.href,
            description: String(item.description ?? "").slice(0, 200),
            price: item.price ?? null,
            currency: item.currency ?? "",
            score,
          },
        ];
      } catch {
        return [];
      }
    })
    .sort(
      (a, b) =>
        Number(a.kind === "similar") - Number(b.kind === "similar") ||
        b.score - a.score,
    );
}
export function supported(raw) {
  if (
    process.env.NEXT_PUBLIC_BB_STAGING === "yes" ||
    process.env.BB_ENV === "staging" ||
    process.env.VERCEL_GIT_COMMIT_REF === "staging"
  )
    return false;
  try {
    const host = new URL(raw).hostname;
    return (
      !!process.env.LINK_DISCOVERY_TOKEN &&
      process.env.LINK_DISCOVERY_URL?.startsWith("https://") &&
      !/(^|\.)(amazon\.|amzn\.|a\.co$)/i.test(host) &&
      process.env.LINK_DISCOVERY_HOSTS?.split(",").includes(host)
    );
  } catch {
    return false;
  }
}
export async function discover(original) {
  if (!supported(original)) return [];
  const url = new URL(original);
  const response = await fetch(process.env.LINK_DISCOVERY_URL, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    cache: "no-store",
    headers: {
      Authorization: "Bearer " + process.env.LINK_DISCOVERY_TOKEN,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ listing: url.origin + url.pathname }),
  });
  if (!response.ok) return [];
  return proposals(original, await response.json());
}
export function automatic(items, enabled, consent) {
  const repairs = items.filter((item) => item.kind === "repair");
  return enabled === 1 && consent === true && repairs.length === 1
    ? repairs[0]
    : null;
}
// Preserve existing affiliate keys on same-store manual edits without
// serializing the creator's new query (which may include signed bytes).
export function keepTracking(previous, next) {
  if (!previous || previous === next) return next;
  try {
    const a = new URL(previous),
      b = new URL(next);
    if (a.hostname !== b.hostname) return next;
    const extra = a.search
      .slice(1)
      .split("&")
      .filter((part) => {
        const key = part.split("=")[0];
        return (
          /^(tag|affiliate_id|affid|aff_id|partner_id|ascsubtag|utm_\w+)$/i.test(
            key,
          ) && !b.searchParams.has(key)
        );
      });
    if (!extra.length) return next;
    const hash = next.indexOf("#");
    const base = hash < 0 ? next : next.slice(0, hash);
    return (
      base +
      (b.search ? "&" : "?") +
      extra.join("&") +
      (hash < 0 ? "" : next.slice(hash))
    );
  } catch {
    return next;
  }
}
