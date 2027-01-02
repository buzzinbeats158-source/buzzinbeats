import { supported } from "@/lib/recovery.mjs";
import { brandProfiles, brandDomainOptions } from "@/lib/data/brand-profiles";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUser } from "@/lib/data/current-user";
import { customerFeatures } from "@/lib/data/features";
import { visible } from "@/lib/features";
import { linksProductsPath, type DashboardSearch } from "@/lib/links-products";
import { preferredPublicUrl } from "@/lib/premium/public-destination";
import { publicPageUrl } from "@/lib/public-page-url";
import { publicStorageUrl } from "@/lib/storage";
import { parseStringArray } from "@/lib/public-page/store-configs";
import { dashboardRows } from "@/lib/data/dashboard-rows";
import DashboardTable from "./Table";

const sorts: Record<string, [string, boolean]> = {
  date_desc: ["created_at", false],
  date_asc: ["created_at", true],
  name: ["title", true],
  name_desc: ["title", false],
  performance: ["clicks", false],
  clicks_asc: ["clicks", true],
  pages_desc: ["page_count", false],
  pages_asc: ["page_count", true],
  health: ["health_rank", false],
  health_asc: ["health_rank", true],
  checked: ["checked_at", false],
  checked_asc: ["checked_at", true],
  brand: ["brand", true],
  brand_desc: ["brand", false],
  kind: ["kind", true],
  kind_desc: ["kind", false],
  status: ["activation", true],
  status_desc: ["activation", false],
  destination: ["destinations", true],
  destination_desc: ["destinations", false],
};

const warnings = ["access restricted", "rate limited", "temporary issue", "unverified", "warning"];
const healthy = ["healthy", "redirected"];

type PageRef = {
  id: number;
  title: string;
  is_published: boolean;
  public_origin: string;
  public_username: string;
  slug: string;
  placement: number;
  brand: string | null;
  live?: boolean;
  has_clicks?: boolean;
};
export type LinkItem = {
  item_key: string;
  id: number;
  kind: "products" | "direct" | "external";
  title: string;
  description: string | null;
  image: string | null;
  icon_name: string | null;
  links: string[];
  revision: number;
  edit_token: string;
  metadata_conflict: boolean;
  clicks: number;
  page_count: number;
  health: string;
  checking: boolean;
  checked_at: string | null;
  discoverable?: string[];
  results: { url: string; status: string; code: number | null; reason?: string }[];
  activation: string | null;
  brand: string | null;
  preferredAddress?: string | null;
  pages: (PageRef & { url: string | null })[];
};

