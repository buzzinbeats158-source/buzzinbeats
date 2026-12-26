import { customerFeatures } from "@/lib/data/features";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/data/current-user";
import { handleGet, handlePost } from "@/lib/broadcast/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
type Context = { params: Promise<{ path: string[] }> };
export async function GET(request: Request, context: Context) {
  if (!(await customerFeatures()).broadcast) return NextResponse.json({ error: "Broadcast is temporarily disabled." }, { status: 503 });
  const { path } = await context.params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  try {
    const result = await handleGet(user.id, path, new URL(request.url));
    if ("redirect" in result) return NextResponse.redirect(new URL(result.redirect as string, request.url));
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = publicMessage(error);
    if (path[0] === "oauth") return NextResponse.redirect(new URL(`/dashboard/broadcast?connectionError=${encodeURIComponent(message)}`,request.url));
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
export async function POST(request: Request, context: Context) {
  if (!(await customerFeatures()).broadcast) return NextResponse.json({ error: "Broadcast is temporarily disabled." }, { status: 503 });
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  if (Number(request.headers.get("content-length") || 0) > 100000) return NextResponse.json({error:"Request too large."},{status:413});
  try {
    const text = await request.text();
    if (text.length > 100000) return NextResponse.json({error:"Request too large."},{status:413});
    const body = JSON.parse(text);
    const { path } = await context.params;
    return NextResponse.json(await handlePost(user.id,path,body), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return NextResponse.json({ error: publicMessage(error) }, { status: 400 }); }
}
function publicMessage(error: unknown) {
  const e = error as { code?: string; message?: string; name?: string };
  if (e.code === "42P01" || e.code === "42703") return "Broadcast is awaiting database setup. Please contact the administrator.";
  if (e.code || e.name === "S3ServiceException" || /ECONN|certificate|fetch failed|SQL|relation|column|syntax|constraint/i.test(e.message || "")) return "Broadcast is temporarily unavailable. Please try again shortly.";
  return e.message?.slice(0,300) || "Unable to complete this action. Please try again.";
}
