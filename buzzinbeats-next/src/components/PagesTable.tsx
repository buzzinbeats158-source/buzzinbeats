"use client";

import Link from "next/link";
import BrandAssignment, { type AssignmentBrand, type AssignmentDomain } from "./BrandAssignment";
import { useSyncExternalStore, useState } from "react";
import { brandedHostname, publicPageUrl } from "@/lib/public-page-url";
import DeletePageButton from "@/components/DeletePageButton";
import PagePublicationButton from "@/components/PagePublicationButton";

const actionLabels = { preview: "Preview", edit: "Continue Editing", qr: "Download QR", view: "View" };
type ActionKey = keyof typeof actionLabels;
const optionalActions: ActionKey[] = ["preview", "edit", "qr"];

const subscribe = () => () => {};

function savedColumns(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem("pages.hidden") || "[]");
    if (Array.isArray(saved)) {
      return localStorage.getItem("pages.hidden.v2") ? saved : [...saved, ...optionalActions];
    }
  } catch { /* Storage is optional. */ }
  return optionalActions;
}

function publicationLabel(page: PageRow) {
  return page.is_published ? "Published" : "Draft";
}

type PageRow = {
  id: number;
  page_id: string | null;
  serial_number: number | null;
  title: string;
  canAssignBrand?: boolean;
  brandName?: string;
  preferredDomain?: string;
  preferredUrl?: string;
  description: string | null;
  slug: string;
  public_origin: string; public_username: string;
  status: string;
  is_published: boolean;
  productsCount: number;
  redirectLinksCount: number;
  digitalProductsCount: number;
  catalogueCount?:number;
  clicks: number;
  issues: { id: number; title: string; status: "broken" | "warning" }[];
  healthy: number;
};

function anchorMenu(event: React.ToggleEvent<HTMLDivElement>) {
  const menu = event.currentTarget;
  if (event.newState !== "open") return;
  const trigger = menu.previousElementSibling!;
  function position() {
    const rect = trigger.getBoundingClientRect();
    const above = rect.top - 12;
    const below = window.innerHeight - rect.bottom - 12;
    const flip = below < menu.scrollHeight + 2 && above > below;
    menu.style.maxHeight = Math.max(0, flip ? above : below) + "px";
    menu.style.left = Math.max(6, rect.right - menu.offsetWidth) + "px";
    menu.style.top = (flip ? rect.top - menu.offsetHeight - 6 : rect.bottom + 6) + "px";
  }
  position();
  window.addEventListener("scroll", position, true);
  window.addEventListener("resize", position);
  menu.addEventListener("beforetoggle", () => {
    window.removeEventListener("scroll", position, true);
    window.removeEventListener("resize", position);
  }, { once: true });
}

