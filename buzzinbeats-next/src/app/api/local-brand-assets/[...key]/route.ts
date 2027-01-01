import { readFile } from "node:fs/promises";
import { resolve, sep } from "node:path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ key: string[] }> },
) {
  if (process.env.NODE_ENV !== "development")
    return new Response(null, { status: 404 });

  const { key } = await params;
  if (
    key.length !== 4 ||
    key[0] !== "users" ||
    !/^\d+$/.test(key[1]) ||
    key[2] !== "branding" ||
    !/^[\da-f-]{36}\.webp$/i.test(key[3])
  )
    return new Response(null, { status: 404 });

  const root = resolve(process.cwd(), ".next", "local-brand-assets");
  const file = resolve(root, ...key);
  if (!file.startsWith(root + sep))
    return new Response(null, { status: 404 });

  try {
    return new Response(await readFile(file), {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
