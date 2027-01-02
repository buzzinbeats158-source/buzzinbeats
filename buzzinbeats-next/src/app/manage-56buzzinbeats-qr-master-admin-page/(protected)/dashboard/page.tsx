import Link from "next/link";
import { requireAdmin } from "@/lib/data/admin";
import { createAdminClient } from "@/lib/supabase/admin";

export default async function AdminDashboardPage() {
  await requireAdmin();
  const supabase = createAdminClient();

  const [usersRes, pagesRes, productsRes, linksRes] = await Promise.all([
    supabase.from("users").select("id", { count: "exact", head: true }),
    supabase.from("pages").select("id", { count: "exact", head: true }),
    supabase.from("products").select("id", { count: "exact", head: true }),
    supabase.from("links").select("id", { count: "exact", head: true }),
  ]);

  // Keep the current dashboard definition (sum of links.clicks), but read every
  // page of rows so PostgREST's response cap cannot silently undercount it.
  let totalClicks: number | null = 0;
  for (let start = 0; ; start += 1000) {
    const { data, error } = await supabase.from("links").select("clicks").range(start, start + 999);
    if (error || !data) {
      totalClicks = null;
      break;
    }
    totalClicks += data.reduce((sum, link) => sum + (link.clicks ?? 0), 0);
    if (data.length < 1000) break;
  }

  const stats = [
    { label: "Total users", value: usersRes.error ? null : usersRes.count, note: "All registered accounts", icon: "groups", href: `${BASE}/users`, tone: "orange" },
    { label: "Total pages", value: pagesRes.error ? null : pagesRes.count, note: "All creator pages", icon: "layers", href: `${BASE}/content-pages`, tone: "blue" },
    { label: "Total products", value: productsRes.error ? null : productsRes.count, note: "Product records", icon: "inventory_2", href: `${BASE}/products`, tone: "violet" },
    { label: "Redirect links", value: linksRes.error ? null : linksRes.count, note: "Legacy links records", icon: "link", href: `${BASE}/redirect-links`, tone: "teal" },
    { label: "Total clicks", value: totalClicks, note: "Recorded on legacy links", icon: "touch_app", href: `${BASE}/redirect-links`, tone: "amber" },
  ];

  return (
    <div>
      <header className="mb-7">
        <p className="mb-1 text-xs font-bold uppercase tracking-[0.16em] text-primary">Workspace</p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Dashboard</h1>
        <p className="mt-1 text-sm text-slate-500">A quick view of BuzzinBeats administration.</p>
      </header>

      <section aria-label="Platform totals" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {stats.map((stat) => (
          <Link key={stat.label} href={stat.href} className="group rounded-xl border border-slate-200/80 bg-white p-4 transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 sm:p-5">
            <div className="mb-5 flex items-start justify-between">
              <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${stat.tone === "orange" || stat.tone === "amber" ? "bg-orange-50 text-primary" : stat.tone === "blue" ? "bg-blue-50 text-blue-600" : stat.tone === "violet" ? "bg-violet-50 text-violet-600" : "bg-teal-50 text-teal-700"}`}>
                <span aria-hidden="true" className="material-symbols-outlined text-[21px]">{stat.icon}</span>
              </span>
              <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-slate-300 transition-colors group-hover:text-primary">arrow_outward</span>
            </div>
            <p className="text-xs font-semibold text-slate-500">{stat.label}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums tracking-tight text-slate-900">{stat.value === null ? "Unavailable" : stat.value.toLocaleString()}</p>
            <p className="mt-2 text-[11px] text-slate-400">{stat.note}</p>
          </Link>
        ))}
      </section>

      <section className="mt-6 rounded-xl border border-slate-200/80 bg-white p-5 sm:p-6" aria-labelledby="system-status-heading">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600"><span aria-hidden="true" className="material-symbols-outlined text-[19px]">info</span></span>
          <div>
            <h2 id="system-status-heading" className="text-sm font-bold text-slate-800">System status</h2>
            <p className="mt-1 text-sm text-slate-600">Live service health monitoring is not configured. This status is unavailable, rather than an indication that services are healthy or unhealthy.</p>
            <Link href={`${BASE}/error-logs`} className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">Review error logs<span aria-hidden="true" className="material-symbols-outlined text-[15px]">arrow_forward</span></Link>
          </div>
        </div>
      </section>
    </div>
  );
}

const BASE = "/manage-56buzzinbeats-qr-master-admin-page";
