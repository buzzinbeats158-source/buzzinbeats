import { createAdminClient } from "@/lib/supabase/admin";
import { qrDestination } from "@/lib/premium/public-destination";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{1,19}$/.test(id)) return new Response(null, { status: 404 });
  const { data } = await createAdminClient().from("pages")
    .select("id,user_id,public_username,public_origin,slug,workspace,brand_id")
    .eq("id", id).eq("is_published", true).eq("status", "active")
    .is("deleted_at", null).maybeSingle();
  const url = data && await qrDestination(data, request.headers.get("user-agent"), request.method !== "HEAD");
  return new Response(null, {
    status: url ? 307 : 404,
    headers: { ...(url ? { Location: url } : {}), "Cache-Control": "no-store" },
  });
}