export default function PagesTable({
  monitor,
  showProducts,
  pages,
  brands,
  domains,
  planLimit,
  initialActiveCount,
  activateAll,
  deactivateAll,
}: {
  monitor: boolean;
  showProducts: boolean;
  pages: PageRow[];
  brands?: AssignmentBrand[];
  domains?: AssignmentDomain[];
  planLimit: number;
  initialActiveCount: number;
  activateAll: () => Promise<void>;
  deactivateAll: () => Promise<void>;
}) {
  const [checked, setChecked] = useState<number[]>([]);
  const [assignment, setAssignment] = useState<{
    ids: number[]; brand: string; domain: string | null; expectedDomain?:string;
    pages: { title: string; url: string; conflict: boolean }[];
  } | null>(null);
  const [assigning, setAssigning] = useState(false);
  async function bulkAssignment(selection: { ids: number[]; brand: string; domain: string | null }, preview: boolean) {
    setAssigning(true);
    setError(null);
    if (preview) setAssignment(null);
    try {
      const response = await fetch("/api/pages", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids:selection.ids,brand:selection.brand,domain:selection.domain,expectedDomain:assignment?.expectedDomain,preview }),
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error);
      if (preview) setAssignment({ ...selection, expectedDomain:result.expectedDomain,pages: result.pages });
      else {window.alert(selection.ids.length+" pages updated.");window.location.reload();}
    } catch (error) {
      setError(error instanceof Error ? error.message : "Assignment failed.");
    } finally {
      setAssigning(false);
    }
  }

  const [search, setSearch] = useState("");
  const [copied, setCopied] = useState("");
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  const activeCount = initialActiveCount;
  const [error, setError] = useState<string | null>(null);
  const [bulkPending, setBulkPending] = useState<"activate" | "deactivate" | null>(null);

  const [issuesOnly, setIssuesOnly] = useState(false);
  const [selection, setHidden] = useState<string[] | null>(null);
  const hidden = selection ?? (mounted ? savedColumns() : optionalActions);
  const [sort, setSort] = useState({ key: "", direction: 1 });

  function toggleColumn(key: string) {
    const next = hidden.includes(key) ? hidden.filter(item => item !== key) : [...hidden, key];
    setHidden(next);
    try { localStorage.setItem("pages.hidden.v2", "1"); localStorage.setItem("pages.hidden", JSON.stringify(next)); } catch { /* Session only */ }
  }

  const columns = [
    { key: "number", label: "Page No", value: (p: PageRow) => p.page_id ?? String(p.serial_number ?? p.id) },
    { key: "title", label: "Page Title", value: (p: PageRow) => p.title },
    { key: "content", label: "Content", value: (p: PageRow) => p.productsCount + p.redirectLinksCount + p.digitalProductsCount+(p.catalogueCount??0) },
    ...(showProducts ? [{ key: "products", label: "Products", value: (p: PageRow) => p.productsCount }] : []),
    { key: "clicks", label: "Clicks", value: (p: PageRow) => p.clicks },
    ...(monitor ? [{ key: "links", label: "Link Health", value: (p: PageRow) => p.issues.length || (p.healthy < p.productsCount ? -1 : 0) }] : []),
    { key: "status", label: "Status", value: publicationLabel },
    ...(brands ? [
      { key: "brand", label: "Brand", value: (p: PageRow) => p.brandName ?? "Unassigned" },
      { key: "domain", label: "Preferred public domain", value: (p: PageRow) => p.preferredDomain ? brandedHostname(p.preferredDomain) : "Standard" },
    ] : []),
    { key: "url", label: "Page URL", value: (p: PageRow) => p.preferredUrl ?? publicPageUrl(p) },
    ...optionalActions.map(key => ({ key, label: actionLabels[key], value: () => "" })),
  ];
  const visible = columns.filter(c => !hidden.includes(c.key));
  const selected = visible.find(c => c.key === sort.key);
  const issues = pages.filter(p => p.issues.length);
  const q = search.trim().toLowerCase();
  const filtered = (issuesOnly ? issues : pages).filter(p =>
    p.title.toLowerCase().includes(q) || (p.page_id ?? "").toLowerCase().includes(q));
  if (selected) {
    filtered.sort((a, b) => sort.direction * String(selected.value(a)).localeCompare(
      String(selected.value(b)), undefined, { numeric: true, sensitivity: "base" }));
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
          {["All pages", "Pages with link issues"].map((label, index) => (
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
            <button aria-label="Columns" title="Columns" popoverTarget="page-columns" className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-bold">
              <span className="material-symbols-outlined">view_column</span>
            </button>
            <div id="page-columns" popover="auto" onToggle={anchorMenu} className="fixed inset-auto m-0 overflow-auto rounded-xl border border-gray-200 p-5 shadow-xl">
              <strong>Visible columns</strong>
              {columns.map(c => (
                <label key={c.key} className="flex cursor-pointer items-center justify-between gap-6 py-2 text-sm">
                  {c.label}
                  <input type="checkbox" role="switch" checked={!hidden.includes(c.key)}
                    disabled={visible.length === 1 && visible[0] === c}
                    className="peer sr-only" onChange={() => toggleColumn(c.key)} />
                  <span className="relative h-5 w-9 rounded-full bg-gray-300 after:absolute after:left-0.5 after:top-0.5 after:size-4 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-primary peer-checked:after:translate-x-4 peer-focus-visible:ring-2 peer-disabled:opacity-50" />
                </label>
              ))}
            </div>
          </div>
        </div>

        {brands && brands.length>0 && <label className="block px-4 py-2 text-sm"><input type="checkbox" checked={checked.length>0 && filtered.filter(p=>p.canAssignBrand).every(p=>checked.includes(p.id))} onChange={e=>{setAssignment(null);setChecked(e.target.checked?filtered.filter(p=>p.canAssignBrand).map(p=>p.id):[])}}/> Select all displayed pages · Assign Brand</label>}
        {brands && brands.length > 0 && checked.length > 0 && <div className="space-y-3 border-t p-4 text-sm">
          <form className="flex flex-wrap items-end gap-3" onChange={() => setAssignment(null)} onSubmit={event => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            void bulkAssignment({ ids: checked, brand: String(form.get("brand") || ""), domain: String(form.get("brandDomain") || "") || null }, true);
          }}>
            <BrandAssignment brands={brands} domains={domains ?? []} slug="" />
            <button disabled={assigning} className="rounded-lg border px-3 py-2">Review assignment ({checked.length})</button>
          </form>
          {assignment && <div className="space-y-2">
            <p>{assignment.ids.length} selected · {brands.find(b=>b.id===assignment.brand)?.name || "Remove brand"} · Landing page branding will update. {assignment.domain==="keep"?"Public addresses retained.":"Change sharing addresses and retain permanent URLs."}</p><ul>{assignment.pages.map((page, index) => <li key={index} className="break-all">
              {page.title} · {page.url}{page.conflict && <strong className="text-red-700"> · Path unavailable</strong>}
            </li>)}</ul>
            <button disabled={assigning || assignment.pages.some(page => page.conflict)}
              onClick={() => void bulkAssignment(assignment, false)} className="rounded-lg bg-primary px-3 py-2 font-bold text-white disabled:opacity-50">
              Confirm assignment
            </button>
          </div>}
        </div>}
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-gray-50/50 text-xs font-bold uppercase tracking-wider text-gray-500">
                {!!brands?.length && <th className="px-4" scope="col">Select</th>}
                {visible.map(c => (
                  <th key={c.key} className="px-4 py-4" aria-sort={selected !== c ? "none" : sort.direction === 1 ? "ascending" : "descending"}>
                    {c.key in actionLabels ? c.label : <button className="whitespace-nowrap uppercase hover:text-primary" onClick={() =>
                      setSort({key: c.key, direction: selected === c ? -sort.direction : ["links", "clicks"].includes(c.key) ? -1 : 1})}>
                      {c.label} {selected !== c ? "↕" : sort.direction === 1 ? "↑" : "↓"}
                    </button>}
                  </th>
                ))}
                <th className="px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filtered.map((page) => {
                const editor = `/dashboard/pages/${page.id}`;
                const hrefs = {
                  preview: `${editor}?preview=1`,
                  edit: editor,
                  qr: `/api/pages/${page.id}/qr-code`,
                  view: page.preferredUrl ?? publicPageUrl(page),
                };
                const url = hrefs.view;
                function renderAction(key: ActionKey) {
                  if (key === "view" && !page.is_published) return "—";
                  const newTab = key === "preview" || key === "view";
                  const icons = { preview: "visibility", edit: "tune", qr: "download", view: "open_in_new" };
                  return (
                    <a href={hrefs[key]} target={newTab ? "_blank" : undefined}
                      rel={newTab ? "noopener noreferrer" : undefined}
                      className={`${key === "qr" ? "download-qr-png" : ""} flex w-fit items-center gap-1.5 whitespace-nowrap rounded-lg bg-primary/5 px-3 py-1.5 text-xs font-bold text-primary hover:bg-primary/10`}>
                      <span aria-hidden="true" className="material-symbols-outlined text-sm">{icons[key]}</span>
                      {actionLabels[key]}
                    </a>
                  );
                }
                return (
                  <tr key={page.id} className="group transition-colors hover:bg-orange-50/30">
                    {!!brands?.length && <td className="px-4">
                      {page.canAssignBrand && <input aria-label={`Select ${page.title}`} type="checkbox" checked={checked.includes(page.id)} onChange={event => {
                        setAssignment(null);
                        setChecked(event.target.checked ? [...checked, page.id] : checked.filter(id => id !== page.id));
                      }} />}
                    </td>}
                    {visible.map(({key}) => (
                      <td key={key} className="px-4 py-4 text-sm text-slate-700">
                        {key === "number" && (page.page_id ?? `P${page.serial_number ?? page.id}`)}
                        {key === "brand" && (page.brandName ?? "Unassigned")}
                        {key === "domain" && (page.preferredDomain ? brandedHostname(page.preferredDomain) : "Standard")}
                        {key === "title" && <a className="font-bold hover:text-primary" href={`/dashboard/pages/${page.id}`}>{page.title}</a>}
                        {key === "content" && <span className="text-xs">{[
                          showProducts && page.productsCount && "Products",
                          page.redirectLinksCount && `${page.redirectLinksCount} redirects`,
                          page.catalogueCount && `${page.catalogueCount} listings`,
                          page.digitalProductsCount && `${page.digitalProductsCount} digital`,
                        ].filter(Boolean).join(" · ") || "—"}</span>}
                        {key === "products" && page.productsCount}
                        {key === "clicks" && page.clicks.toLocaleString()}
                        {key === "links" && (page.issues.length ?
                          <details className="text-xs">
                            <summary className="cursor-pointer whitespace-nowrap font-bold">
                              {(["broken", "warning"] as const).map(status => {
                                const count = page.issues.filter(issue => issue.status === status).length;
                                return count ? <span key={status} className={status === "broken" ? "text-red-700" : "text-amber-700"}>{count} {status}{status === "warning" && count > 1 ? "s" : ""} </span> : null;
                              })}
                            </summary>
                            {page.issues.map(issue => <a key={issue.id} className="block py-1 underline" href={"/dashboard/links-products?filter=attention&product=" + issue.id}>Review {issue.title} ({issue.status})</a>)}
                          </details> : !page.productsCount ? "—" : page.healthy === page.productsCount ?
                          <span className="text-green-700">Healthy</span> : "Unchecked")}
                        {key === "url" && (
                          <div className="flex items-center gap-2">
                            <a className="w-52 break-all text-blue-700 underline" href={hrefs.view} target="_blank" rel="noopener">{url}</a>
                            <button type="button" className="rounded-lg border px-2 py-1"
                              aria-label={`Copy URL for ${page.title}`} onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(url);
                                  setCopied(url);
                                  setTimeout(() => setCopied(current => current === url ? "" : current), 2000);
                                } catch {
                                  window.prompt("Copy page URL", url);
                                }
                              }}>{copied === url ? "Copied" : "Copy"}</button>
                          </div>
                        )}
                        {key === "status" && (
                          <PagePublicationButton pageId={page.id} isPublished={page.is_published} pageTitle={page.title} />
                        )}
                        {key in actionLabels && renderAction(key as ActionKey)}
                      </td>
                    ))}
                    <td className="px-4 py-4 text-right">
                      <button popoverTarget={`actions-${page.id}`} aria-label={`More actions for ${page.title}`}
                        className="rounded-lg border border-orange-200 px-3 py-1 font-bold text-orange-600 hover:bg-orange-50">•••</button>
                      <div popover="auto" onToggle={anchorMenu} id={`actions-${page.id}`} className="fixed inset-auto m-0 overflow-auto rounded-xl border border-orange-100 p-4 shadow-xl">
                        <div className="flex flex-col items-start gap-2">
                          <strong className="max-w-56 truncate">{page.title}</strong>
                          {renderAction("qr")}
                          {page.is_published && renderAction("view")}
                          {renderAction("edit")}
                          {renderAction("preview")}
                          <DeletePageButton pageId={page.id} title={page.title}
                            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-bold text-red-600 hover:bg-red-50">
                            <span aria-hidden="true" className="material-symbols-outlined text-sm">delete</span>
                            Delete Page
                          </DeletePageButton>
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={visible.length + (brands?.length ? 2 : 1)} className="px-6 py-10 text-center text-gray-500">
                    {pages.length === 0 ? "No pages found. Create one to get started!" : issuesOnly && !q ? "No pages with link issues." : "No pages match your search."}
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
