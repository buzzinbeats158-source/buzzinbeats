import { NextResponse, type NextRequest } from "next/server";
import { trackRedirectLink } from "@/lib/track-redirect-link";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const result = await trackRedirectLink((await params).id, request.headers.get("user-agent"));
  return result.status === 307
    ? NextResponse.redirect(result.url, { status: 307, headers: { "Cache-Control": "no-store" } })
    : NextResponse.json({ message: result.message }, { status: 404 });
}
