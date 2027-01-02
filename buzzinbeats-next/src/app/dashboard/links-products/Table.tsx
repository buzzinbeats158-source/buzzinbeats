"use client";

<<<<<<< HEAD
=======
import "./workspace.css";

>>>>>>> 3d2b8dec (Compose dashboard facets and edit links in place with an on-demand item drawer)
import AssignSelection from "@/components/AssignSelection";
import type { AssignmentBrand, AssignmentDomain } from "@/components/BrandAssignment";
import { useId, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { linksProductsUrl, redirectIcons } from "@/lib/links-products";
import type { Flags } from "@/lib/features";
import { recheck, findOffers, approveOffer, replaceLinks } from "@/lib/data/master-links";
import {
  attachToPage,
  checkRedirect,
  detachDraftProduct,
  editItem,
  recheckItems,
  saveAffiliateUrls,
} from "./actions";
import type { LinkItem } from "./page";

const tabs = [
  ["all", "All Items"],
  ["products", "Affiliate Products"],
  ["direct", "Direct Links"],
  ["external", "External Links"],
  ["links", "Links"],
];
const columns = [
  ["Destination", "destination", "destination_desc"],
  ["Brand", "brand", "brand_desc"],
  ["Link Health", "health", "health_asc"],
  ["Connected Pages", "pages_desc", "pages_asc"],
  ["Clicks", "performance", "clicks_asc"],
  ["Last Checked", "checked", "checked_asc"],
  ["Status", "status", "status_desc"],
] as const;
const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2";
const primary = "rounded-lg bg-orange-700 hover:bg-orange-800 px-4 py-2 font-bold text-white disabled:opacity-50";
const action = "font-semibold text-orange-700 hover:underline disabled:opacity-50";
const cell = "px-2 py-3";
const kindNames = { products: "Affiliate product", direct: "Direct link", external: "External link" };
type Panel =
  "pages" | "health" | "title" | "description" | "image_path" | "destination_url" | "status" | "icon_name";

function Icon({ name }: { name: string }) {
  return (
    <span aria-hidden="true" className="material-symbols-outlined !text-[18px]">
      {name}
    </span>
  );
}

function domain(url: string) {
  try {
    return new URL(url).hostname || "—";
  } catch {
    return "—";
  }
}

function RowActions({ title, children }: { title: string; children: React.ReactNode }) {
  const id = useId();
  const popup = useRef<HTMLDivElement>(null);
  return (
    <>
      <button
        aria-label={`Actions for ${title}`}
        popoverTarget={id}
        className="grid size-10 place-items-center rounded-lg hover:bg-orange-50"
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          const menu = popup.current!;
          menu.style.right = Math.max(8, innerWidth - box.right) + "px";
          menu.style.top = Math.max(8, Math.min(box.bottom, innerHeight - 380)) + "px";
        }}
      >
        <Icon name="more_horiz" />
      </button>
      <div
        ref={popup}
        popover="auto"
        id={id}
        className="row-actions"
        onToggle={(event) => {
          if (event.currentTarget.matches(":popover-open")) event.currentTarget.querySelector("button")?.focus();
        }}
        onClick={() => popup.current?.hidePopover()}
        onKeyDown={(event) => {
          if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
          event.preventDefault();
          const entries = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("button,a"));
          const index = entries.indexOf(document.activeElement as HTMLElement);
          const next =
            event.key === "Home"
              ? 0
              : event.key === "End"
                ? entries.length - 1
                : index + (event.key === "ArrowDown" ? 1 : -1);
          entries[(next + entries.length) % entries.length]?.focus();
        }}
      >
        {children}
      </div>
    </>
  );
}

function useSaveLock() {
  const locked = useRef(false);
  return {
    active: () => locked.current,
    start: () => {
      locked.current = true;
    },
    finish: () => {
      locked.current = false;
    },
  };
}

function ItemSheet({ children, close }: { children: React.ReactNode; close: () => void }) {
  const drawer = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = drawer.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={drawer}
      aria-labelledby="item-heading"
      className="item-sheet"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      {children}
    </dialog>
  );
}

// Only load known origins directly. No user-supplied host reaches the server or a lookup service.
// Browsers can reuse the same static resource across rows, regardless of affiliate parameters.
const iconOrigins = new Set([
  "www.youtube.com", "www.instagram.com", "www.facebook.com", "www.linkedin.com",
  "open.spotify.com", "github.com", "www.amazon.in", "www.amazon.com", "www.flipkart.com",
]);
function favicon(item: LinkItem) {
  if (item.kind === "products" || item.icon_name) return null;
  const domainName = domain(item.links[0]);
  return iconOrigins.has(domainName) ? "https://" + domainName + "/favicon.ico" : null;
}

function Thumbnail({ item }: { item: LinkItem }) {
  const [failed, setFailed] = useState(false);
  const image = item.image || favicon(item);
  return (
    <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-lg bg-orange-50 text-orange-700">
      {image && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          loading="lazy"
          referrerPolicy="no-referrer"
          crossOrigin={item.image ? undefined : "anonymous"}
          src={image}
          alt=""
          className="size-full object-contain"
          onError={() => setFailed(true)}
        />
      ) : (
        <Icon name={item.icon_name || (item.kind === "products" ? "inventory_2" : "link")} />
      )}
    </span>
  );
}

function healthStyle(health: string) {
  if (["healthy", "redirected"].includes(health)) return "bg-emerald-50 text-emerald-800";
  if (health === "broken") return "bg-rose-50 text-rose-800";
  if (["checking", "unchecked", "not monitored"].includes(health)) return "bg-slate-100 text-slate-600";
  return "bg-amber-50 text-amber-800";
}

