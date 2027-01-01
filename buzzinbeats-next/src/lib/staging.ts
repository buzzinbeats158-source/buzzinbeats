import { timingSafeEqual } from "node:crypto";

// Set at build time from the Vercel Git ref, also covering deployment aliases.
export const staging = process.env.NEXT_PUBLIC_BB_STAGING === "yes";

export const stagingSubdomains = staging &&
  process.env.NEXT_PUBLIC_SUPABASE_URL === "https://jlpmmjnnfkglnwyxikxf.supabase.co";

export function stagingGate(request: Request) {
  const headers = {
    "Cache-Control": "private, no-store",
    "X-Robots-Tag": "noindex, nofollow, noarchive, nosnippet",
  };
  const password = process.env.STAGING_ACCESS_PASSWORD;
  if (
    !password ||
    password.length < 24 ||
    !process.env.STAGING_SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_URL === "http://127.0.0.1:54321"
  ) {
    return new Response("Staging is locked", { status: 503, headers });
  }
  const host = request.headers.get("host");
  if (
    process.env.NODE_ENV === "development" &&
    process.env.LOCAL_SKIP_STAGING_AUTH === "true" &&
    (host === "localhost:3010" || host === "127.0.0.1:3010")
  ) return null;

  const actual = Buffer.from(request.headers.get("Authorization") || "");
  const expected = Buffer.from(
    "Basic " + Buffer.from("review:" + password).toString("base64"),
  );
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return new Response("Private staging", {
      status: 401,
      headers: {
        ...headers,
        "WWW-Authenticate":
          'Basic realm="BuzzinBeats staging", charset="UTF-8"',
      },
    });
  }
  return null;
}