export default async function LinksProductsPage({ searchParams }: { searchParams: Promise<DashboardSearch> }) {
  const [params, user, flags] = await Promise.all([searchParams, getCurrentUser(), customerFeatures()]);
  if (!user) redirect("/login");
  if (!visible(flags, linksProductsPath)) redirect("/dashboard");
  const db = createAdminClient();
  const ownerId = user.id;
  const kinds = [
    ...(flags.products || flags.health ? ["products"] : []),
    ...(flags.redirects ? ["direct", "external"] : []),
  ];
  const filter = typeof params.filter === "string" ? params.filter : "all";
  const sort =
    typeof params.sort === "string" &&
    Object.hasOwn(sorts, params.sort) &&
    (flags.health || !/^(health|checked)/.test(params.sort))
      ? params.sort
      : "date_desc";
  const [column, ascending] = sorts[sort];
  const size = [25, 50, 100].includes(Number(params.size)) ? Number(params.size) : 25;
  const requestedPage = Math.min(1_000_000, Math.max(1, Math.trunc(Number(params.page)) || 1));
  const selected =
    typeof params.product === "string" && /^[1-9]\d{0,15}$/.test(params.product) && flags.health
      ? "product:" + params.product
      : typeof params.link === "string" && /^[1-9]\d{0,15}$/.test(params.link) && flags.health && flags.redirects
        ? "redirect:" + params.link
        : null;
  const requestedKind = typeof params.type === "string" ? params.type : filter;
  const kind = requestedKind === "affiliate" ? "products" : requestedKind;
  const active = kinds.includes(kind) || (flags.redirects && kind === "links") ? kind : "all";
  const rawGroup = typeof params.healthGroup === "string" ? params.healthGroup : filter;
  // Support existing alerts and the newer public filter names without rewriting email links.
  const group = rawGroup === "needs-attention" ? "attention" : rawGroup;
  const healthGroup =
    flags.health && ["attention", "healthy", "warnings", "broken", "unchecked"].includes(group) ? group : "all";
  const detail =
    typeof params.detail === "string" && /^(product|redirect):[1-9]\d{0,15}$/.test(params.detail)
      ? params.detail
      : selected;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 180) : "";
  const brand = flags.branding && typeof params.brand === "string" ? params.brand.trim().slice(0, 120) : "";
  const activation = flags.redirects && (params.activation === "active" || params.activation === "inactive")
    ? params.activation : "";
  const connected =
    typeof params.connected === "string" && /^[1-9]\d{0,14}$/.test(params.connected) ? params.connected : "";
  const before =
    flags.health &&
    typeof params.before === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(params.before) &&
    Number.isFinite(Date.parse(params.before))
      ? params.before
      : "";
  const selectedStatus =
    flags.health &&
    typeof params.health === "string" &&
    [...warnings, ...healthy, "broken", "unchecked", "not monitored"].includes(params.health)
      ? params.health
      : "";

  function apply<T extends ReturnType<typeof ownerRows>>(builder: T, key: string, status: string) {
    if (query) builder.ilike("search_text", "%" + query.replace(/[\\%_]/g, "\\$&") + "%");
    if (connected) builder.contains("pages", JSON.stringify([{ id: Number(connected) }]));
    if (before) builder.lte("checked_at", before + "T23:59:59.999999Z");
    if (selectedStatus) builder.eq("health", selectedStatus);
    if (brand) builder.eq("brand", brand);
    if (activation) builder.eq("activation", activation);
    if (["products", "direct", "external"].includes(key)) builder.eq("kind", key);
    if (key === "links") builder.in("kind", ["direct", "external"]);
    // A queued check keeps its last persisted classification until the worker commits.
    if (status === "unchecked") return builder.eq("health", "unchecked");
    if (status === "attention") return builder.in("health", [...warnings, "broken"]);
    if (status === "warnings") return builder.in("health", warnings);
    if (status === "healthy") return builder.in("health", healthy);
    if (status === "broken") return builder.eq("health", "broken");
    return builder;
  }
  // Keep event results and long descriptions out of paginated responses.
  function ownerRows(head = false) {
    return db
      .from("dashboard_link_items")
      .select(
        "item_key,id,kind,title,image_path,icon_name,destinations,revision,edit_token,metadata_conflict,clicks,page_count,health,checking,checked_at,activation,brand,pages",
        { head, count: "exact" },
      )
      .eq("user_id", ownerId)
      .in("kind", kinds);
  }
  function loadDetail(key: string) {
    return db
      .from("dashboard_link_items")
      .select("*")
      .eq("user_id", ownerId)
      .in("kind", kinds)
      .eq("item_key", key)
      .maybeSingle();
  }
  const facets = [
    ...["all", ...kinds, ...(active === "links" ? ["links"] : [])].map((key) => [key, key, healthGroup]),
    ...(flags.health
      ? ["total", "healthy", "warnings", "broken", "unchecked"].map((key) => [key, active, key])
      : []),
  ];
  const counts: Record<string, number> = {};
  const requests = facets.map(async ([label, type, status]) => {
    if (type === active && (status === healthGroup || (status === "total" && healthGroup === "all"))) return;
    const { count, error } = await apply(ownerRows(true), type, status);
    if (error) throw Error("Could not count links and products.");
    counts[label] = count ?? 0;
  });
  function load(number: number) {
    const offset = (number - 1) * size;
    return apply(ownerRows(), active, healthGroup)
      .order(column, { ascending, nullsFirst: false })
      .order("item_key")
      .range(offset, offset + size - 1);
  }
  const [initial, focus] = await Promise.all([
    load(requestedPage),
    detail ? loadDetail(detail) : null,
    ...requests,
  ]);
  const page = Math.min(requestedPage, Math.max(1, Math.ceil((initial.count ?? 0) / size)));
  const list = page === requestedPage ? initial : await load(page);
  if (list.error || focus?.error) throw Error("Could not load links and products.");
  counts[active] = list.count ?? 0;
  if (flags.health) counts[healthGroup === "all" ? "total" : healthGroup] = counts[active];
  const rows = list.data ?? [];
  const items: LinkItem[] = [...rows, ...(focus?.data ? [focus.data] : [])].map((row) => ({
    ...row,
    // The admin view includes owner and search fields that the table does not use.
    user_id: undefined,
    search_text: undefined,
    destinations: undefined,
    image_path: undefined,
    image: publicStorageUrl(row.image_path),
    links: parseStringArray(row.destinations),
    health: flags.health ? row.health : "not monitored",
    checking: flags.health && Boolean(row.checking),
    checked_at: flags.health ? row.checked_at : null,
    results: flags.health && "results" in row ? (row.results ?? []) : [],
    description: "description" in row ? row.description : null,
    pages: (row.pages as PageRef[]).map((ref) => ({
      ...ref,
      url: ref.is_published && ref.public_origin && ref.public_username && ref.slug ? publicPageUrl(ref) : null,
    })),
  }));
  const focused = focus?.data ? items.pop()! : null;
  const details = focused ? [focused] : [];
  if (flags.branding)
    await Promise.all(
      details.map(async (item) => {
        const page = item.pages[0];
        if (item.kind === "direct" && page?.url)
          item.preferredAddress = await preferredPublicUrl({
            ...page,
            user_id: user.id,
            workspace: "direct",
          });
      }),
    );
  const masters = details.filter((item) => item.kind === "products").map((item) => item.id);
  const redirects = details.filter((item) => item.kind !== "products").map((item) => item.id);
  const [eligiblePages, events, brands, domains, redirectEvents, schedules] = await Promise.all([
    (params.options === "1" || focused || connected) && (flags.products || flags.redirects)
      ? dashboardRows((from, to) =>
          db
            .from("pages")
            .select("id,title,is_published,public_origin,public_username,slug", { count: "exact" })
            .eq("user_id", user.id)
            .eq("workspace", "links")
            .is("deleted_at", null)
            .order("id")
            .range(from, to),
        )
      : [],
    flags.health && masters.length
      ? dashboardRows((from, to) =>
          db
            .from("link_events")
            .select("master_id,previous,happened", { count: "exact" })
            .eq("user_id", user.id)
            .in("master_id", masters)
            .not("previous", "is", null)
            .order("id", { ascending: false })
            .range(from, to),
        )
      : [],
    (focused || params.assign === "1" || params.options === "1" || brand) && flags.branding && flags.pages ? brandProfiles(user.id) : [],
    (focused || params.assign === "1") && flags.branding && flags.pages ? brandDomainOptions(user.id) : [],
    flags.health && redirects.length
      ? dashboardRows((from, to) =>
          db
            .from("redirect_health_events")
            .select("redirect_id,result,happened", { count: "exact" })
            .in("redirect_id", redirects)
            .eq("status", "destination changed")
            .order("id", { ascending: false })
            .range(from, to),
        )
      : [],
    flags.health && masters.length && process.env.LINK_OFFER_SECRET
      ? db
          .from("link_schedule")
          .select("id,rules")
          .eq("user_id", user.id)
          .eq("enabled", true)
          .in("id", masters)
          .throwOnError()
      : { data: [] },
  ]);
  const history: Record<string, { when: string; links: string[] }[]> = {};
  for (const event of events)
    (history["product:" + event.master_id] ??= []).push({
      when: event.happened,
      links: parseStringArray(event.previous),
    });
  for (const event of redirectEvents)
    (history["redirect:" + event.redirect_id] ??= []).push({
      when: event.happened,
      links: event.result?.previous ? [event.result.previous] : [],
    });
  const recoverable = new Set((schedules.data ?? []).filter((row) => row.rules?.smart === 1).map((row) => row.id));
  for (const item of details)
    if (item.kind === "products" && recoverable.has(item.id)) item.discoverable = item.links.filter(supported);
  return (
    <DashboardTable
      focused={focused}
      healthGroup={healthGroup}
      options={params.options === "1"}
      search={{ q: query, connected, before, health: selectedStatus, brand, activation }}
      items={items}
      counts={counts}
      filter={active}
      sort={sort}
      size={size}
      page={page}
      flags={flags}
      eligiblePages={eligiblePages.map((ref) => ({
        id: ref.id,
        title: ref.title,
        url: ref.is_published && ref.public_origin && ref.public_username && ref.slug ? publicPageUrl(ref) : null,
      }))}
      history={history}
      brands={brands.map((brand) => ({ id: brand.id, name: brand.brand.name || "Brand" }))}
      domains={domains}
    />
  );
}
