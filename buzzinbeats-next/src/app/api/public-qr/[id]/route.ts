import { createAdminClient } from "@/lib/supabase/admin";
import { publicPageUrl } from "@/lib/public-page-url";
import { rights, ready } from "@/lib/premium/service";
export async function GET(
  _: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const db = createAdminClient();
  const { data: p } = await db
    .from("pages")
    .select("id,user_id,public_username,public_origin,slug,workspace")
    .eq("id", (await params).id)
    .eq("is_published", true)
    .eq("status", "active")
    .is("deleted_at", null)
    .maybeSingle();
  if (!p) return new Response(null, { status: 404 });
  let url = publicPageUrl(p);
  if (
    process.env.DOMAIN_ROUTING === "on" &&
    ["links", "direct"].includes(p.workspace)
  ) {
    const { data: choice } = await db
      .from("page_domain_choices")
      .select("host")
      .eq("page_id", p.id)
      .maybeSingle();
    let query = db
      .from("creator_domains")
      .select("host,code,premium_addons(*)")
      .eq("user_id", p.user_id)
      .eq("state", "Connected");
    query = choice
      ? query.eq("host", choice.host)
      : query.eq("preferred", true);
    const { data: d } = await query.maybeSingle();
    if (d) {
      const a = Array.isArray(d.premium_addons)
        ? d.premium_addons[0]
        : d.premium_addons;
      const access = (await rights(p.user_id)).find((r) => r.code === d.code);
      if (
        access?.usable &&
        access.capacity &&
        ready(a) &&
        (d.code !== "short" || d.host.endsWith("." + a.zone))
      ) {
        const { data: hosts } = await db
          .from("creator_domains")
          .select("host")
          .eq("user_id", p.user_id)
          .eq("code", d.code)
          .eq("state", "Connected")
          .order("activated_at")
          .order("host")
          .limit(access.capacity);
        if (hosts?.some((row) => row.host === d.host))
          url = "https://" + d.host + "/" + encodeURIComponent(p.slug);
      }
    }
  }
  return new Response(null, {
    status: 307,
    headers: { Location: url, "Cache-Control": "no-store" },
  });
}
