import { qrAttachment, qrFilename } from "@/lib/qr-filename";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/data/current-user";
import { createClient } from "@/lib/supabase/server";
import { generateQrPng, generateQrSvg } from "@/lib/qr";
import { downloadPublicObject } from "@/lib/storage/r2";
import { publicPageUrl } from "@/lib/public-page-url";

/** Mirrors Laravel PageController::downloadQrCode(). */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "Not authenticated" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const format = searchParams.get("format") ?? "png";

  const supabase = await createClient();
  const { data: page } = await supabase
    .from("pages")
    .select("id, page_number, title, public_username, public_origin, slug, qr_color, qr_logo_path")
    .eq("id", id)
    .eq("user_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!page) return NextResponse.json({ message: "Not found" }, { status: 404 });

  const publicUrl = process.env.DOMAIN_ROUTING === "on" ? new URL("/api/public-qr/"+id, page.public_origin).href : publicPageUrl(page);

  let logoBuffer: Buffer | null = null;
  if (page.qr_logo_path) {
    try {
      logoBuffer = await downloadPublicObject(page.qr_logo_path);
    } catch {
      return NextResponse.json({ message: "Logo unavailable. Try again or reset your QR settings." }, { status: 503 });
    }
  }

  if (format === "svg") {
    const svg = await generateQrSvg(publicUrl, { colorHex: page.qr_color, logoBuffer });
    return new NextResponse(svg, {
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Type": "image/svg+xml",
        "Content-Disposition": qrAttachment(qrFilename(page.page_number, page.title, "svg")),
      },
    });
  }

  const png = await generateQrPng(publicUrl, { colorHex: page.qr_color, logoBuffer });
  return new NextResponse(new Uint8Array(png), {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Type": "image/png",
      "Content-Disposition": qrAttachment(qrFilename(page.page_number, page.title, "png")),
    },
  });
}
