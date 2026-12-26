import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/data/current-user";
import { createClient } from "@/lib/supabase/server";
import { uploadPublicObject } from "@/lib/storage/r2";

/** Mirrors Laravel PageController's QR-settings autosave (color + logo). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ success: false, message: "Not authenticated" }, { status: 401 });

  const formData = await request.formData();
  const qrColor = (formData.get("qr_color") as string) || "#000000";
  if (!/^#[a-f0-9]{6}$/i.test(qrColor))
    return NextResponse.json({ success: false, message: "Invalid QR color" }, { status: 422 });
  const logoFile = formData.get("qr_logo") as File | null;

  const supabase = await createClient();
  const { data: owned } = await supabase
    .from("pages")
    .select("id")
    .eq("user_id", user.id)
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!owned) return NextResponse.json({ success: false, message: "Page unavailable" }, { status: 404 });
  const update: Record<string, string> = { qr_color: qrColor };

  if (formData.has("reset")) Object.assign(update, { qr_logo_path: null });
  if (logoFile && logoFile.size > 0) {
    if (logoFile.type !== "image/png" || logoFile.size > 2097152)
      return NextResponse.json({ success: false, message: "Use a PNG under 2 MB." }, { status: 422 });
    const objectPath = `qr-logos/${crypto.randomUUID()}.png`;
    const buffer = Buffer.from(await logoFile.arrayBuffer());
    if (
      buffer.toString("hex", 0, 8) !== "89504e470d0a1a0a" ||
      buffer.length < 24 ||
      buffer.readUInt32BE(16) > 4096 ||
      buffer.readUInt32BE(20) > 4096
    )
      return NextResponse.json({ success: false, message: "Invalid PNG" }, { status: 422 });
    try {
      const { Jimp } = await import("jimp");
      const logo = await Jimp.fromBuffer(buffer);
      const png = await logo.resize({ w: 256, h: 256 }).getBuffer("image/png");
      await uploadPublicObject(objectPath, png, "image/png");
    } catch {
      return NextResponse.json({ success: false, message: "Could not save PNG" }, { status: 422 });
    }
    update.qr_logo_path = objectPath;
  }

  const { error } = await supabase.from("pages").update(update).eq("id", id).eq("user_id", user.id);
  if (error) return NextResponse.json({ success: false, message: error.message }, { status: 500 });

  return NextResponse.json({ success: true });
}
