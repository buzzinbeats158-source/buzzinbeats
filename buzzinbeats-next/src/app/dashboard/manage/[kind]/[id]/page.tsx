import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUser } from "@/lib/data/current-user";
import { customerFeatures } from "@/lib/data/features";
import { publicStorageUrl } from "@/lib/storage";
import { parseStringArray } from "@/lib/public-page/store-configs";
import { linksProductsPath } from "@/lib/links-products";
import { publicPageUrl } from "@/lib/public-page-url";
import ManageItemForms from "@/components/ManageItemForms";
import CopyTextButton from "@/components/CopyTextButton";
import LinkHealth from "@/components/LinkHealth";
import RecheckItemButton from "@/components/RecheckItemButton";
import type { LinkItem } from "@/app/dashboard/links-products/page";

export default async function ManageItemPage({ params }: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id: rawId } = await params;
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id < 1 || !["product", "link"].includes(kind)) notFound();
  const [user, flags] = await Promise.all([getCurrentUser(), customerFeatures()]);
  if (!user) redirect("/login");
  if ((kind === "product" && !flags.products) || (kind === "link" && !flags.redirects)) redirect("/dashboard");

  const db = createAdminClient();
  const rowKey = `${kind === "product" ? "product" : "redirect"}:${id}`;
  const { data: row, error } = await db.from("dashboard_link_items").select("*").eq("user_id", user.id).eq("item_key", rowKey).maybeSingle();
  if (error || !row) notFound();

  const { data: queueRows } = await db.from("dashboard_link_items")
    .select("item_key,id,kind,title,image_path,health,checking,revision,edit_token,metadata_conflict,clicks,page_count,checked_at,activation,brand,pages,destinations,description,icon_name")
    .eq("user_id", user.id).in("kind", flags.redirects ? ["products", "direct", "external"] : ["products"])
    .order("title").limit(80);
  const queue: LinkItem[] = (queueRows ?? []).map((candidate) => ({
    ...candidate,
    image: publicStorageUrl(candidate.image_path),
    links: parseStringArray(candidate.destinations),
    health: flags.health ? candidate.health : "not monitored",
    checking: false,
    checked_at: flags.health ? candidate.checked_at : null,
    results: [],
    pages: (candidate.pages ?? []).map((page: LinkItem["pages"][number]) => ({
      ...page,
      url: page.is_published && page.public_origin && page.public_username && page.slug ? publicPageUrl(page) : null,
    })),
  }));
  if (!queue.some((candidate) => candidate.item_key === rowKey)) queue.push({
    ...row,
    image: publicStorageUrl(row.image_path),
    links: parseStringArray(row.destinations),
    health: flags.health ? row.health : "not monitored",
    checking: Boolean(row.checking),
    checked_at: flags.health ? row.checked_at : null,
    results: row.results ?? [],
    pages: (row.pages ?? []).map((page: LinkItem["pages"][number]) => ({
      ...page,
      url: page.is_published && page.public_origin && page.public_username && page.slug ? publicPageUrl(page) : null,
    })),
  });
  const current = queue.find((candidate) => candidate.item_key === rowKey);
  if (!current) notFound();
  const position = queue.findIndex((candidate) => candidate.item_key === rowKey);
  const previous = queue[position - 1];
  const next = queue[position + 1];
  const history = kind === "product" && flags.health
    ? await db.from("link_events").select("previous,happened").eq("user_id", user.id).eq("master_id", id).not("previous", "is", null).order("id", { ascending: false }).limit(10)
    : kind === "link" && flags.health
      ? await db.from("redirect_health_events").select("result,happened").eq("redirect_id", id).eq("status", "destination changed").order("id", { ascending: false }).limit(10)
      : { data: [] };
  const product = current.kind === "products";
  const heading = product ? "Manage Product" : "Manage Link";
  const destination = current.links[0] ?? "";

  return <div className="mx-auto max-w-[1500px] space-y-5 pb-10">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div><nav className="mb-2 flex items-center gap-2 text-sm text-slate-500" aria-label="Breadcrumb"><Link href={linksProductsPath} className="font-semibold text-orange-800 hover:underline">Links &amp; Products</Link><span aria-hidden="true">›</span><span className="text-slate-800">{heading}</span></nav><h1 className="text-3xl font-extrabold tracking-tight text-slate-900">{heading}</h1><p className="mt-1 text-sm text-slate-500">Update destination, product details and connected page placements.</p></div>
      <div className="flex items-center gap-2"><Link aria-label="Previous item" aria-disabled={!previous} href={previous ? `/dashboard/manage/${previous.kind === "products" ? "product" : "link"}/${previous.id}` : "#"} className={`grid size-10 place-items-center rounded-xl border border-slate-200 bg-white text-xl ${previous ? "hover:border-primary hover:text-primary" : "pointer-events-none opacity-40"}`}>‹</Link><span className="whitespace-nowrap text-sm font-bold text-slate-600">{position + 1} of {queue.length}</span><Link aria-label="Next item" aria-disabled={!next} href={next ? `/dashboard/manage/${next.kind === "products" ? "product" : "link"}/${next.id}` : "#"} className={`grid size-10 place-items-center rounded-xl border border-slate-200 bg-white text-xl ${next ? "hover:border-primary hover:text-primary" : "pointer-events-none opacity-40"}`}>›</Link><Link href={linksProductsPath} className="ml-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50">Back to List</Link></div>
    </header>

    <div className="flex gap-3 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-3 shadow-sm" aria-label="Choose item">{queue.map((candidate) => <Link key={candidate.item_key} href={`/dashboard/manage/${candidate.kind === "products" ? "product" : "link"}/${candidate.id}`} aria-current={candidate.item_key === rowKey ? "page" : undefined} className={`flex min-w-52 max-w-64 shrink-0 items-center gap-3 rounded-xl border p-2.5 ${candidate.item_key === rowKey ? "border-primary bg-orange-50" : "border-slate-200 hover:border-orange-300"}`}><span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg bg-slate-100">{candidate.image ? <><img src={candidate.image} alt="" loading="lazy" className="size-full object-cover" /></> : <span className="material-symbols-outlined text-slate-400">{candidate.kind === "products" ? "inventory_2" : "link"}</span>}</span><span className="min-w-0"><span className="block truncate text-sm font-bold text-slate-900">{candidate.title}</span><span className="mt-1 block text-[11px] text-slate-500">{candidate.kind === "products" ? "Product" : "Link"} · {candidate.page_count} page{candidate.page_count === 1 ? "" : "s"}</span></span></Link>)}</div>

    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(370px,.9fr)]">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6" id="destination-health"><div className="mb-5 flex items-center gap-3"><span className="material-symbols-outlined text-3xl text-primary">link</span><div><h2 className="text-xl font-extrabold text-slate-900">Destination &amp; Link Health</h2><p className="text-sm text-slate-500">Changes to a product destination are shared with its placements.</p></div></div><div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-3"><span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-700" title={destination}>{destination || "No destination set"}{current.links.length > 1 ? ` · +${current.links.length - 1} more` : ""}</span>{destination && <><a href={destination} target="_blank" rel="noopener noreferrer" aria-label="Open destination" className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:text-primary"><span className="material-symbols-outlined text-lg">open_in_new</span></a><CopyTextButton value={destination} /></>}</div><div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">{flags.health ? <LinkHealth status={current.health} /> : <span className="text-sm text-slate-500">Link health monitoring is unavailable on this plan.</span>}<div className="flex items-center gap-3"><span className="text-xs text-slate-500">Last checked: {current.checked_at ? new Date(current.checked_at).toLocaleString() : "Not checked yet"}</span>{flags.health && <RecheckItemButton kind={current.kind} id={id} />}</div></div></section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6" id="connected-pages"><div className="mb-5 flex items-center gap-3"><span className="material-symbols-outlined text-3xl text-primary">layers</span><div><h2 className="text-xl font-extrabold text-slate-900">Connected Pages ({current.pages.length})</h2><p className="text-sm text-slate-500">Pages currently using this item.</p></div></div><div className="space-y-2">{current.pages.map((page) => <div key={page.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3"><div className="min-w-0"><p className="truncate font-bold text-slate-900">{page.title}</p><p className="text-xs text-slate-500">{page.is_published ? "Published" : "Draft"} · {page.brand || "Unassigned brand"}</p></div><div className="flex gap-2"><Link href={`/dashboard/pages/${page.id}`} className="rounded-lg border border-orange-200 px-3 py-2 text-xs font-bold text-orange-800 hover:bg-orange-50">Manage Page</Link>{page.url && <a href={page.url} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200">View</a>}</div></div>)}{!current.pages.length && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">No connected pages found.</p>}</div><p className="mt-3 text-xs leading-5 text-slate-500">Page publication and permanent QR routing remain managed from My Pages.</p></section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 xl:col-span-2" id="product-information"><div className="mb-5 flex items-center gap-3"><span className="material-symbols-outlined text-3xl text-primary">{product ? "inventory_2" : "edit_note"}</span><div><h2 className="text-xl font-extrabold text-slate-900">{product ? "Product Information" : "Link Information"}</h2><p className="text-sm text-slate-500">Changes are saved to the shared item record.</p></div></div><ManageItemForms item={current} /></section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 xl:col-span-2" id="activity-history"><h2 className="mb-3 text-xl font-extrabold text-slate-900">Activity &amp; Destination History</h2>{history.data?.length ? <ol className="space-y-3">{history.data.map((event: { happened: string; previous?: string | null; result?: { previous?: string } }) => <li key={event.happened} className="flex gap-3 border-b border-slate-100 pb-3"><span className="mt-1 size-2 shrink-0 rounded-full bg-orange-500" /><div className="min-w-0"><p className="text-sm font-bold text-slate-800">Destination changed</p><p className="break-all text-xs text-slate-500">{product ? parseStringArray(event.previous ?? "").join(" · ") : event.result?.previous}</p><time className="text-xs text-slate-400">{new Date(event.happened).toLocaleString()}</time></div></li>)}</ol> : <p className="text-sm text-slate-500">No destination changes recorded yet.</p>}</section>
    </div>
  </div>;
}
