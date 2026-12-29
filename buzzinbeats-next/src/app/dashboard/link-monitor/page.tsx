import { dashboardRows } from "@/lib/data/dashboard-rows";
import { getCurrentUser } from "@/lib/data/current-user";
import { createClient } from "@/lib/supabase/server";

import LinkHealth from "@/components/LinkHealth";
import { parseStringArray } from "@/lib/public-page/store-configs";

const columns = { title: "Product", status: "Status", code: "HTTP", checked: "Last checked" };
const priority = ["broken", "warning", "unchecked", "healthy"];

function rank(status: string | null) {
  return status && priority.includes(status) ? priority.indexOf(status) : priority.indexOf("unchecked");
}

export default async function LinkMonitorPage({ searchParams }: {
  searchParams: Promise<{ sort?: string; direction?: string }>;
}) {
  const params = await searchParams;
  const sort = params.sort && Object.hasOwn(columns, params.sort) ? params.sort : "status";
  const desc = params.direction === "desc";
  const user = await getCurrentUser();
  const supabase = await createClient();
  const list = await dashboardRows((from, to) => supabase
    .from("products")
    .select("id, page_id, title, link, health_status, last_http_code, last_checked_at", { count: "exact" })
    .eq("user_id", user!.id).order("id").range(from, to));
  list.sort((a, b) => {
    const byTitle = a.title.localeCompare(b.title, undefined, { numeric: true });
    const result = sort === "title" ? byTitle
      : sort === "code" ? (a.last_http_code ?? 0) - (b.last_http_code ?? 0)
      : sort === "checked" ? new Date(a.last_checked_at ?? 0).getTime() - new Date(b.last_checked_at ?? 0).getTime()
      : rank(a.health_status) - rank(b.health_status);
    return (desc ? -result : result) || byTitle || a.id - b.id;
  });
  const broken = list.filter((p) => p.health_status === "broken").length;

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Link Health Monitor</h1>
          <p className="mt-1 text-slate-500">Automatic checks catch broken affiliate links before you lose sales.</p>
        </div>
        {broken > 0 && (
          <span className="rounded-full bg-red-100 px-4 py-1.5 text-xs font-black text-red-700">{broken} broken</span>
        )}
      </div>

      <div className="overflow-x-auto rounded-2xl border border-orange-100 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="border-b border-orange-50 bg-orange-50/30 text-left text-xs font-bold uppercase tracking-wider text-slate-500">
            <tr>
              {Object.entries(columns).map(([key, label]) => (
                <th key={key} className="whitespace-nowrap px-3 py-3"
                  aria-sort={sort !== key ? "none" : desc ? "descending" : "ascending"}>
                  <a href={`?sort=${key}&direction=${sort === key && !desc ? "desc" : "asc"}`}>
                    {label} {sort !== key ? "↕" : desc ? "↓" : "↑"}
                  </a>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-orange-50">
            {list.map((p) => (
              <tr key={p.id}>
                <td className="max-w-xs px-3 py-3">
                  <div className="break-words font-bold text-slate-800">{p.title}</div>
                  {parseStringArray(p.link).map((url, index) => (
                    <div key={index} title={url} className="w-40 truncate text-xs text-slate-500 sm:w-64">{url}</div>
                  ))}
                  <a className="inline-block py-1 font-semibold text-orange-700 underline"
                    href={`/dashboard/pages/${p.page_id}?product=${p.id}`}>Edit product</a>
                </td>
                <td className="px-3 py-3"><LinkHealth status={p.health_status} /></td>
                <td className="px-4 py-3 text-slate-500">{p.last_http_code ?? "—"}</td>
                <td className="px-4 py-3 text-slate-500">
                  {p.last_checked_at ? new Date(p.last_checked_at).toLocaleString() : "Never"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.length === 0 && <p className="p-8 text-center text-sm text-slate-400">No products yet.</p>}
      </div>
    </div>
  );
}
