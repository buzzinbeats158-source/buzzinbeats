"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { publicPagePath } from "@/lib/public-page-url";
import PagePublicationButton from "@/components/PagePublicationButton";

type PageRow = {
  id: number;
  page_id: string | null;
  serial_number: number | null;
  title: string;
  description: string | null;
  slug: string;
  public_username: string;
  status: string;
  is_published: boolean;
  builderDraft?: boolean;
  productsCount: number;
  redirectLinksCount: number;
  digitalProductsCount: number;
  catalogueCount?:number;
  disconnected: string[];
  healthy: number;
};

export default function PagesTable({
  monitor,
  showProducts,
  pages,
  planLimit,
  initialActiveCount,
  togglePageStatus,
  activateAll,
  deactivateAll,
}: {
  monitor: boolean;
  showProducts: boolean;
  pages: PageRow[];
  planLimit: number;
  initialActiveCount: number;
  togglePageStatus: (pageId: number, status: "active" | "inactive") => Promise<{ status: string }>;
  activateAll: () => Promise<void>;
  deactivateAll: () => Promise<void>;
}) {
  const [search, setSearch] = useState("");
  const [statuses, setStatuses] = useState<Record<number, string>>(() =>
    Object.fromEntries(pages.map((p) => [p.id, p.status])),
  );
  const [activeCount, setActiveCount] = useState(initialActiveCount);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [bulkPending, setBulkPending] = useState<"activate" | "deactivate" | null>(null);

  const [issuesOnly, setIssuesOnly] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]);
  const [sort, setSort] = useState({ key: "", direction: 1 });
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("pages.hidden") || "[]");
      if (Array.isArray(saved)) setHidden(saved);
    } catch { /* Storage is optional. */ }
  }, []);

  function toggleColumn(key: string) {
    const next = hidden.includes(key) ? hidden.filter(item => item !== key) : [...hidden, key];
    setHidden(next);
    try { localStorage.setItem("pages.hidden", JSON.stringify(next)); } catch { /* Session only */ }
  }

  const columns = [
    { key: "number", label: "Page No", value: (p: PageRow) => p.page_id ?? String(p.serial_number ?? p.id) },
    { key: "title", label: "Page Title", value: (p: PageRow) => p.title },
    { key: "content", label: "Content", value: (p: PageRow) => p.productsCount + p.redirectLinksCount + p.digitalProductsCount+(p.catalogueCount??0) },
    ...(showProducts ? [{ key: "products", label: "Products", value: (p: PageRow) => p.productsCount }] : []),
    ...(monitor ? [{ key: "links", label: "Product links", value: (p: PageRow) => p.disconnected.length || (p.healthy < p.productsCount ? -1 : 0) }] : []),
    { key: "status", label: "Status", value: (p: PageRow) => statuses[p.id] },
  ];
  const visible = columns.filter(c => !hidden.includes(c.key));
  const selected = visible.find(c => c.key === sort.key);
  const issues = pages.filter(p => p.disconnected.length);
  const q = search.trim().toLowerCase();
  const filtered = (issuesOnly ? issues : pages).filter(p =>
    p.title.toLowerCase().includes(q) || (p.page_id ?? "").toLowerCase().includes(q));
  if (selected) {
    filtered.sort((a, b) => sort.direction * String(selected.value(a)).localeCompare(
      String(selected.value(b)), undefined, { numeric: true, sensitivity: "base" }));
  }

  function handleToggle(page: PageRow, checked: boolean) {
    const prevStatus = statuses[page.id];
    const nextStatus = checked ? "active" : "inactive";
    setStatuses((s) => ({ ...s, [page.id]: nextStatus }));
    setActiveCount((c) => c + (checked ? 1 : -1));
    setError(null);

    startTransition(async () => {
      try {
        await togglePageStatus(page.id, nextStatus);
      } catch (err) {
        setStatuses((s) => ({ ...s, [page.id]: prevStatus }));
        setActiveCount((c) => c + (checked ? -1 : 1));
        setError(err instanceof Error ? err.message : "Something went wrong.");
      }
    });
  }

  async function handleActivateAll() {
    if (!confirm("This will activate your most recent pages within your subscription limit. Continue?")) return;
    setBulkPending("activate");
    setError(null);
    try {
      await activateAll();
      window.location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to activate pages.");
      setBulkPending(null);
    }
  }

  async function handleDeactivateAll() {
    if (!confirm("This will deactivate all your pages. Continue?")) return;
    setBulkPending("deactivate");
    setError(null);
    try {
      await deactivateAll();
      window.location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to deactivate pages.");
      setBulkPending(null);
    }
  }

  return (
    <div>
      {/* Subscription usage banner */}
      <div className="mb-6 flex items-center gap-3">
        {planLimit === 0 ? (
          <div className="flex items-center gap-2 rounded-xl border border-red-100 bg-red-50 px-4 py-2 text-sm font-medium text-red-600">
            <span className="material-symbols-outlined text-base">warning</span>
            No active subscription — all pages are OFF.
            <Link href="/profile/subscription" className="ml-2 font-bold underline hover:text-red-800">
              View plans
            </Link>
          </div>
        ) : (
          <div
            className={`flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium ${
              planLimit !== Infinity && activeCount >= planLimit
                ? "border-orange-200 bg-orange-50 text-orange-700"
                : "border-green-100 bg-green-50 text-green-700"
            }`}
          >
            <span className="material-symbols-outlined text-base">
              {planLimit !== Infinity && activeCount >= planLimit ? "info" : "check_circle"}
            </span>
            <span>
              <strong>{activeCount}</strong> of <strong>{planLimit === Infinity ? "unlimited" : planLimit}</strong> pages active
            </span>
            {planLimit !== Infinity && activeCount >= planLimit && (
              <>
                <span className="mx-1">&middot;</span>
                <Link href="/profile/subscription" className="font-bold underline hover:text-orange-900">
                  Upgrade to activate more
                </Link>
              </>
            )}
          </div>
        )}
      </div>

      {error && (
        <div className="mb-4 flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          <span className="material-symbols-outlined shrink-0 text-base">error</span>
          <span className="flex-1">{error}</span>
          <button onClick={() => setError(null)} className="text-red-400 hover:text-red-700">
            <span className="material-symbols-outlined text-base">close</span>
          </button>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-orange-100 bg-white shadow-sm">
        {monitor && <div className="flex flex-wrap gap-5 border-b border-gray-100 px-6 text-sm font-bold">
          {["All pages", "Pages with disconnected links"].map((label, index) => (
            <button key={label} aria-pressed={issuesOnly === Boolean(index)} onClick={() => setIssuesOnly(Boolean(index))}
              className="border-b-2 border-transparent py-4 text-gray-600 aria-pressed:border-primary aria-pressed:text-primary">
              {label} <span className={index && issues.length ? "rounded-full bg-red-100 px-2 text-red-700" : "text-gray-500"}>{index ? issues.length : pages.length}</span>
            </button>
          ))}
        </div>}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-50 bg-gray-50/50 p-6">
          <div className="relative w-72">
            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-xl text-gray-400">search</span>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-10 pr-4 text-sm focus:border-primary focus:ring-primary"
              placeholder="Search pages..."
              type="text"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button popoverTarget="page-columns" className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-bold">
              <span className="material-symbols-outlined">view_column</span> Columns
            </button>
            <div id="page-columns" popover="auto" className="m-auto rounded-xl border border-gray-200 p-5 shadow-xl">
              <strong>Visible columns</strong>
              {columns.map(c => <label key={c.key} className="flex gap-3 py-1.5 text-sm">
                <input type="checkbox" checked={!hidden.includes(c.key)} disabled={visible.length === 1 && visible[0] === c}
                  onChange={() => toggleColumn(c.key)} />{c.label}
              </label>)}
              <button className="font-bold text-primary" onClick={e => e.currentTarget.parentElement?.hidePopover()}>Done</button>
            </div>
            <button
              onClick={handleActivateAll}
              disabled={planLimit === 0 || bulkPending !== null}
              className="flex items-center gap-1.5 rounded-lg bg-green-600 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-green-700 disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-base">toggle_on</span>
              {bulkPending === "activate" ? "Activating…" : "Activate All"}
            </button>
            <button
              onClick={handleDeactivateAll}
              disabled={bulkPending !== null}
              className="flex items-center gap-1.5 rounded-lg bg-red-500 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-red-600 disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-base">toggle_off</span>
              {bulkPending === "deactivate" ? "Deactivating…" : "Deactivate All"}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-gray-50/50 text-xs font-bold uppercase tracking-wider text-gray-500">
                {visible.map(c => (
                  <th key={c.key} className="px-4 py-4" aria-sort={selected !== c ? "none" : sort.direction === 1 ? "ascending" : "descending"}>
                    <button className="whitespace-nowrap uppercase hover:text-primary" onClick={() =>
                      setSort({key: c.key, direction: selected === c ? -sort.direction : 1})}>
                      {c.label} {selected !== c ? "↕" : sort.direction === 1 ? "↑" : "↓"}
                    </button>
                  </th>
                ))}
                <th className="px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filtered.map((page) => {
                const status = statuses[page.id];
                const publicHref = publicPagePath(page);
                return (
                  <tr key={page.id} className="group transition-colors hover:bg-orange-50/30">
                    {visible.map(({key}) => (
                      <td key={key} className="px-4 py-4 text-sm text-slate-700">
                        {key === "number" && (page.page_id ?? `P${page.serial_number ?? page.id}`)}
                        {key === "title" && <a className="font-bold hover:text-primary" href={`/dashboard/pages/${page.id}`}>{page.title}</a>}
                        {key === "content" && <span className="text-xs">{[
                          showProducts && page.productsCount && "Products",
                          page.redirectLinksCount && `${page.redirectLinksCount} redirects`,
                          page.catalogueCount && `${page.catalogueCount} listings`,
                          page.digitalProductsCount && `${page.digitalProductsCount} digital`,
                        ].filter(Boolean).join(" · ") || "—"}</span>}
                        {key === "products" && page.productsCount}
                        {key === "links" && (page.disconnected.length ?
                          <details className="text-xs text-red-700">
                            <summary className="cursor-pointer font-bold">{page.disconnected.length} disconnected</summary>
                            {page.disconnected.map((title, i) => <div key={i}>{title}</div>)}
                          </details> : !page.productsCount ? "—" : page.healthy === page.productsCount ?
                          <span className="text-green-700">Active</span> : "Unverified")}
                        {key === "status" && <div className="flex items-center gap-2">
                        <label className="relative inline-flex cursor-pointer items-center justify-center">
                          <input
                            type="checkbox" aria-label={`Activate ${page.title}`}
                            className="peer sr-only"
                            checked={status === "active"}
                            disabled={pending}
                            onChange={(e) => handleToggle(page, e.target.checked)}
                          />
                          <div className="h-6 w-11 rounded-full bg-red-500 shadow-sm transition-all after:absolute after:left-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:border after:border-gray-300 after:bg-white after:transition-all after:content-[''] peer-checked:bg-green-500 peer-checked:after:translate-x-full" />
                        </label>
                        <span className={`text-xs font-semibold ${status === "active" ? "text-green-600" : "text-red-500"}`}>
                          {status === "active" ? "Active" : "Inactive"}
                        </span>
                        </div>}
                      </td>
                    ))}
                    <td className="px-4 py-4 text-right">
                      <button popoverTarget={`actions-${page.id}`} aria-label={`More actions for ${page.title}`}
                        className="rounded-lg border border-orange-200 px-3 py-1 font-bold text-orange-600 hover:bg-orange-50">•••</button>
                      <div popover="auto" id={`actions-${page.id}`} className="m-auto rounded-xl border border-orange-100 p-4 shadow-xl">
                        <div className="flex flex-col items-start gap-2">
                          <strong className="max-w-56 truncate">{page.title}</strong>
                        <a
                          href={`/api/pages/${page.id}/qr-code`}
                          className="download-qr-png flex w-fit items-center gap-1.5 rounded-lg bg-orange-50 px-3 py-1.5 text-xs font-bold text-orange-600 transition-colors hover:bg-orange-100"
                        >
                          <span className="material-symbols-outlined text-sm">download</span>
                          Download QR
                        </a>

                        {page.is_published && <a
                          href={publicHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1.5 rounded-lg border border-orange-200 bg-orange-100/50 px-3 py-1.5 text-xs font-bold text-orange-600 transition-colors hover:bg-orange-100"
                          title="Open public page in new tab"
                        >
                          <span className="material-symbols-outlined text-sm">open_in_new</span>
                          View
                        </a>}
                        <a
                          href={`/dashboard/pages/${page.id}`}
                          className="flex items-center gap-1.5 rounded-lg bg-primary/5 px-3 py-1.5 text-xs font-bold text-primary transition-colors hover:bg-primary/10"
                        >
                          <span className="material-symbols-outlined text-sm">tune</span>
                          Continue Editing
                        </a>
                        <Link
                          href={`/dashboard/pages/${page.id}?preview=1`}
                          className="flex items-center gap-1.5 rounded-lg bg-primary/5 px-3 py-1.5 text-xs font-bold text-primary transition-colors hover:bg-primary/10"
                        >
                          <span aria-hidden="true" className="material-symbols-outlined text-sm">visibility</span>
                          Preview
                        </Link>
                        {page.builderDraft ? (
                          <Link href={`/dashboard/pages/${page.id}`} className="flex items-center gap-1.5 rounded-lg bg-primary/5 px-3 py-1.5 text-xs font-bold text-primary transition-colors hover:bg-primary/10">
                            <span aria-hidden="true" className="material-symbols-outlined text-sm">publish</span>
                            Review and publish
                          </Link>
                        ) : <PagePublicationButton pageId={page.id} isPublished={page.is_published} />}
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={visible.length + 1} className="px-6 py-10 text-center text-gray-500">
                    {pages.length === 0 ? "No pages found. Create one to get started!" : issuesOnly && !q ? "No pages with disconnected links." : "No pages match your search."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