function displayDate(date: string | null) {
  return date
    ? new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(
        new Date(date),
      ) + " UTC"
    : "—";
}

export default function DashboardTable({
  items,
  counts,
  filter,
  sort,
  page,
  size,
  focused,
  healthGroup,
  options,
  flags,
  eligiblePages,
  history,
  brands,
  domains,
  search,
}: {
  items: LinkItem[];
  counts: Record<string, number>;
  filter: string;
  sort: string;
  page: number;
  size: number;
  focused: LinkItem | null;
  healthGroup: string;
  options: boolean;
  flags: Flags;
  eligiblePages: { id: number; title: string; url: string | null }[];
  search: { q: string; connected: string; before: string; health: string; brand: string; activation: string };
  brands: AssignmentBrand[];
  domains: AssignmentDomain[];
  history: Record<string, { when: string; links: string[] }[]>;
}) {
  const router = useRouter();
  const [expanded, setExpanded] = useState<{ id: string; panel: Panel; token: string; revision: number } | null>(null);
  const [chosen, setSelection] = useState<string[]>([]);
  const [target, setTarget] = useState("");
  const selection = chosen.filter((key) => items.some((item) => item.item_key === key));
  const [notice, setNotice] = useState("");
  const [dirty, setDirty] = useState(false);
  const currentScope = JSON.stringify([search, filter, healthGroup, sort, page, size]);
  const [scope, setScope] = useState(currentScope);
  if (scope !== currentScope) {
    setScope(currentScope);
    setTarget("");
    setDirty(false);
    setSelection([]);
    setExpanded(null);
    setNotice("");
  }
  const [hidden, setHidden] = useState<string[]>(["Last Checked", "Status"]);

  const [busy, start] = useTransition();
  const saving = useSaveLock();

  const [offers, setOffers] = useState<Awaited<ReturnType<typeof findOffers>>>([]);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        const stored: unknown = JSON.parse(
          localStorage.getItem("links-products-columns-v2") ?? '["Last Checked","Status"]',
        );
        if (Array.isArray(stored)) setHidden(stored.filter((value) => typeof value === "string"));
      } catch {}
    });
    return () => cancelAnimationFrame(frame);
  }, []);
<<<<<<< HEAD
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
=======
  const [navigating, navigate] = useTransition();
  const debounce = useRef<number | undefined>(undefined);
  const searchInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const sync = () => {
      window.clearTimeout(debounce.current);
      if (searchInput.current)
        searchInput.current.value = new URLSearchParams(window.location.search).get("q") ?? "";
    };
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  const modal = focused?.item_key;
  const panel = expanded && expanded.id === modal ? expanded.panel : flags.health ? "health" : "pages";
  useEffect(() => () => window.clearTimeout(debounce.current), []);
  const pending = items.some((item) => item.checking);
  useEffect(() => {
    if (modal || expanded) window.clearTimeout(debounce.current);
    if (!pending || modal || expanded || busy || navigating || selection.length) return;
    const timer = setInterval(() => {
      if (
        !document.hidden &&
        document.activeElement !== searchInput.current &&
        !document.querySelector(".link-workspace details[open]")
      )
        router.refresh();
    }, 30000);
    return () => clearInterval(timer);
  }, [pending, modal, expanded, busy, navigating, selection.length, router]);
  const activeColumns = columns.filter(
    ([label]) => !hidden.includes(label) && (flags.health || !["Link Health", "Last Checked"].includes(label)),
  );
  const base = {
    ...Object.fromEntries(Object.entries(search).filter(([, value]) => value)),
    type: filter,
    healthGroup,
    sort,
    size: String(size),
    page: String(page),
  };
  const sortUrl = (first: string, second: string) =>
    linksProductsUrl({ ...base, sort: sort === first ? second : first, page: "1" });
  const filterUrl = (value: string) => linksProductsUrl({ ...base, type: value, page: "1" });
  const loadOptions = () => {
    if (!options && !focused && !navigating)
      navigate(() =>
        router.replace(linksProductsUrl({ ...base, options: "1", ...(selection.length ? { assign: "1" } : {}) }), {
          scroll: false,
        }),
      );
  };
  function selectVisible(keys: string[]) {
    if (
      keys.length &&
      (!options || (flags.branding && !brands.length)) &&
      ((flags.branding && flags.pages) || flags.products)
    ) {
      navigate(() => router.replace(linksProductsUrl({ ...base, assign: "1", options: "1" }), { scroll: false }));
    }
    setSelection(keys);
  }
  const attachable = items.filter(
    (item) =>
      item.kind === "products" &&
      selection.includes(item.item_key) &&
      item.pages.length &&
      !item.pages.some((page) => String(page.id) === target),
  );

  async function attachSelected() {
    if (!eligiblePages.some((page) => String(page.id) === target)) return { error: "Select a content page." };
    let attached = 0;
    for (const item of attachable) {
      const form = new FormData();
      form.set("page_id", target);
      try {
        await attachToPage(item.pages[0].placement, form);
        attached++;
      } catch {
        // The attachment action rechecks ownership, duplicate placements and plan limits.
      }
    }
    return {
      message: `${attached} attached to draft · ${attachable.length - attached} failed · ${selection.length - attachable.length} skipped.`,
    };
  }
  function dismiss() {
    if (saving.active() || (dirty && !confirm("Discard unsaved changes?"))) return;
    setDirty(false);
    setExpanded(null);
    setNotice("");
    if (focused) router.replace(linksProductsUrl(base), { scroll: false });
  }
  const editable = (item: LinkItem) => (item.kind === "products" ? flags.products : flags.redirects);
