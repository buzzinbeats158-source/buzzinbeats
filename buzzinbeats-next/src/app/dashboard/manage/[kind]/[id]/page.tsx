import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/data/current-user";
import { createClient } from "@/lib/supabase/server";
import { customerFeatures } from "@/lib/data/features";
import { publicStorageUrl } from "@/lib/storage";
import LinkHealth from "@/components/LinkHealth";
import ManageItemForms from "@/components/ManageItemForms";
import CopyTextButton from "@/components/CopyTextButton";

type Props = { params: Promise<{ kind: string; id: string }> };

export default async function ManageItemPage({ params }: Props) {
  const { kind, id: rawId } = await params;
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id < 1 || !["product", "link"].includes(kind)) notFound();

  const [user, flags] = await Promise.all([getCurrentUser(), customerFeatures()]);
  if (!user) redirect("/login");
  if ((kind === "product" && !flags.products) || (kind === "link" && !flags.redirects)) redirect("/dashboard");

  const db = await createClient();
  const table = kind === "product" ? "products" : "redirect_links";
  const { data: item } = await db.from(table).select("*, pages(id,title,is_published,public_username,public_origin,slug)")
    .eq("id", id).eq("user_id", user.id).maybeSingle();
  if (!item || (kind === "link" && item.deleted_at)) notFound();
  const page = Array.isArray(item.pages) ? item.pages[0] : item.pages;
  if (!page) notFound();

  const { data: queue } = await db.from(table).select("id,title,image_path,health_status,deleted_at")
    .eq("user_id", user.id).order("created_at", { ascending: false }).limit(80);
  const items = (queue ?? []).filter((row) => kind === "product" || !row.deleted_at);
  const position = Math.max(0, items.findIndex((row) => Number(row.id) === id));
  const previous = items[position - 1];
  const next = items[position + 1];
  const [countriesResult, storesResult] = kind === "product" ? await Promise.all([
    db.from("countries").select("id,name,code,currency_code,currency_symbol").order("name"),
    db.from("user_stores").select("name").eq("user_id", user.id).eq("is_active", true),
  ]) : [null, null];

  const title = kind === "product" ? "Manage Product" : "Manage Link";
  const destination = kind === "product" ? (() => {
    try { return JSON.parse(item.link ?? "[]")[0] ?? ""; } catch { return item.link ?? ""; }
  })() : item.destination_url;
  const image = publicStorageUrl(kind === "product" ? item.image_path : item.image_path);

  return (
    <div className="mx-auto max-w-[1500px] space-y-5 pb-10">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <nav className="mb-2 flex items-center gap-2 text-sm text-slate-500" aria-label="Breadcrumb">
            <Link href={kind === "product" ? "/dashboard/products" : "/dashboard/redirect-links"} className="font-semibold text-orange-800 hover:underline">Links &amp; Products</Link>
            <span aria-hidden="true">›</span><span className="text-slate-800">{title}</span>
          </nav>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">{title}</h1>
          <p className="mt-1 text-sm text-slate-500">Update the destination, details and page placement for this item.</p>
        </div>
        <div className="flex items-center gap-2">
          <Link aria-label="Previous item" aria-disabled={!previous} href={previous ? `/dashboard/manage/${kind}/${previous.id}` : "#"} className={`grid h-10 w-10 place-items-center rounded-xl border border-slate-200 bg-white text-xl ${previous ? "hover:border-primary hover:text-primary" : "pointer-events-none opacity-40"}`}>‹</Link>
          <span className="whitespace-nowrap text-sm font-bold text-slate-600">{position + 1} of {items.length}</span>
          <Link aria-label="Next item" aria-disabled={!next} href={next ? `/dashboard/manage/${kind}/${next.id}` : "#"} className={`grid h-10 w-10 place-items-center rounded-xl border border-slate-200 bg-white text-xl ${next ? "hover:border-primary hover:text-primary" : "pointer-events-none opacity-40"}`}>›</Link>
          <Link href={kind === "product" ? "/dashboard/products" : "/dashboard/redirect-links"} className="ml-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50">Back to List</Link>
        </div>
      </header>

      <div className="flex gap-3 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-3 shadow-sm" aria-label="Choose item">
        {items.map((row, index) => {
          const selected = Number(row.id) === id;
          const thumb = publicStorageUrl(row.image_path);
          return <Link key={row.id} href={`/dashboard/manage/${kind}/${row.id}`} aria-current={selected ? "page" : undefined}
            className={`flex min-w-52 max-w-64 shrink-0 items-center gap-3 rounded-xl border p-2.5 transition-colors ${selected ? "border-primary bg-orange-50" : "border-slate-200 hover:border-orange-300"}`}>
            <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-slate-100">
              {thumb ? <img src={thumb} alt="" loading="lazy" className="h-full w-full object-cover" /> : <span className="material-symbols-outlined grid h-full place-items-center text-slate-400">{kind === "product" ? "inventory_2" : "link"}</span>}
            </div>
            <div className="min-w-0"><p className="truncate text-sm font-bold text-slate-900">{row.title}</p><div className="mt-1 flex items-center gap-2"><span className="text-[11px] text-slate-400">{index + 1} / {items.length}</span>{kind === "product" && <LinkHealth status={row.health_status} />}</div></div>
          </Link>;
        })}
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(370px,.9fr)]">
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6" id="destination-health">
          <div className="mb-5 flex items-center gap-3"><span className="material-symbols-outlined text-3xl text-primary">link</span><div><h2 className="text-xl font-extrabold text-slate-900">Destination &amp; Link Health</h2><p className="text-sm text-slate-500">Update the destination used by this placement.</p></div></div>
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-3">
            <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-700" title={destination}>{destination || "No destination set"}</span>
            {destination && <><a href={destination} target="_blank" rel="noopener noreferrer" aria-label="Open destination" className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:text-primary"><span className="material-symbols-outlined text-lg">open_in_new</span></a><CopyTextButton value={destination} /></>}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            {kind === "product" ? <LinkHealth status={item.health_status} /> : <span className="text-sm text-slate-500">Health checks are available for affiliate products.</span>}
            {kind === "product" && <span className="text-xs text-slate-500">Last checked: {item.last_checked_at ? new Date(item.last_checked_at).toLocaleString() : "Not checked yet"}{item.last_http_code ? ` · HTTP ${item.last_http_code}` : ""}</span>}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6" id="connected-pages">
          <div className="mb-5 flex items-center gap-3"><span className="material-symbols-outlined text-3xl text-primary">layers</span><div><h2 className="text-xl font-extrabold text-slate-900">Connected Page</h2><p className="text-sm text-slate-500">This item is placed on the page below.</p></div></div>
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 p-4">
            <div className="flex min-w-0 items-center gap-3">{image && <img src={image} alt="" className="h-12 w-12 rounded-lg object-cover" />}<div className="min-w-0"><p className="truncate font-bold text-slate-900">{page.title}</p><p className="text-xs text-slate-500">{page.is_published ? "Published" : "Draft"} · {kind === "product" ? "Product placement" : "Link placement"}</p></div></div>
            <Link href={`/dashboard/pages/${page.id}`} className="rounded-lg border border-orange-200 px-3 py-2 text-sm font-bold text-orange-800 hover:bg-orange-50">Manage Page</Link>
          </div>
          <p className="mt-3 text-xs leading-5 text-slate-500">Items are currently saved as page placements. Editing this record updates the selected placement while keeping its page route and QR settings intact.</p>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 xl:col-span-2" id="product-information">
          <div className="mb-5 flex items-center gap-3"><span className="material-symbols-outlined text-3xl text-primary">{kind === "product" ? "inventory_2" : "edit_note"}</span><div><h2 className="text-xl font-extrabold text-slate-900">{kind === "product" ? "Product Information" : "Link Information"}</h2><p className="text-sm text-slate-500">Edit the details shown in this placement.</p></div></div>
          <ManageItemForms kind={kind as "product" | "link"} pageId={page.id} item={item} countries={countriesResult?.data ?? []} stores={storesResult?.data ?? []} defaultShowPrice={user.show_price_pref ?? true} />
        </section>
      </div>
    </div>
  );
}
