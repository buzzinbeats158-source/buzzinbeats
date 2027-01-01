import { dashboardRows } from "@/lib/data/dashboard-rows";
import { getCurrentUser } from "@/lib/data/current-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { requireFeature } from "@/lib/data/features";
import { publicPageUrl } from "@/lib/public-page-url";
import { publicStorageUrl } from "@/lib/storage";
import { parseStringArray } from "@/lib/public-page/store-configs";
import { supported } from "@/lib/recovery.mjs";
import Monitor, { type Product, type Placement } from "./Monitor";

function monitoringStatus(status:string,manual:boolean,expires:string|null){
  return manual || (expires && Date.parse(expires)>Date.now()) ? "checking" : status;
}

export default async function LinkMonitorPage({
  searchParams,
}: {
  searchParams: Promise<{ product?: string }>;
}) {
  await requireFeature("health");
  const user = await getCurrentUser();
  if (!user) return null;
  const db = await createClient();
  const [rows, masters, events, plan] = await Promise.all([
    dashboardRows((from, to) =>
      db
        .from("products")
        .select(
          "master_id,id,title,image_path,pages(id,title,is_published,deleted_at,public_origin,public_username,slug)",
          { count: "exact" },
        )
        .eq("user_id", user.id)
        .order("id")
        .range(from, to),
    ),
    dashboardRows((from, to) =>
      db
        .from("product_masters")
        .select("*", { count: "exact" })
        .eq("user_id", user.id)
        .order("id")
        .range(from, to),
    ),
    dashboardRows((from, to) =>
      db
        .from("link_events")
        .select("master_id,id,previous,happened", { count: "exact" })
        .eq("user_id", user.id)
        .not("previous", "is", null)
        .order("id", { ascending: false })
        .range(from, to),
    ),
    createAdminClient()
      .from("link_schedule")
      .select("rules")
      .eq("user_id", user.id)
      .limit(1)
      .maybeSingle(),
  ]);
  const groups = new Map<number, Placement[]>();
  for (const r of rows) {
    const p = Array.isArray(r.pages) ? r.pages[0] : r.pages;
    if (!p || p.deleted_at) continue;
    const list = groups.get(r.master_id) ?? [];
    list.push({
      page: p.id,
      name: p.title,
      edit: r.id,
      title: r.title,
      image: publicStorageUrl(r.image_path),
      url: p.is_published ? publicPageUrl(p) : null,
    });
    groups.set(r.master_id, list);
  }
  const products: Product[] = masters
    .filter((m) => groups.has(m.id))
    .map((m) => ({
      discoverable:
        plan.data?.rules?.smart === 1 && !!process.env.LINK_OFFER_SECRET
          ? parseStringArray(m.link).filter(supported)
          : [],
      credits: plan.data?.rules?.credits ?? 0,
      id: m.id,
      pages: groups.get(m.id)!,
      links: parseStringArray(m.link),
      revision: m.revision,
      status:
        monitoringStatus(m.status,m.manual,m.expires),
      results: m.results,
      checked: m.checked_at,
      history: events
        .filter((e) => e.master_id === m.id)
        .map((e) => ({
          when: e.happened,
          links: parseStringArray(e.previous),
        })),
    }));
  return (
    <Monitor
      products={products}
      initial={Number((await searchParams).product)}
    />
  );
}
