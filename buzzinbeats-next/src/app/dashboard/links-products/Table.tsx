"use client";

import AssignSelection from "@/components/AssignSelection";
import type { AssignmentBrand, AssignmentDomain } from "@/components/BrandAssignment";
import { Fragment, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { linksProductsUrl, redirectIcons } from "@/lib/links-products";
import type { Flags } from "@/lib/features";
import { recheck, findOffers, approveOffer, replaceLinks } from "@/lib/data/master-links";
import { attachToPage, checkRedirect, detachDraftProduct, editItem, recheckItems, saveAffiliateUrls } from "./actions";
import type { LinkItem } from "./page";

const tabs = [["all", "All Items"], ["products", "Affiliate Products"], ["direct", "Direct Links"],
  ["external", "External Links"], ["links", "Links"], ["attention", "Needs Attention"]];
const columns = [
  ["Destination URL", "destination", "destination_desc"], ["Brand", "brand", "brand_desc"],
  ["Link Health", "health", "health_asc"], ["Connected Pages", "pages_desc", "pages_asc"],
  ["Clicks", "performance", "clicks_asc"], ["Last Checked", "checked", "checked_asc"], ["Status", "status", "status_desc"],
] as const;
const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2";
const primary = "rounded-lg bg-primary px-4 py-2 font-bold text-white disabled:opacity-50";
const action = "font-semibold text-orange-700 hover:underline disabled:opacity-50";
const cell = "px-3 py-3";
const kindNames = { products: "Affiliate product", direct: "Direct link", external: "External link" };
type Panel = "pages" | "health" | "title" | "description" | "image_path" | "destination_url" | "status" | "icon_name";

function Icon({ name }: { name: string }) {
  return <span aria-hidden="true" className="material-symbols-outlined !text-[18px]">{name}</span>;
}

function Thumbnail({ item }: { item: LinkItem }) {
  const [failed, setFailed] = useState(false);
  return <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-lg bg-orange-50 text-orange-700">
    {item.image && !failed
      // eslint-disable-next-line @next/next/no-img-element
      ? <img src={item.image} alt="" className="size-full object-cover" onError={() => setFailed(true)} />
      : <Icon name={item.icon_name || (item.kind === "products" ? "inventory_2" : "link")} />}
  </span>;
}

function healthStyle(health: string) {
  if (["healthy", "redirected"].includes(health)) return "bg-emerald-50 text-emerald-800";
  if (health === "broken") return "bg-rose-50 text-rose-800";
  if (["checking", "unchecked", "not monitored"].includes(health)) return "bg-slate-100 text-slate-600";
  return "bg-amber-50 text-amber-800";
}

function displayDate(date: string | null) {
  return date ? new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(new Date(date)) + " UTC" : "—";
}

export default function DashboardTable({ items, counts, filter, sort, page, size, selected, flags, eligiblePages, history, brands, domains, search }: {
  items: LinkItem[]; counts: Record<string, number>; filter: string; sort: string; page: number; size: number;
  selected: string | null; flags: Flags; eligiblePages: { id: number; title: string; url: string | null }[];
  search: { q: string; connected: string; before: string; health: string };
  brands: AssignmentBrand[]; domains: AssignmentDomain[];
  history: Record<string, { when: string; links: string[] }[]>;
}) {
  const router = useRouter();
  const [expanded, setExpanded] = useState<{ id: string; panel: Panel } | null>(selected ? { id: selected, panel: "health" } : null);
  const [selection, setSelection] = useState<string[]>([]);
  const [hidden, setHidden] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const [busy, start] = useTransition();
  const saving = useRef(false);
  const destinationInput = useRef<HTMLInputElement>(null);
  const [offers, setOffers] = useState<Awaited<ReturnType<typeof findOffers>>>([]);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        const stored: unknown = JSON.parse(localStorage.getItem("links-products-columns") ?? "[]");
        if (Array.isArray(stored)) setHidden(stored.filter((value) => typeof value === "string"));
      } catch {}
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    if (!flags.health) return;
    const timer = setInterval(() => { if (!document.hidden && !expanded) router.refresh(); }, 30_000);
    return () => clearInterval(timer);
  }, [flags.health, expanded, router]);
  const activeColumns = columns.filter(([label]) => !hidden.includes(label));
  const base = { ...Object.fromEntries(Object.entries(search).filter(([, value]) => value)), filter, sort, size: String(size), page: String(page) };
  const sortUrl = (first: string, second: string) => linksProductsUrl({ ...base, sort: sort === first ? second : first, page: "1" });
  const filterUrl = (value: string) => linksProductsUrl({ ...base, filter: value, page: "1" });
  const editable = (item: LinkItem) => item.kind === "products" ? flags.products : flags.redirects;
  const open = (item: LinkItem, panel: Panel) => {
    setOffers([]);
    setExpanded({ id: item.item_key, panel });
  };
  function run(task: () => Promise<{ error?: string; message?: string }>, close = false) {
    if (saving.current) return;
    saving.current = true;
    setNotice("");
    start(async () => {
      try {
        const result = await task();
        setNotice(result.error ?? result.message ?? "Saved.");
        if (!result.error) {
          if (close) setExpanded(null);
          router.refresh();
        }
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "Could not finish this action.");
      } finally { saving.current = false; }
    });
  }

  return (
    <section className="mx-auto max-w-[100rem] space-y-5 text-sm text-slate-700">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-950">Links &amp; Products</h1>
        {(flags.redirects || flags.products) && <details className="relative z-10">
          <summary className={primary + " cursor-pointer list-none"}>+ Add New</summary>
          <div className="absolute right-0 mt-2 grid w-52 gap-2 rounded-xl border border-orange-100 bg-white p-3 shadow-lg">
            {flags.redirects && flags.create && <Link href="/dashboard/pages/create?mode=direct" className={action}>Direct link</Link>}
            {eligiblePages.length > 0 && <form className="grid gap-2" onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const id = Number(form.get("page"));
              const add = form.get("add") === "product" ? "product" : "external";
              if (eligiblePages.some((entry) => entry.id === id)) router.push(`/dashboard/pages/${id}?add=${add}`);
            }}>
              <select name="add" className={input} aria-label="Item type">
                {flags.products && <option value="product">Affiliate product</option>}
                {flags.redirects && <option value="external">External link</option>}
              </select>
              <select name="page" className={input} aria-label="Content page" required defaultValue="">
                <option value="" disabled>Choose a content page</option>
                {eligiblePages.map((entry) => <option key={entry.id} value={entry.id}>{entry.title}</option>)}
              </select>
              <button className={action + " text-left"}>Continue to editor</button>
            </form>}
            {!eligiblePages.length && <Link href={flags.create ? "/dashboard/pages/create" : "/dashboard/pages"} className={action}>Choose a content page</Link>}
          </div>
        </details>}
      </header>
      <div className="flex flex-wrap gap-2">
        {[["all", "Total Items", "inventory_2"], ["healthy", "Healthy", "check_circle"],
          ["warnings", "Warnings", "warning"], ["broken", "Broken", "link_off"]].filter(([key]) => key in counts).map(([key, label, icon]) =>
          <Link key={key} href={filterUrl(key)} aria-current={filter === key ? "true" : undefined}
            className={`flex items-center gap-2 rounded-xl border px-3 py-2 ${filter === key ? "border-orange-200 bg-orange-50" : "border-slate-200 bg-white"}`}>
            <span className="flex text-primary"><Icon name={icon} /></span>
            {label} <strong className="text-slate-950">{counts[key]}</strong>
          </Link>)}
      </div>
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <nav aria-label="Item filters" className="flex gap-1 overflow-x-auto border-b border-slate-200 px-3">
          {tabs.filter(([key]) => key in counts && (key !== "links" || filter === "links")).map(([key, label]) =>
            <Link key={key} href={filterUrl(key)} aria-current={filter === key ? "page" : undefined}
              className={`flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 font-semibold ${filter === key ? "border-primary text-orange-800" : "border-transparent text-slate-600 hover:text-orange-800"}`}>
              {label}<span className="rounded-full bg-slate-100 px-1.5 text-xs">{counts[key]}</span>
            </Link>)}
        </nav>
        <form className="flex flex-wrap items-end gap-2 px-3 pt-3" onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          router.push(linksProductsUrl({ filter, sort, size: String(size), ...Object.fromEntries(
            Array.from(form.entries()).filter(([, value]) => String(value).trim()).map(([name, value]) => [name, String(value)]),
          ) }), { scroll: false });
        }}>
          <input aria-label="Search links and products" name="q" type="search" placeholder="Search items, URLs or pages"
            defaultValue={search.q} maxLength={180} className="min-w-48 flex-1 rounded-lg border border-slate-200 px-3 py-2" />
          <details className="relative z-10">
            <summary className="cursor-pointer rounded-lg border border-slate-200 px-3 py-2">Filters</summary>
            <div className="absolute right-0 mt-1 grid w-52 gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
              <label>Connected page<select className={input} name="connected" defaultValue={search.connected}>
                <option value="">Any page</option>
                {eligiblePages.map((entry) => <option value={entry.id} key={entry.id}>{entry.title}</option>)}
              </select></label>
              {flags.health && <>
                <label>Health status<select className={input} name="health" defaultValue={search.health}>
                  <option value="">Any status</option>
                  {["healthy", "redirected", "access restricted", "rate limited", "temporary issue", "unverified", "broken", "unchecked", "not monitored"].map((status) =>
                    <option className="capitalize" key={status}>{status}</option>)}
                </select></label>
                <label>Checked by<input className={input} type="date" name="before" defaultValue={search.before} /></label>
              </>}
            </div>
          </details>
          <button className={action + " rounded-lg border border-orange-100 px-3 py-2"}>Apply</button>
          {Object.values(search).some(Boolean) && <Link className={action + " px-2 py-2"} href={linksProductsUrl({ filter, sort, size: String(size) })}>Clear</Link>}
        </form>
        <div className="flex flex-wrap items-center gap-3 px-3 py-3">
          <label className="flex items-center gap-2">Sort
            <select className="rounded-lg border border-slate-200 p-1.5" value={sort}
              onChange={(event) => router.push(linksProductsUrl({ ...base, sort: event.target.value, page: "1" }), { scroll: false })}>
              <option value="date_desc">Newest first</option><option value="date_asc">Oldest first</option>
              {columns.flatMap(([name, first, second]) => [<option key={first} value={first}>{name} {["Clicks", "Connected Pages", "Link Health", "Last Checked"].includes(name) ? "↓" : "↑"}</option>,
                <option key={second} value={second}>{name} {["Clicks", "Connected Pages", "Link Health", "Last Checked"].includes(name) ? "↑" : "↓"}</option>])
                .filter((option) => flags.health || !/^(health|checked)/.test(option.props.value))}
              <option value="name">Name A–Z</option><option value="name_desc">Name Z–A</option>
              <option value="kind">Item type A–Z</option><option value="kind_desc">Item type Z–A</option>
            </select>
          </label>
          {selection.length > 0 && <span>{selection.length} selected</span>}
          {flags.health && <button type="button" className={action} disabled={busy}
            onClick={() => run(() => recheckItems(selection.length ? selection : undefined))}>
            {selection.length ? "Recheck selected items" : "Recheck problematic links"}
          </button>}
          <details className="relative z-10 ml-auto">
            <summary className="cursor-pointer rounded-lg border border-slate-200 px-3 py-2 font-semibold">Columns</summary>
            <div className="absolute right-0 mt-1 grid min-w-44 gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
              {columns.map(([name]) => <label key={name} className="flex items-center gap-2">
                <input type="checkbox" checked={!hidden.includes(name)} onChange={() => {
                  const next = hidden.includes(name) ? hidden.filter((entry) => entry !== name) : [...hidden, name];
                  setHidden(next);
                  localStorage.setItem("links-products-columns", JSON.stringify(next));
                }} />{name}</label>)}
            </div>
          </details>
        </div>
        {flags.pages && flags.branding && selection.length > 0 && <div className="px-3 pb-3">
          <AssignSelection key={selection.join(",")} items={Array.from(new Map(items.filter((item) => selection.includes(item.item_key))
            .flatMap((item) => item.pages.map((ref) => [ref.id, { id: ref.id, title: ref.title }] as const))).values())}
            brands={brands} domains={domains} />
        </div>}
        {notice && <p role="status" className="border-t border-orange-100 bg-orange-50 px-4 py-2">{notice}</p>}
        <div tabIndex={0} role="region" aria-label="Links and products table" className="overflow-x-auto">
          <table className="w-full min-w-[46rem] text-left">
            <thead className="border-y border-slate-200 bg-slate-50 text-xs text-slate-600">
              <tr>
                <th className={cell}><input type="checkbox" aria-label="Select all visible items" checked={items.length > 0 && items.every((item) => selection.includes(item.item_key))}
                  onChange={(event) => setSelection(event.target.checked ? items.map((item) => item.item_key) : [])} /></th>
                <th className={cell}><Link href={sortUrl("name", "name_desc")}>Item ↕</Link></th>
                {activeColumns.map(([label, first, second]) => <th key={label} className={cell + " whitespace-nowrap"}>
                  {(!flags.health && /^(health|checked)/.test(first)) ? label : <Link href={sortUrl(first, second)}>{label} ↕</Link>}
                </th>)}
                <th className={cell}>Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((item) => {
                const isOpen = expanded?.id === item.item_key;
                const edit = editable(item);
                const health = item.checking ? "checking" : item.health;
                const firstPage = item.pages[0];
                const destination = item.links[0];
                const panel = isOpen ? expanded.panel : null;
                const field = panel !== "health" && panel !== "pages" ? panel : null;
                const product = item.kind === "products";
                const pencil = (label: string, panel: Panel) => edit &&
                  (panel !== "title" || item.kind !== "direct" || flags.create) && <button type="button" className="ml-1 inline-flex p-1 text-orange-700"
                  aria-label={label} onClick={() => open(item, panel)}><Icon name="edit" /></button>;
                const values: Record<string, React.ReactNode> = {
                  "Destination URL": <div className="flex min-w-36 items-center">
                    <span className="block max-w-44 truncate" title={destination}>{destination || "—"}</span>{pencil("Edit destination", "destination_url")}
                    {item.links.length > 1 && <span className="ml-1 text-xs">+{item.links.length - 1}</span>}
                  </div>,
                  "Brand": item.brand || "—",
                  "Link Health": <button type="button" onClick={() => open(item, "health")}
                    className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${healthStyle(health)}`}>{health}</button>,
                  "Connected Pages": <button type="button" className={action + " whitespace-nowrap"} onClick={() => open(item, "pages")}>{item.page_count} {item.page_count === 1 ? "page" : "pages"}</button>,
                  "Clicks": item.clicks.toLocaleString("en"),
                  "Last Checked": <span className="text-xs">{displayDate(item.checked_at)}</span>,
                  "Status": <span className="capitalize">{item.activation ?? "—"}{item.kind === "direct" && pencil("Edit activation status", "status")}</span>,
                };
                return <Fragment key={item.item_key}>
                  <tr className="align-middle hover:bg-orange-50/30">
                    <td className={cell}><input type="checkbox" aria-label={`Select ${item.title}`} checked={selection.includes(item.item_key)}
                      onChange={(event) => setSelection(event.target.checked ? [...selection, item.item_key] : selection.filter((key) => key !== item.item_key))} /></td>
                    <th scope="row" className={cell + " min-w-48"}>
                      <div className="flex items-center gap-2"><Thumbnail key={item.image} item={item} />
                        <div><div className="flex items-center font-bold text-slate-950">{item.title}{pencil("Edit title", "title")}</div>
                          <span className="text-xs font-normal text-slate-500">{kindNames[item.kind]}</span></div>
                      </div>
                    </th>
                    {activeColumns.map(([label]) => <td className={cell} key={label}>{values[label]}</td>)}
                    <td className={cell}>
                      <details className="min-w-20">
                        <summary aria-label={`Actions for ${item.title}`} className="cursor-pointer list-none text-slate-600"><Icon name="more_horiz" /></summary>
                        <div className="grid min-w-32 gap-2 py-2 text-xs">
                          {edit && <><button className={action + " text-left"} onClick={() => open(item, "destination_url")}>Change destination</button>
                            <button className={action + " text-left"} onClick={() => open(item, "description")}>Edit description</button>
                            <button className={action + " text-left"} onClick={() => open(item, "image_path")}>Change image</button>
                            {!product && <button className={action + " text-left"} onClick={() => open(item, "icon_name")}>Use an icon</button>}</>}
                          {destination && /^https?:\/\//i.test(destination) && <>
                            <a className={action} href={destination} target="_blank" rel="noreferrer">Open destination</a>
                            <button className={action + " text-left"} onClick={() => void navigator.clipboard.writeText(destination).then(() => setNotice("Destination copied."), () => setNotice("Could not copy the destination."))}>Copy destination</button>
                          </>}
                          <button className={action + " text-left"} onClick={() => open(item, "pages")}>Manage connected pages</button>
                          {item.kind === "direct" && firstPage?.url && <>
                            <button className={action + " text-left"} onClick={() => void navigator.clipboard.writeText(firstPage.url!).then(() => setNotice("Shareable URL copied."), () => setNotice("Could not copy the shareable URL."))}>Copy shareable URL</button>
                            {flags.pages && <a className={action} href={`/api/pages/${firstPage.id}/qr-code`}>Download QR</a>}
                          </>}
                          {flags.branding && <button className={action + " text-left"} onClick={() => open(item, "pages")}>Manage brand assignment</button>}
                        </div>
                      </details>
                    </td>
                  </tr>
                  {isOpen && <tr><td colSpan={activeColumns.length + 3} className="bg-orange-50/40 p-4">
                    <div className="sticky left-3 max-w-[calc(100vw-4rem)] space-y-3 sm:max-w-lg">
                      <button type="button" className={action + " float-right"} onClick={() => setExpanded(null)}>Close</button>
                      {expanded.panel === "pages" && <>
                        <h2 className="font-bold">Connected pages</h2>
                        {item.kind === "direct" && firstPage?.url && <p className="break-all">Permanent address · <a href={firstPage.url} className={action}>{firstPage.url}</a></p>}
                        {item.preferredAddress && <p className="break-all">Preferred branded address · <a href={item.preferredAddress} className={action}>{item.preferredAddress}</a></p>}
                        {flags.branding && <Link href="/dashboard/brands-domains" className={action}>Manage domains</Link>}
                        {flags.pages && flags.branding && <AssignSelection items={item.pages.map((ref) => ({ id: ref.id, title: ref.title }))}
                          brands={brands} domains={domains} />}
                        {!item.pages.length && <p>No connected pages.</p>}
                        <ul className="divide-y divide-orange-100">{item.pages.map((ref) => <li key={ref.placement} className="flex flex-wrap items-center gap-3 py-2">
                          <span className="mr-auto font-semibold">{ref.title} <span className="text-xs font-normal">{ref.brand || ""} · {item.kind === "products" ? (ref.live ? "Published placement" : "Draft placement") : ref.is_published ? "Published page" : "Draft page"}</span></span>
                          {flags.pages && <Link className={action} href={`/dashboard/pages/${ref.id}${item.kind === "products" ? "?product=" + ref.placement : ""}`}>Open editor</Link>}
                          {item.kind === "products" && edit && !ref.live && !ref.has_clicks &&
                            <button type="button" disabled={busy} className={action} onClick={() => {
                              if (confirm("Detach this product from the page draft?")) run(() => detachDraftProduct(ref.placement));
                            }}>Detach draft</button>}
                          {ref.url && <a className={action} href={ref.url} target="_blank" rel="noreferrer">View page</a>}
                        </li>)}</ul>
                        {item.kind === "products" && edit && eligiblePages.some((ref) => !item.pages.some((attached) => attached.id === ref.id)) &&
                          <form onSubmit={(event) => {
                            event.preventDefault();
                            const form = new FormData(event.currentTarget);
                            run(async () => { await attachToPage(firstPage.placement, form); return { message: "Attached to the page draft." }; });
                          }} className="flex gap-2">
                            <select className={input} name="page_id" aria-label="Attach to page" required defaultValue="">
                              <option disabled value="">Choose an eligible page</option>
                              {eligiblePages.filter((ref) => !item.pages.some((attached) => attached.id === ref.id)).map((ref) => <option key={ref.id} value={ref.id}>{ref.title}</option>)}
                            </select>
                            <button className={primary} disabled={busy}>Attach to draft</button>
                          </form>}
                      </>}
                      {expanded.panel === "health" && <>
                        <h2 className="font-bold capitalize">{health}</h2>
                        <p>Last checked · {displayDate(item.checked_at)}</p>
                        <ul className="space-y-2">{item.links.map((url, index) => {
                          const result = item.results.find((entry) => entry.url === url);
                          return <li key={index} className="break-all rounded-lg bg-white p-2">
                            <p>{url}</p>{result && <p className="capitalize">{result.status}{result.code ? ` · HTTP ${result.code}` : ""}{result.reason ? ` · ${result.reason}` : ""}</p>}
                            {edit && item.kind === "products" && result?.status === "broken" && item.discoverable?.includes(url) && <button disabled={busy} className={action} onClick={() => run(async () => {
                              const found = await findOffers(item.id, item.revision, index);
                              setOffers(found);
                              return { message: found.length ? "Review the available replacements." : "No verified replacement is available." };
                            })}>Smart Recovery</button>}
                          </li>;
                        })}</ul>
                        {offers.map(({ offer, proof }) => <div key={proof} className="rounded-lg bg-white p-2">
                          <strong>{offer.item.title}</strong><p className="break-all">{offer.item.url}</p>
                          <button className={action} disabled={busy} onClick={() => run(async () => {
                            await approveOffer(offer, proof);
                            return { message: "Replacement saved." };
                          }, true)}>Approve replacement</button>
                        </div>)}
                        {history[item.item_key]?.length > 0 && <details>
                          <summary>Previous destinations</summary>
                          {history[item.item_key].map((event, index) => <div className="break-all border-t py-2" key={index}>
                            <p>{displayDate(event.when)}</p><p>{event.links.join(" · ")}</p>
                            {edit && product && <button disabled={busy} className={action} onClick={() => run(async () => {
                              await replaceLinks(item.id, item.revision, event.links, "restore");
                              return { message: "Restored and queued for verification." };
                            }, true)}>Restore destinations</button>}
                          </div>)}
                        </details>}
                        <div className="flex flex-wrap gap-3">
                          {flags.health && item.health !== "not monitored" && <button className={action} disabled={busy} onClick={() => run(async () =>
                            ({ message: (item.kind === "products" ? await recheck(item.id) : await checkRedirect(item.id)) ? "Check queued." : "No check queued. Check your allowance or pending jobs." }))}>Recheck Link</button>}
                          {edit && <button className={action} onClick={() => open(item, "destination_url")}>Edit Destination</button>}
                          <button className={action} onClick={() => open(item, "pages")}>Connected pages</button>
                        </div>
                      </>}
                      {edit && field && <form key={field} className="space-y-3" onKeyDown={(event) => {
                          if (event.key === "Escape" && !busy) setExpanded(null);
                        }} onSubmit={(event) => {
                          event.preventDefault();
                          const form = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
                          run(() => product && field === "destination_url"
                            ? saveAffiliateUrls(item.id, item.revision, form.getAll("value").map(String))
                            : editItem(product ? "product" : "redirect", item.id, item.edit_token, field, form), true);
                        }}>
                          <h2 className="font-bold">{{ title: "Edit title", description: "Edit description", image_path: "Change thumbnail", destination_url: "Edit destination", status: "Edit activation status", icon_name: "Use an icon" }[field]}</h2>
                          {product && <p className="text-xs">Applies to all placements of this product.</p>}
                          {product && field !== "destination_url" && item.metadata_conflict &&
                            <label className="flex items-start gap-2"><input type="checkbox" name="resolve" />Replace different values for this field across placements.</label>}
                          {field === "destination_url" && (item.links.length ? item.links : [""]).map((link, index) =>
                            <label key={index} className="block">{product ? `Affiliate URL ${index + 1}` : "Destination URL"}
                              <input className={input} type="url" name="value" defaultValue={link} ref={index === 0 ? destinationInput : undefined} required autoFocus={index === 0} /></label>)}
                          {field === "destination_url" && !product && eligiblePages.some((ref) => ref.url) &&
                            <label className="block">Use a published BuzzinBeats page
                              <select className={input} defaultValue="" onChange={(event) => {
                                if (destinationInput.current && event.target.value) destinationInput.current.value = event.target.value;
                              }}>
                                <option value="">Choose a page</option>
                                {eligiblePages.filter((ref) => ref.url).map((ref) => <option value={ref.url!} key={ref.id}>{ref.title}</option>)}
                              </select></label>}
                          {field === "title" && <input className={input} aria-label="Title" name="value" defaultValue={item.metadata_conflict ? "" : item.title} required autoFocus />}
                          {field === "description" && <textarea className={input} aria-label="Description" name="value" defaultValue={item.description ?? ""} rows={3} autoFocus />}
                          {field === "status" && <select className={input} aria-label="Activation status" name="value" defaultValue={item.activation ?? "inactive"}><option value="active">Active</option><option value="inactive">Inactive</option></select>}
                          {field === "icon_name" && <label className="block">Choose an icon to display instead of the thumbnail.
                            <select className={input} name="value" defaultValue={item.icon_name || "open_in_new"}>
                              {Object.entries(redirectIcons).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
                            </select></label>}
                          {field === "image_path" && <input className={input} aria-label="Thumbnail image" name="image" type="file" accept="image/jpeg,image/png,image/webp,image/gif" required />}
                          <div className="flex items-center gap-3">
                            <button className={primary} disabled={busy}>{busy ? "Saving…" : field === "destination_url" && product && flags.health ? "Save & Check Link" : "Save"}</button>
                            {field === "destination_url" && !product && flags.health && item.health !== "not monitored" &&
                              <button className={action} name="check" value="yes" disabled={busy}>Save &amp; Check Link</button>}
                            <button type="button" className={action} disabled={busy} onClick={() => setExpanded(null)}>Cancel</button>
                          </div>
                        </form>}
                    </div>
                  </td></tr>}
                </Fragment>;
              })}
              {!items.length && <tr><td colSpan={activeColumns.length + 3} className="p-12 text-center text-slate-500">No matching items</td></tr>}
            </tbody>
          </table>
        </div>
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3">
          <label>Rows per page <select className="ml-2 rounded-lg border border-slate-200 p-1" value={size}
            onChange={(event) => router.push(linksProductsUrl({ ...base, size: event.target.value, page: "1" }), { scroll: false })}>
            {[25, 50, 100].map((value) => <option key={value}>{value}</option>)}
          </select></label>
          <nav aria-label="Pagination" className="flex items-center gap-3">
            {page > 1 && <Link className={action} href={linksProductsUrl({ ...base, page: String(page - 1) })}>Previous</Link>}
            <span>Page {page} of {Math.max(1, Math.ceil(counts[filter] / size))}</span>
            {page * size < counts[filter] && <Link className={action} href={linksProductsUrl({ ...base, page: String(page + 1) })}>Next</Link>}
          </nav>
        </footer>
      </div>
    </section>
  );
}