>>>>>>> 3d2b8dec (Compose dashboard facets and edit links in place with an on-demand item drawer)
  const open = (item: LinkItem, panel: Panel) => {
    if (saving.active() || (dirty && !confirm("Discard unsaved changes?"))) return;
    setDirty(false);
    setOffers([]);
    setNotice("");
    const inline = panel === "title" || (panel === "status" && !hidden.includes("Status"));
    const singleUrl = panel === "destination_url" && item.links.length === 1 && !hidden.includes("Destination");
    if (!focused && singleUrl) {
      if (item.kind !== "products") loadOptions();
    } else if (!focused && !inline) {
      navigate(() => router.replace(linksProductsUrl({ ...base, detail: item.item_key }), { scroll: false }));
    }
    setExpanded({ id: item.item_key, panel, token: item.edit_token, revision: item.revision });
  };
  function run(task: () => Promise<{ error?: string; message?: string }>, close = false) {
    if (saving.active()) return;
    saving.start();
    setNotice("");
    start(async () => {
      try {
        const result = await task();
        setNotice(result.error ?? result.message ?? "Saved.");
        if (!result.error) {
          if (close) {
            setDirty(false);
            setExpanded(null);
            if (focused) router.replace(linksProductsUrl(base), { scroll: false });
          }
        }
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "Could not finish this action.");
      } finally {
        saving.finish();
      }
    });
  }

  function editor(item: LinkItem, field: Exclude<Panel, "health" | "pages">) {
    // A refresh must never let a stale editor submit with the token of a newer row.
    const original = expanded?.id === item.item_key ? expanded : null;
    const expected = original?.token ?? item.edit_token;
    const revision = original?.revision ?? item.revision;
    const product = item.kind === "products";
    return (
      <form
        key={item.item_key + field + expected}
        className="space-y-3"
        onChange={() => setDirty(true)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && !focused) dismiss();
        }}
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
          run(
            () =>
              product && field === "destination_url"
                ? saveAffiliateUrls(item.id, revision, form.getAll("value").map(String))
                : editItem(product ? "product" : "redirect", item.id, expected, field, form),
            true,
          );
        }}
      >
        <h2 className="font-bold">
          {
            {
              title: "Edit title",
              description: "Edit description",
              image_path: "Change thumbnail",
              destination_url: "Edit destination",
              status: "Edit activation status",
              icon_name: "Use an icon",
            }[field]
          }
        </h2>
        {product && <p className="text-xs">Applies to all placements of this product.</p>}
        {product && field !== "destination_url" && item.metadata_conflict && (
          <label className="flex items-start gap-2">
            <input type="checkbox" name="resolve" />
            Replace different values for this field across placements.
          </label>
        )}
        {field === "destination_url" &&
          (item.links.length ? item.links : [""]).map((link, index) => (
            <label key={index} className="block">
              {product ? `Affiliate URL ${index + 1}` : "Destination URL"}
              <input
                className={input}
                type="url"
                name="value"
                defaultValue={link}
                required
                autoFocus={index === 0}
              />
            </label>
          ))}
        {field === "destination_url" && !product && eligiblePages.some((ref) => ref.url) && (
          <label className="block">
            Use a published BuzzinBeats page
            <select
              className={input}
              defaultValue=""
              onChange={(event) => {
                const destination =
                  event.currentTarget.form?.querySelector<HTMLInputElement>('input[name="value"]');
                if (destination && event.target.value) destination.value = event.target.value;
              }}
            >
              <option value="">Choose a page</option>
              {eligiblePages
                .filter((ref) => ref.url)
                .map((ref) => (
                  <option value={ref.url!} key={ref.id}>
                    {ref.title}
                  </option>
                ))}
            </select>
          </label>
        )}
        {field === "title" && (
          <input
            className={input}
            aria-label="Title"
            name="value"
            defaultValue={item.metadata_conflict ? "" : item.title}
            required
            autoFocus
          />
        )}
        {field === "description" && (
          <textarea
            className={input}
            aria-label="Description"
            name="value"
            defaultValue={item.description ?? ""}
            rows={3}
            autoFocus
          />
        )}
        {field === "status" && (
          <select
            className={input}
            aria-label="Activation status"
            name="value"
            defaultValue={item.activation ?? "inactive"}
          >
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        )}
        {field === "icon_name" && (
          <label className="block">
            Choose an icon to display instead of the thumbnail.
            <select className={input} name="value" defaultValue={item.icon_name || "open_in_new"}>
              {Object.entries(redirectIcons).map(([value, label]) => (
                <option value={value} key={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
        {field === "image_path" && (
          <input
            className={input}
            aria-label="Thumbnail image"
            name="image"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            required
          />
        )}
        <div className="sticky bottom-0 flex flex-wrap items-center gap-3 bg-white py-3">
          <button className={primary} disabled={busy}>
            {busy
              ? "Saving…"
              : field === "destination_url" && product && flags.health
                ? "Save & Check Link"
                : "Save Changes"}
          </button>
          {field === "destination_url" && !product && flags.health && item.health !== "not monitored" && (
            <button className={action} name="check" value="yes" disabled={busy}>
              Save &amp; Check Link
            </button>
          )}
          <button type="button" className={action} disabled={busy} onClick={() => dismiss()}>
            Cancel
          </button>
        </div>
      </form>
    );
  }

  function sheet(item: LinkItem) {
    const product = item.kind === "products";
    const firstPage = item.pages[0];
    const distinctPages = Array.from(new Map(item.pages.map(ref => [ref.id, ref])).values());
    const health = item.checking ? item.health + " · checking" : item.health;
    const edit = editable(item);
    const field = panel === "pages" || panel === "health" ? null : panel;
    return (
      <ItemSheet key={item.item_key} close={dismiss}>
        <header className="sticky top-0 z-10 space-y-4 border-b border-slate-200 bg-white px-5 pt-5">
          <div className="flex items-center gap-3">
            <Thumbnail item={item} />
            <div className="min-w-0 flex-1">
              <h2 id="item-heading" className="text-lg font-bold">
                {edit ? "Edit" : "View"} {product ? "Product" : "Link"}
              </h2>
              <p className="truncate" title={item.title}>
                {item.title} · {kindNames[item.kind]}
              </p>
            </div>
            <button className="size-10" aria-label="Close" onClick={dismiss}>
              <Icon name="close" />
            </button>
          </div>
          <nav aria-label="Item sections" className="flex justify-between gap-1">
            {(
              [
                ["description", "Details"],
                ["pages", "Connected Pages"],
                ["health", "Link Health"],
              ] as const
            )
              .filter(([key]) => key !== "health" || flags.health)
              .map(([key, label]) => (
                <button
                  key={key}
                  aria-pressed={key === "description" ? Boolean(field) : key === panel}
                  className="border-b-2 border-transparent py-3 font-bold aria-pressed:border-orange-500 aria-pressed:text-orange-800"
                  onClick={() => open(item, key)}
                >
                  {label}
                </button>
              ))}
          </nav>
        </header>
        <div className="space-y-4 p-5">
          {notice && (
            <p role="status" className="rounded-lg bg-orange-50 p-3">
              {notice}
            </p>
          )}
          {field && (
            <>
              {edit && product && item.page_count > 1 && (
                <p className="rounded-lg bg-orange-50 p-3">
                  Saving updates this product on all {item.page_count} connected pages.
                </p>
              )}
              {item.kind === "direct" && firstPage?.url && (
                <p className="break-all">Permanent URL · {firstPage.url}</p>
              )}
              {item.preferredAddress && <p className="break-all">Branded URL · {item.preferredAddress}</p>}
              {edit ? (
                <>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        ["title", "Title"],
                        ["description", "Description"],
                        ["destination_url", "Destination"],
                        ["image_path", "Image"],
                        ["icon_name", "Icon"],
                        ["status", "Activation"],
                      ] as const
                    )
                      .filter(
                        ([key]) =>
                          (key !== "title" || item.kind !== "direct" || flags.create) &&
                          (key !== "status" || item.kind === "direct") &&
                          (key !== "icon_name" || !product),
                      )
                      .map(([key, label]) => (
                        <button
                          key={key}
                          className="rounded-lg border border-slate-200 px-3 py-2 aria-pressed:bg-orange-50 aria-pressed:text-orange-800"
                          aria-pressed={key === field}
                          onClick={() => open(item, key)}
                        >
                          {label}
                        </button>
                      ))}
                  </div>
                  {editor(item, field)}
                </>
              ) : (
                <p>{item.description}</p>
              )}
            </>
          )}
          {panel === "pages" && (
            <>
              <h2 className="font-bold">Connected pages ({item.page_count})</h2>
              {item.kind === "direct" && firstPage?.url && (
                <p className="break-all">
                  Permanent address ·{" "}
                  <a href={firstPage.url} className={action}>
                    {firstPage.url}
                  </a>
                </p>
              )}
              {item.preferredAddress && (
                <p className="break-all">
                  Preferred branded address ·{" "}
                  <a href={item.preferredAddress} className={action}>
                    {item.preferredAddress}
                  </a>
                </p>
              )}
              {flags.branding && (
                <Link href="/dashboard/domains" className={action}>
                  Manage domains
                </Link>
              )}
              {flags.pages && flags.branding && (
                <AssignSelection
                  items={distinctPages.map((ref) => ({ id: ref.id, title: ref.title }))}
                  brands={brands}
                  domains={domains}
                />
              )}
              {!item.pages.length && <p>No connected pages.</p>}
              <ul className="divide-y divide-orange-100">
                {distinctPages.map((ref) => (
                  <li key={ref.placement} className="flex flex-wrap items-center gap-3 py-2">
                    <span className="mr-auto font-semibold">
                      {ref.title}{" "}
                      <span className="text-xs font-normal">
                        {ref.brand || ""} ·{" "}
                        {item.kind === "products"
                          ? ref.live
                            ? "Published placement"
                            : "Draft placement"
                          : ref.is_published
                            ? "Published page"
                            : "Draft page"}
                      </span>
                    </span>
                    {flags.pages && (
                      <Link
                        className={action}
                        href={`/dashboard/pages/${ref.id}${item.kind === "products" ? "?product=" + ref.placement : ""}`}
                      >
                        Open editor
                      </Link>
                    )}
                    {item.kind === "products" && edit && !ref.live && !ref.has_clicks && (
                      <button
                        type="button"
                        disabled={busy}
                        className={action}
                        onClick={() => {
                          if (confirm("Detach this product from the page draft?"))
                            run(() => detachDraftProduct(ref.placement));
                        }}
                      >
                        Detach draft
                      </button>
                    )}
                    {ref.url && (
                      <a className={action} href={ref.url} target="_blank" rel="noreferrer">
                        View page
                      </a>
                    )}
                  </li>
                ))}
              </ul>
              {item.kind === "products" &&
                edit &&
                eligiblePages.some((ref) => !item.pages.some((attached) => attached.id === ref.id)) && (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      const form = new FormData(event.currentTarget);
                      run(async () => {
                        await attachToPage(firstPage.placement, form);
                        return { message: "Attached to the page draft." };
                      });
                    }}
                    className="flex gap-2"
                  >
                    <select className={input} name="page_id" aria-label="Attach to page" required defaultValue="">
                      <option disabled value="">
                        Choose an eligible page
                      </option>
                      {eligiblePages
                        .filter((ref) => !item.pages.some((attached) => attached.id === ref.id))
                        .map((ref) => (
                          <option key={ref.id} value={ref.id}>
                            {ref.title}
                          </option>
                        ))}
                    </select>
                    <button className={primary} disabled={busy}>
                      Attach to draft
                    </button>
                  </form>
                )}
            </>
          )}
          {panel === "health" && (
            <>
              <h2 className="font-bold capitalize">{health}</h2>
              <p>Last checked · {displayDate(item.checked_at)}</p>
              <ul className="space-y-2">
                {item.links.map((url, index) => {
                  const result = item.results.find((entry) => entry.url === url);
                  return (
                    <li key={index} className="break-all rounded-lg bg-white p-2">
                      <p>{url}</p>
                      {result && (
                        <p className="capitalize">
                          {result.status}
                          {result.code ? ` · HTTP ${result.code}` : ""}
                          {result.reason ? ` · ${result.reason}` : ""}
                        </p>
                      )}
                      {edit &&
                        item.kind === "products" &&
                        result?.status === "broken" &&
                        item.discoverable?.includes(url) && (
                          <button
                            disabled={busy}
                            className={action}
                            onClick={() =>
                              run(async () => {
                                const found = await findOffers(item.id, item.revision, index);
                                setOffers(found);
                                return {
                                  message: found.length
                                    ? "Review the available replacements."
                                    : "No verified replacement is available.",
                                };
                              })
                            }
                          >
                            Smart Recovery
                          </button>
                        )}
                    </li>
                  );
                })}
              </ul>
              {offers.map(({ offer, proof }) => (
                <div key={proof} className="rounded-lg bg-white p-2">
                  <strong>{offer.item.title}</strong>
                  <p className="break-all">{offer.item.url}</p>
                  <button
                    className={action}
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        await approveOffer(offer, proof);
                        return { message: "Replacement saved." };
                      }, true)
                    }
                  >
                    Approve replacement
                  </button>
                </div>
              ))}
              {history[item.item_key]?.length > 0 && (
                <details>
                  <summary>Previous destinations</summary>
                  {history[item.item_key].map((event, index) => (
                    <div className="break-all border-t py-2" key={index}>
                      <p>{displayDate(event.when)}</p>
                      <p>{event.links.join(" · ")}</p>
                      {edit && product && (
                        <button
                          disabled={busy}
                          className={action}
                          onClick={() =>
                            confirm("Restore these destinations across all placements?") &&
                            run(async () => {
                              await replaceLinks(item.id, item.revision, event.links, "restore");
                              return { message: "Restored and queued for verification." };
                            }, true)
                          }
                        >
                          Restore destinations
                        </button>
                      )}
                    </div>
                  ))}
                </details>
              )}
              <div className="flex flex-wrap gap-3">
                {flags.health && item.health !== "not monitored" && (
                  <button
                    className={action}
                    disabled={busy}
                    onClick={() =>
                      run(async () => ({
                        message: (item.kind === "products" ? await recheck(item.id) : await checkRedirect(item.id))
                          ? "Check queued."
                          : "No check queued. Check your allowance or pending jobs.",
                      }))
                    }
                  >
                    Recheck Link
                  </button>
                )}
                {edit && (
                  <button className={action} onClick={() => open(item, "destination_url")}>
                    Edit Destination
                  </button>
                )}
                <button className={action} onClick={() => open(item, "pages")}>
                  Connected pages
                </button>
              </div>
            </>
          )}
        </div>
      </ItemSheet>
    );
  }

  return (
    <section
      aria-busy={navigating}
      className="link-workspace mx-auto max-w-[100rem] space-y-5 text-sm text-slate-700"
    >
      <header className="flex items-center justify-between gap-2">
        <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight text-slate-950">Links &amp; Products</h1>
        {(flags.redirects || flags.products) && (
          <details
            onToggle={(e) => {
              if (e.currentTarget.open) loadOptions();
            }}
            className="relative z-20"
          >
            <summary className={primary + " cursor-pointer list-none"}>+ Add New</summary>
            <div className="absolute right-0 mt-2 grid w-52 gap-2 rounded-xl border border-orange-100 bg-white p-3 shadow-lg">
              {flags.redirects && flags.create && (
                <Link href="/dashboard/pages/create?mode=direct" className={action}>
                  Direct link
                </Link>
              )}
              {!options && !focused && <span>Loading pages…</span>}
              {eligiblePages.length > 0 && (
                <form
                  className="grid gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const form = new FormData(event.currentTarget);
                    const id = Number(form.get("page"));
                    const add = form.get("add") === "product" ? "product" : "external";
                    if (eligiblePages.some((entry) => entry.id === id))
                      router.push(`/dashboard/pages/${id}?add=${add}`);
                  }}
                >
                  <select name="add" className={input} aria-label="Item type">
                    {flags.products && <option value="product">Affiliate product</option>}
                    {flags.redirects && <option value="external">External link</option>}
                  </select>
                  <select name="page" className={input} aria-label="Content page" required defaultValue="">
                    <option value="" disabled>
                      Choose a content page
                    </option>
                    {eligiblePages.map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.title}
                      </option>
                    ))}
                  </select>
                  <button className={action + " text-left"}>Continue to editor</button>
                </form>
              )}
              {(options || focused) && !eligiblePages.length && (
                <Link href={flags.create ? "/dashboard/pages/create" : "/dashboard/pages"} className={action}>
                  Choose a content page
                </Link>
              )}
            </div>
          </details>
        )}
      </header>
      {flags.health && (
        <nav aria-label="Link health" className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {[
            ["total", "Total Items", "inventory_2", "text-orange-700"],
            ["healthy", "Healthy", "check_circle", "text-emerald-700"],
            ["warnings", "Warnings", "warning", "text-amber-700"],
            ["broken", "Broken", "link_off", "text-rose-700"],
            ["unchecked", "Unchecked", "schedule", "text-slate-500"],
          ].map(([key, label, icon, color]) => (
            <Link
              key={key}
              scroll={false}
              prefetch={false}
              href={linksProductsUrl({ ...base, healthGroup: key === "total" ? "all" : key, page: "1" })}
              aria-current={(healthGroup === "all" ? "total" : healthGroup) === key ? "true" : undefined}
              className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 font-medium hover:border-orange-300 aria-current:border-orange-500 aria-current:bg-orange-50 first:col-span-2 sm:first:col-span-1"
            >
              <span className={"flex " + color}>
                <Icon name={icon} />
              </span>
              {label} <strong className="ml-auto text-lg tabular-nums text-slate-950">{counts[key]}</strong>
            </Link>
          ))}
        </nav>
      )}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        {healthGroup === "attention" && <div className="flex items-center justify-between border-b border-orange-100 bg-orange-50 px-4 py-2">
          <span>Showing warnings and broken links</span>
          <Link scroll={false} prefetch={false} className={action} href={linksProductsUrl({ ...base, healthGroup: "all", page: "1" })}>Clear health filter</Link>
        </div>}
        <nav aria-label="Item filters" className="flex flex-wrap gap-1 border-b border-slate-200 px-3">
          {tabs
            .filter(([key]) => key in counts && (key !== "links" || filter === "links"))
            .map(([key, label]) => (
              <Link
                key={key}
                scroll={false}
                prefetch={false}
                href={filterUrl(key)}
                aria-current={filter === key ? "page" : undefined}
                className={`flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 font-semibold ${filter === key ? "border-primary text-orange-800" : "border-transparent text-slate-600 hover:text-orange-800"}`}
              >
                {label}
                <span className="rounded-full bg-slate-100 px-1.5 text-xs">{counts[key]}</span>
              </Link>
            ))}
        </nav>
        <form
          className="filters flex flex-wrap items-end gap-2 px-3 pt-3"
          onChange={(event) => {
            if (
              event.target instanceof HTMLSelectElement ||
              (event.target instanceof HTMLInputElement && event.target.type === "date")
            )
              event.currentTarget.requestSubmit();
          }}
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            window.clearTimeout(debounce.current);
            navigate(() =>
              router.replace(
                linksProductsUrl({
                  type: filter,
                  healthGroup,
                  sort,
                  size: String(size),
                  ...Object.fromEntries(
                    Array.from(form.entries())
                      .filter(([, value]) => String(value).trim())
                      .map(([name, value]) => [name, String(value)]),
                  ),
                }),
                { scroll: false },
              ),
            );
          }}
        >
          {navigating && (
            <span role="status" className="text-xs text-orange-800">
              Loading…
            </span>
          )}
          <input
            aria-label="Search links and products"
            name="q"
            type="search"
            placeholder="Search items, URLs or pages"
            defaultValue={search.q}
            ref={searchInput}
            onChange={(event) => {
              const form = event.currentTarget.form;
              window.clearTimeout(debounce.current);
              debounce.current = window.setTimeout(() => form?.requestSubmit(), 350);
            }}
            maxLength={180}
            className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2"
          />
          <details
            onToggle={(e) => {
              if (e.currentTarget.open) loadOptions();
            }}
            className="relative z-10"
          >
            <summary className="cursor-pointer rounded-lg border border-slate-200 px-3 py-2">Filters</summary>
            <div className="absolute right-0 mt-1 grid max-h-[60dvh] w-52 gap-2 overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
              {!options && !focused && <span role="status">Loading pages…</span>}
              <label>
                Connected page
                <select className={input} key={search.connected} name="connected" defaultValue={search.connected}>
                  <option value="">Any page</option>
                  {eligiblePages.map((entry) => (
                    <option value={entry.id} key={entry.id}>
                      {entry.title}
                    </option>
                  ))}
                </select>
              </label>
              {flags.branding && flags.pages && (
                <label>Brand
                  <select name="brand" key={search.brand} defaultValue={search.brand} className={input}>
                    <option value="">Any brand</option>
                    {[...new Set([...brands.map(brand => brand.name), "Multiple Brands", ...(search.brand ? [search.brand] : [])])].map(name =>
                      <option key={name} value={name}>{name}</option>)}
                  </select>
                </label>
              )}
              {flags.redirects && (
                <label>Activation
                  <select name="activation" key={search.activation} defaultValue={search.activation} className={input}>
                    <option value="">Any activation</option>
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </label>
              )}
              {flags.health && (
                <>
                  <label>
                    Health status
                    <select className={input} key={search.health} name="health" defaultValue={search.health}>
                      <option value="">Any status</option>
                      {[
                        "healthy",
                        "redirected",
                        "access restricted",
                        "rate limited",
                        "temporary issue",
                        "unverified",
                        "warning",
                        "broken",
                        "unchecked",
                        "not monitored",
                      ].map((status) => (
                        <option className="capitalize" key={status}>
                          {status}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Checked by
                    <input
                      className={input}
                      type="date"
                      key={search.before}
                      name="before"
                      defaultValue={search.before}
                    />
                  </label>
                </>
              )}
            </div>
          </details>

          {(Object.values(search).some(Boolean) || filter !== "all" || healthGroup !== "all") && (
            <Link
              scroll={false}
              onClick={() => {
                window.clearTimeout(debounce.current);
                if (searchInput.current) searchInput.current.value = "";
              }}
              className={action + " px-2 py-2"}
              href={linksProductsUrl({ sort, size: String(size) })}
            >
              Clear
            </Link>
          )}
        </form>
        <div className="flex flex-wrap items-center gap-3 px-3 py-3">
          <label className="flex items-center gap-2">
            Sort
            <select
              className="rounded-lg border border-slate-200 p-1.5"
              value={sort}
              onChange={(event) =>
                router.push(linksProductsUrl({ ...base, sort: event.target.value, page: "1" }), { scroll: false })
              }
            >
              <option value="date_desc">Newest first</option>
              <option value="date_asc">Oldest first</option>
              {columns
                .flatMap(([name, first, second]) => [
                  <option key={first} value={first}>
                    {name}{" "}
                    {["Clicks", "Connected Pages", "Link Health", "Last Checked"].includes(name) ? "↓" : "↑"}
                  </option>,
                  <option key={second} value={second}>
                    {name}{" "}
                    {["Clicks", "Connected Pages", "Link Health", "Last Checked"].includes(name) ? "↑" : "↓"}
                  </option>,
                ])
                .filter((option) => flags.health || !/^(health|checked)/.test(option.props.value))}
              <option value="name">Name A–Z</option>
              <option value="name_desc">Name Z–A</option>
              <option value="kind">Item type A–Z</option>
              <option value="kind_desc">Item type Z–A</option>
            </select>
          </label>
          {selection.length > 0 && (
            <>
              <span>{selection.length} items selected</span>
              <button className={action} onClick={() => setSelection([])}>
                Clear selection
              </button>
            </>
          )}
          {flags.health && selection.length > 0 && (
            <button
              type="button"
              className={action}
              disabled={busy}
              onClick={() => run(() => recheckItems(selection))}
            >
              Recheck selected items
            </button>
          )}
          {selection.length > 0 && flags.products && options && selection.some(key => key.startsWith("product:")) && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Page draft"
                value={target}
                className="max-w-48 rounded-lg border border-slate-200 p-2"
                onChange={(event) => setTarget(event.target.value)}
              >
                <option value="">Choose a draft</option>
                {eligiblePages.map((ref) => (
                  <option key={ref.id} value={ref.id}>
                    {ref.title}
                  </option>
                ))}
              </select>
              <button
                className={action}
                disabled={!target || !attachable.length || busy}
                onClick={() => run(attachSelected)}
              >
                Attach {attachable.length} to draft
              </button>
              {selection.length > attachable.length && (
                <span className="text-xs">Links and existing placements are skipped.</span>
              )}
            </div>
          )}
          <details className="relative z-10 ml-auto">
            <summary className="cursor-pointer rounded-lg border border-slate-200 px-3 py-2 font-semibold">
              Columns
            </summary>
            <div className="absolute right-0 mt-1 grid min-w-44 gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
              {columns
                .filter(([, key]) => flags.health || !/^(health|checked)/.test(key))
                .map(([name]) => (
                  <label key={name} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={!hidden.includes(name)}
                      onChange={() => {
                        const next = hidden.includes(name)
                          ? hidden.filter((entry) => entry !== name)
                          : [...hidden, name];
                        setHidden(next);
                        localStorage.setItem("links-products-columns-v2", JSON.stringify(next));
                      }}
                    />
                    {name}
                  </label>
                ))}
            </div>
          </details>
        </div>
        {flags.pages && flags.branding && selection.length > 0 && brands.length > 0 && (
          <div className="px-3 pb-3">
            <AssignSelection
              key={selection.join(",")}
              items={Array.from(
                new Map(
                  items
                    .filter((item) => selection.includes(item.item_key))
                    .flatMap((item) =>
                      item.pages.map((ref) => [ref.id, { id: ref.id, title: ref.title }] as const),
                    ),
                ).values(),
              )}
              brands={brands}
              domains={domains}
            />
          </div>
        )}
        {notice && (
          <p role="status" className="border-t border-orange-100 bg-orange-50 px-4 py-2">
            {notice}
          </p>
        )}
        <div tabIndex={0} role="region" aria-label="Links and products table" className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="border-y border-slate-200 bg-slate-50 text-xs text-slate-600">
              <tr>
                <th className={cell}>
                  <input
                    type="checkbox"
                    disabled={busy} aria-label="Select all visible items"
                    checked={items.length > 0 && items.every((item) => selection.includes(item.item_key))}
                    onChange={(event) => {
                      selectVisible(event.target.checked ? items.map((item) => item.item_key) : []);
                    }}
                  />
                </th>
                <th className={cell}>
                  <Link scroll={false} prefetch={false} href={sortUrl("name", "name_desc")}>
                    Item ↕
                  </Link>
                </th>
                {activeColumns.map(([label, first, second]) => (
                  <th key={label} className={cell + " whitespace-nowrap"}>
                    <Link scroll={false} prefetch={false} href={sortUrl(first, second)}>
                        {label} ↕
                      </Link>
                  </th>
                ))}
                <th className={cell}>Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((item) => {
                const isOpen = !focused && expanded?.id === item.item_key;
                const edit = editable(item);
                const health = item.health;
                const firstPage = item.pages[0];
                const destination = item.links[0];
                const panel = isOpen ? expanded?.panel : null;
                const field = panel !== "health" && panel !== "pages" ? panel : null;
                const pencil = (label: string, panel: Panel) =>
                  edit &&
                  (panel !== "title" || item.kind !== "direct" || flags.create) && (
                    <button
                      type="button"
                      className="pencil inline-flex shrink-0 items-center p-1 text-orange-700"
                      aria-label={label}
                      onClick={() => open(item, panel)}
                    >
                      <Icon name="edit" />
                    </button>
                  );
                const values: Record<string, React.ReactNode> = {
                  Destination:
                    field === "destination_url" && item.links.length === 1 ? (
                      editor(item, field)
                    ) : (
                      <div className="destination flex min-w-36 items-center">
                        <span className="block max-w-44 truncate" title={destination}>
                          {domain(destination)}
                        </span>
                        {pencil("Edit destination", "destination_url")}
                        {destination && /^https?:\/\//i.test(destination) && (
                          <>
                            <button
                              aria-label="Copy destination"
                              onClick={() =>
                                void navigator.clipboard.writeText(destination).then(
                                  () => setNotice("Destination copied."),
                                  () => setNotice("Copy failed."),
                                )
                              }
                            >
                              <Icon name="content_copy" />
                            </button>
                            <a aria-label="Open destination" href={destination} target="_blank" rel="noreferrer">
                              <Icon name="open_in_new" />
                            </a>
                          </>
                        )}
                        {item.links.length > 1 && <span className="ml-1 text-xs">+{item.links.length - 1}</span>}
                      </div>
                    ),
                  Brand: item.brand || "—",
                  "Link Health": (
                    <button
                      type="button"
                      onClick={() => open(item, "health")}
                      className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${healthStyle(health)}`}
                    >
                      {health}
                      {item.checking && <span aria-label="Verification pending"> · Checking</span>}
                    </button>
                  ),
                  "Connected Pages": (
                    <button
                      type="button"
                      className={action + " whitespace-nowrap"}
                      onClick={() => open(item, "pages")}
                    >
                      {item.page_count} {item.page_count === 1 ? "page" : "pages"}
                    </button>
                  ),
                  Clicks: item.clicks.toLocaleString("en"),
                  "Last Checked": <span className="text-xs">{displayDate(item.checked_at)}</span>,
                  Status:
                    field === "status" ? (
                      editor(item, field)
                    ) : (
                      <span className="capitalize">
                        {item.activation ?? "—"}
                        {item.kind === "direct" && pencil("Edit activation status", "status")}
                      </span>
                    ),
                };
                return (
                  <tr key={item.item_key} className="align-middle hover:bg-orange-50/30">
                      <td className={cell}>
                        <input
                          type="checkbox"
                          disabled={busy}
                          aria-label={`Select ${item.title}`}
                          checked={selection.includes(item.item_key)}
                          onChange={(event) => {
                            selectVisible(
                              event.target.checked
                                ? [...selection, item.item_key]
                                : selection.filter((key) => key !== item.item_key),
                            );
                          }}
                        />
                      </td>
                      <th scope="row" className={cell + " min-w-48"}>
                        <div className="flex items-center gap-2">
                          <Thumbnail key={item.image || item.links[0]} item={item} />
                          <div className="min-w-0">
                            {field === "title" ? (
                              editor(item, field)
                            ) : (
                              <div className="flex items-center font-bold text-slate-950">
                                <span className="block max-w-52 truncate" title={item.title}>
                                  {item.title}
                                </span>
                                {pencil("Edit title", "title")}
                              </div>
                            )}
                            <span className="text-xs font-normal text-slate-500">{kindNames[item.kind]}</span>
                          </div>
                        </div>
                      </th>
                      {activeColumns.map(([label]) => (
                        <td className={cell} data-column={label} key={label}>
                          {values[label]}
                        </td>
                      ))}
                      <td className={cell}>
                        <RowActions title={item.title}>
                          <button onClick={() => open(item, "description")}>{edit ? "Edit details" : "View details"}</button>
                          {flags.health && <button onClick={() => open(item, "health")}>Check link health</button>}
                          {item.kind === "direct" && edit && (
                            <button onClick={() => open(item, "status")}>Change activation</button>
                          )}
                          {destination && /^https?:\/\//i.test(destination) && (
                            <>
                              <a className={action} href={destination} target="_blank" rel="noreferrer">
                                Open destination
                              </a>
                              <button
                                className={action + " text-left"}
                                onClick={() =>
                                  void navigator.clipboard.writeText(destination).then(
                                    () => setNotice("Destination copied."),
                                    () => setNotice("Could not copy the destination."),
                                  )
                                }
                              >
                                Copy destination
                              </button>
                            </>
                          )}
                          <button className={action + " text-left"} onClick={() => open(item, "pages")}>
                            Manage connected pages
                          </button>
                          {item.kind === "direct" && firstPage?.url && (
                            <>
                              <button
                                className={action + " text-left"}
                                onClick={() =>
                                  void navigator.clipboard.writeText(firstPage.url!).then(
                                    () => setNotice("Shareable URL copied."),
                                    () => setNotice("Could not copy the shareable URL."),
                                  )
                                }
                              >
                                Copy permanent URL
                              </button>
                              {flags.pages && (
                                <a className={action} href={`/api/pages/${firstPage.id}/qr-code`}>
                                  Download QR
                                </a>
                              )}
                            </>
                          )}
                        </RowActions>
                      </td>
                    </tr>
                );
              })}
              {!items.length && (
                <tr>
                  <td colSpan={activeColumns.length + 3} className="p-12 text-center text-slate-500">
                    No matching items
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3">
          <label>
            Rows per page{" "}
            <select
              className="ml-2 rounded-lg border border-slate-200 p-1"
              value={size}
              onChange={(event) =>
                router.push(linksProductsUrl({ ...base, size: event.target.value, page: "1" }), { scroll: false })
              }
            >
              {[25, 50, 100].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          <nav aria-label="Pagination" className="flex items-center gap-3">
            {page > 1 && (
              <Link scroll={false} className={action} href={linksProductsUrl({ ...base, page: String(page - 1) })}>
                Previous
              </Link>
            )}
            <span>
              {counts[filter]} results · Page {page} of {Math.max(1, Math.ceil(counts[filter] / size))}
            </span>
            {page * size < counts[filter] && (
              <Link scroll={false} className={action} href={linksProductsUrl({ ...base, page: String(page + 1) })}>
                Next
              </Link>
            )}
          </nav>
        </footer>
      </div>
      {focused && sheet(focused)}
    </section>
  );
}
