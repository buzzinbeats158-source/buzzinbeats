import { cookies } from "next/headers";
import { stagingSubdomains } from "@/lib/staging";
import { paidSubdomainUrl, brandedHostname } from "@/lib/public-page-url";
import { brandDomainOptions, brandProfiles } from "@/lib/data/brand-profiles";
import { createAdminClient } from "@/lib/supabase/admin";
import { dashboardRows } from "@/lib/data/dashboard-rows";
import { canUseModule } from "@/lib/data/modules";
import { customerFeatures } from "@/lib/data/features";
import Link from "next/link";
import { getCurrentUser } from "@/lib/data/current-user";
import { createClient } from "@/lib/supabase/server";
import { activateAllPagesAction, deactivateAllPagesAction, getPlanUsage } from "@/lib/data/pages";
import PagesTable from "@/components/PagesTable";

export default async function PagesPage({ searchParams }: { searchParams: Promise<{ brand?: string; domain?: string }> }) {
  const { brand, domain } = await searchParams;
  const [features, user, linksAllowed] = await Promise.all([
    customerFeatures(), getCurrentUser(), canUseModule("links"),
  ]);
  const supabase = await createClient();

  if (!linksAllowed) return <p>Link management is currently unavailable.</p>;
  const flags = features;
  const allPages = await dashboardRows((from, to) => supabase
    .from("pages")
    .select("*", { count: "exact" })
    .eq("user_id", user!.id)
    .is("deleted_at", null)
    .order("created_at", { ascending: false, nullsFirst: false })
    .order("id", { ascending: false }).range(from, to));

  const db = createAdminClient();
  const { data: columnPreference, error: preferenceError } = await db.from("page_table_preferences")
    .select("hidden_columns").eq("user_id", user!.id).maybeSingle();
  const fallback = preferenceError?.code === "PGRST205" || preferenceError?.code === "42P01"
    ? (await cookies()).get("page-columns-" + user!.id)?.value
    : undefined;
  const [profiles, { data: assignedDomains }, { data: premiumChoices }, domains] = flags.branding ? await Promise.all([
    brandProfiles(user!.id),
    db.from("brand_page_addresses").select("page_id,domain_name,path").eq("user_id", user!.id),
    db.from("page_domain_choices").select("page_id,host,branded_path, pages!inner(user_id)")
      .eq("pages.user_id", user!.id).neq("host", "standard"),
    brandDomainOptions(user!.id),
  ]) : [[], { data: [] }, { data: [] }, []] as const;
  const domainByPage = new Map(premiumChoices?.map(row => [row.page_id, row.host]));
  for (const row of assignedDomains ?? []) domainByPage.set(row.page_id, row.domain_name);
  const pathByPage = new Map(premiumChoices?.map(row => [row.page_id, row.branded_path]));
  for (const row of assignedDomains ?? []) pathByPage.set(row.page_id, row.path);
  const pages = allPages.filter(page => page.workspace !== "store" &&
    (!brand || (brand === "unassigned" ? !page.brand_id : page.brand_id === brand)) &&
    (!domain || (domain === "standard" ? !domainByPage.has(page.id) : domainByPage.get(page.id) === domain)));
  const pageIds = pages.map((p) => p.id);

  const [products, redirectLinks, digitalProducts, legacyLinks, { activeCount, limit }] = await Promise.all([
    flags.products && pageIds.length
      ? dashboardRows((from, to) => supabase.from("products")
          .select("id,master_id,page_id,clicks,health_status,title", { count: "exact" })
          .in("page_id", pageIds).order("id").range(from, to))
      : [],
    flags.redirects && pageIds.length
      ? dashboardRows((from, to) => supabase.from("redirect_links")
          .select("page_id,clicks", { count: "exact" }).in("page_id", pageIds)
          .is("deleted_at", null).order("id").range(from, to))
      : [],
    flags.digital && pageIds.length
      ? dashboardRows((from, to) => supabase.from("digital_products")
          .select("page_id,clicks", { count: "exact" }).in("page_id", pageIds)
          .is("deleted_at", null).order("id").range(from, to))
      : [],
    pageIds.length
      ? dashboardRows((from, to) => supabase.from("links")
          .select("page_id,clicks", { count: "exact" }).in("page_id", pageIds)
          .order("id").range(from, to))
      : [],
    getPlanUsage(user!.id, user!.bypass_subscription ?? false),
  ]);

  const countBy = (rows: { page_id: number }[]) =>
    rows.reduce<Record<number, number>>((acc, r) => {
      acc[r.page_id] = (acc[r.page_id] ?? 0) + 1;
      return acc;
    }, {});

  const productsCountByPage = countBy(products);
  const redirectLinksCountByPage = countBy(redirectLinks);
  const digitalProductsCountByPage = countBy(digitalProducts);

  const clicks = new Map<number, number>();
  for (const row of [...products, ...redirectLinks, ...digitalProducts, ...legacyLinks]) {
    clicks.set(row.page_id, (clicks.get(row.page_id) ?? 0) + Number(row.clicks ?? 0));
  }
  type Issue = { id: number; title: string; status: "warning" | "broken" };
  const issues = new Map<number, Issue[]>();
  const healthy = new Map<number, number>();
  for (const product of flags.health ? products : []) {
    const id = product.page_id;
    const status = product.health_status;
    if (status === "broken" || status === "warning") {
      const items = issues.get(id) ?? [];
      items.push({ id: Number(product.master_id), title: String(product.title), status });
      issues.set(id, items);
    } else if (status === "healthy") {
      healthy.set(id, (healthy.get(id) ?? 0) + 1);
    }
  }

  const rows = pages.map((p) => {
    const host = domainByPage.get(p.id);
    const eligible = domains.some(domain => domain.name === host);
    return {
    id: p.id,
    page_id: p.page_number ?? p.page_id,
    serial_number: p.serial_number,
    title: p.title,
    canAssignBrand: p.workspace === "links" || p.workspace === "direct",
    brandName: profiles.find(profile => profile.id === p.brand_id)?.brand.name,
    preferredDomain: host,
    preferredUrl: host && eligible ? (host.includes(".") ? "https://" + host + "/" + encodeURIComponent(pathByPage.get(p.id) ?? p.slug) : paidSubdomainUrl(host, pathByPage.get(p.id) ?? p.slug, stagingSubdomains)) : undefined,
    description: p.description,
    slug: p.slug,
    public_origin: p.public_origin,
    public_username: p.public_username,
    status: p.status,
    is_published: p.is_published,
    clicks: clicks.get(p.id) ?? 0,
    issues: issues.get(p.id) ?? [],
    healthy: healthy.get(p.id) ?? 0,
    productsCount: productsCountByPage[p.id] ?? 0,
    redirectLinksCount: redirectLinksCountByPage[p.id] ?? 0,
    digitalProductsCount: digitalProductsCountByPage[p.id] ?? 0,
    catalogueCount:0,
    qrVersion: p.updated_at ? String(new Date(p.updated_at).getTime()) : String(p.id),
    };
  });

  async function activateAll(ids: number[]) {
    "use server";
    await activateAllPagesAction(ids);
  }
  async function deactivateAll(ids: number[]) {
    "use server";
    await deactivateAllPagesAction(ids);
  }

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-10 flex flex-wrap items-center justify-between gap-6">
        <div className="flex flex-col gap-1">
          <h2 className="text-4xl font-black tracking-tight text-slate-900">My Pages</h2>
          <p className="max-w-md text-gray-500">
            Manage links, showcases, QR codes and legacy pages.
          </p>
        </div>
        {flags.create && <Link
          href="/dashboard/pages/create"
          className="flex items-center gap-2 rounded-xl bg-primary px-6 py-3.5 font-bold text-white shadow-sm transition-all hover:scale-[1.02] hover:bg-primary/90 active:scale-[0.98]"
        >
          <span className="material-symbols-outlined">add_circle</span>
          <span>Create New</span>
        </Link>}
      </div>

      {flags.branding && <form className="mb-4 flex flex-wrap items-end gap-3">
        <label>Brand
          <select name="brand" defaultValue={brand ?? ""} className="block rounded-lg border p-2">
            <option value="">All brands</option><option value="unassigned">Unassigned</option>
            {profiles.map(profile => <option key={profile.id} value={profile.id}>{profile.brand.name}</option>)}
          </select>
        </label>
        <label>Domain
          <select name="domain" defaultValue={domain ?? ""} className="block rounded-lg border p-2">
            <option value="">All domains</option><option value="standard">Standard address</option>
            {domains?.map(item => <option key={item.name} value={item.name}>{brandedHostname(item.name)}</option>)}
          </select>
        </label>
        <button className="rounded-lg border px-3 py-2">Apply filters</button>
      </form>}
      <PagesTable
        brands={flags.branding ? profiles.map(profile => ({ id: profile.id, name: profile.brand.name ?? "Brand" })) : undefined}
        domains={[...domains]}
        monitor={flags.health && flags.products} showProducts={flags.products}
        key={pageIds.join(":")}
        pages={rows}
        planLimit={limit}
        initialActiveCount={activeCount}
        initialHiddenColumns={columnPreference?.hidden_columns ?? fallback?.split(".").filter(Boolean) ?? ["content", "links", "brand", "domain", "url", "preview"]}
        activateAll={activateAll}
        deactivateAll={deactivateAll}
      />
    </div>
  );
}
