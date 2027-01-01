const PLATFORM_ORIGIN = "https://buzzinbeats.invalid";

/** Return only customer pages that are safe to visit after authentication. */
export function safeReturnTo(value: unknown): string | null {
  if (typeof value !== "string" || !value || value.length > 2048) return null;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return null;
  const rawPath = value.split(/[?#]/, 1)[0];
  if (rawPath.includes("%") || /[\u0000-\u001f\u007f]/.test(value)) return null;

  let url: URL;
  try { url = new URL(value, PLATFORM_ORIGIN); } catch { return null; }
  if (url.origin !== PLATFORM_ORIGIN || url.hash) return null;
  if (!/^\/(?:dashboard|profile)(?:\/|$)/.test(url.pathname)) return null;
  return `${url.pathname}${url.search}`;
}

export function loginUrl(returnTo: unknown) {
  const url = new URL("/login", PLATFORM_ORIGIN);
  const safe = safeReturnTo(returnTo);
  if (safe) url.searchParams.set("next", safe);
  return `${url.pathname}${url.search}`;
}
