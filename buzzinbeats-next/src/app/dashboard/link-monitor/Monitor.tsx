"use client";
import { useState, useRef, useEffect, useTransition } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  replaceLinks,
  recheck,
  findOffers,
  approveOffer,
} from "@/lib/data/master-links";
export type Placement = {
  page: number;
  name: string;
  title: string;
  edit: number;
  image: string | null;
  url: string | null;
};
export type Product = {
  discoverable: string[];
  credits: number;
  id: number;
  pages: Placement[];
  links: string[];
  revision: number;
  status: string;
  checked: string | null;
  results: { code: number | null; status: string; url: string }[];
  history: { when: string; links: string[] }[];
};
const descriptions: Record<string, string> = {
  healthy:
    "The destination responded successfully. Purchase availability is unknown.",
  redirected: "The final destination responded successfully after a redirect.",
  "access restricted":
    "The store restricted access to the checker. The link may still work for visitors.",
  broken: "The destination returned 404 or 410 on consecutive checks.",
  "rate limited": "The store is limiting requests. We’ll retry later.",
  "temporary issue": "The store reported a server error.",
  unverified: "The response was inconclusive. Another check is needed.",
  checking: "Verification is queued or running.",
  unchecked: "No verification result yet.",
};
const label = (s: string) =>
  s === "unchecked"
    ? "Not Checked"
    : s.replace(/\b\w/g, (c) => c.toUpperCase());
const category = (s: string) =>
  s === "broken"
    ? "Broken"
    : ["healthy", "redirected"].includes(s)
      ? "Healthy"
      : ["checking", "unchecked"].includes(s)
        ? "Pending"
        : "Warnings";
const tone: Record<string, string> = {
  Healthy: "bg-emerald-50 text-emerald-800",
  Broken: "bg-rose-50 text-rose-800",
  Warnings: "bg-amber-50 text-amber-800",
  Pending: "bg-slate-100 text-slate-600",
};
function Badge({ s }: { s: string }) {
  return (
    <span
      className={
        "inline-block rounded-full px-2.5 py-1 text-xs font-bold " +
        tone[category(s)]
      }
    >
      {label(s)}
    </span>
  );
}
function domain(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}
function date(raw: string | null) {
  return raw
    ? new Date(raw).toLocaleString("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "UTC",
      }) + " UTC"
    : "Never";
}
const button =
  "rounded-xl bg-primary px-4 py-2 font-bold text-white disabled:opacity-50";
const field = "min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2";
function Identity({ p }: { p: Product }) {
  const first = p.pages[0];
  return (
    <div className="flex min-w-0 items-center gap-3">
      {first.image && (
        <Image unoptimized width={44} height={44}
          alt=""
          src={first.image}
          className="size-11 rounded-xl border border-slate-100 object-cover"
        />
      )}
      <strong className="break-words text-slate-900">{first.title}</strong>
    </div>
  );
}
function Pages({ p }: { p: Product }) {
  return (
    <ul className="divide-y divide-slate-100">
      {p.pages.map((r) => (
        <li key={r.page} className="flex gap-3 py-3">
          <span className="flex-1">{r.name}</span>
          <a href={"/dashboard/pages/" + r.page}>Editor ↗</a>
          {r.url && (
            <a href={r.url} target="_blank" rel="noreferrer">
              View ↗
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}
export default function Monitor({
  products,
  initial,
}: {
  products: Product[];
  initial: number;
}) {
  const [query, Q] = useState(""),
    [status, S] = useState(""),
    [page, P] = useState(""),
    [sort, T] = useState("Status"),
    [reverse, R] = useState(false),
    [before, B] = useState("");
  const [id, I] = useState(initial),
    [pagesOnly, A] = useState(false),
    [notice, N] = useState("");
  const [offers, setOffers] = useState<Awaited<ReturnType<typeof findOffers>>>(
    [],
  );
  const [busy, start] = useTransition();
  const router = useRouter();
  const modal = useRef<HTMLDialogElement>(null);
  const current = products.find((p) => p.id === id);
  useEffect(() => {
    if (current) modal.current?.showModal();
  }, [current]);
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, 30000);
    return () => clearInterval(timer);
  }, [router]);
  function open(p: Product, only = false) {
    setOffers([]);
    I(p.id);
    A(only);
    N("");
  }
  function queue(mid: number | null) {
    start(async () => {
      try {
        const count = await recheck(mid);
        N(
          count
            ? count + " queued for verification"
            : "No checks queued. Check your daily allowance or pending jobs.",
        );
      } catch {
        N("Could not request verification.");
      }
    });
  }
  function save(p: Product, urls: string[], restore = false) {
    if (!restore && JSON.stringify(urls) === JSON.stringify(p.links)) {
      queue(p.id);
      return;
    }
    start(async () => {
      try {
        await replaceLinks(
          p.id,
          p.revision,
          urls,
          restore ? "restore" : "monitor",
        );
        N("Saved across all pages. Verification queued.");
        modal.current?.close();
      } catch {
        N("Check the public URLs and refresh if another edit was saved.");
      }
    });
  }
  const cols = [
    "Product",
    "Destination",
    "Pages",
    "Status",
    "HTTP",
    "Last checked",
  ];
  function key(p: Product) {
    return [
      p.pages[0].title,
      domain(p.links[0]),
      p.pages.length,
      ["Broken", "Warnings", "Pending", "Healthy"].indexOf(category(p.status)) +
        p.status,
      p.results[0]?.code ?? 0,
      p.checked ?? "",
    ][cols.indexOf(sort)];
  }
  const rows = products
    .filter(
      (p) =>
        (!status || p.status === status) &&
        (!page || p.pages.some((r) => String(r.page) === page)) &&
        (!before || !p.checked || p.checked.slice(0, 10) <= before) &&
        [...p.links, ...p.pages.flatMap((r) => [r.title, r.name])]
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase()),
    )
    .sort(
      (a, b) =>
        String(key(a)).localeCompare(String(key(b)), undefined, {
          numeric: true,
        }) * (reverse ? -1 : 1),
    );
  return (
    <main className="mx-auto max-w-7xl space-y-6 text-sm text-slate-600">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-950">
            Link Health Monitor
          </h1>
          <p className="mt-1">
            Review store destinations across your landing pages.
          </p>
        </div>
        <button disabled={busy} className={button} onClick={() => queue(null)}>
          Recheck all problematic links
        </button>
      </header>
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {["Total monitored", "Healthy", "Warnings", "Broken"].map((name, i) => (
          <div
            key={name}
            className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm"
          >
            <span
              className={
                "float-right rounded-xl p-2 material-symbols-outlined " +
                (tone[name] ?? "bg-orange-50 text-primary")
              }
            >
              {["inventory_2", "check_circle", "warning", "link_off"][i]}
            </span>
            {name}
            <strong className="mt-2 block text-3xl text-slate-950">
              {products.filter((p) => !i || category(p.status) === name).length}
            </strong>
          </div>
        ))}
      </section>
      {!current && notice && <p role="status">{notice}</p>}
      <section className="space-y-3 rounded-2xl border border-orange-100 bg-white p-3 shadow-sm">
        <div className="flex flex-wrap gap-2">
          <input
            className={field + " grow"}
            placeholder="Search products, domains or pages"
            value={query}
            onChange={(e) => Q(e.target.value)}
          />
          <select
            aria-label="Status"
            className={field}
            onChange={(e) => S(e.target.value)}
          >
            <option value="">All statuses</option>
            {Object.keys(descriptions).map((s) => (
              <option key={s} value={s}>
                {label(s)}
              </option>
            ))}
          </select>
          <select
            aria-label="Page"
            className={field}
            onChange={(e) => P(e.target.value)}
          >
            <option value="">All pages</option>
            {[
              ...new Map(
                products.flatMap((p) =>
                  p.pages.map((r) => [r.page, r.name] as const),
                ),
              ),
            ].map(([n, t]) => (
              <option key={n} value={n}>
                {t}
              </option>
            ))}
          </select>
          <label className={field}>
            Checked by <input type="date" onChange={(e) => B(e.target.value)} />
          </label>
          <select
            aria-label="Sort"
            className={field}
            value={sort}
            onChange={(e) => T(e.target.value)}
          >
            {cols.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <button
            className={field}
            onClick={() => R(!reverse)}
            aria-label="Reverse order"
          >
            {reverse ? "↓" : "↑"}
          </button>
        </div>
        <div className="hidden grid-cols-[2fr_1.4fr_.6fr_1.3fr_.6fr_1.3fr_1fr] gap-2 rounded-xl bg-orange-50/60 p-3 text-xs font-bold uppercase tracking-wide xl:grid">
          {[...cols, "Actions"].map((c) => (
            <span key={c}>{c}</span>
          ))}
        </div>
        {rows.map((p) => (
          <article
            key={p.id}
            className="grid items-center gap-3 rounded-xl border border-slate-100 p-3 xl:grid-cols-[2fr_1.4fr_.6fr_1.3fr_.6fr_1.3fr_1fr] xl:gap-2 xl:border-0 xl:border-b"
          >
            <Identity p={p} />
            <span className="truncate" title={p.links[0]}>
              {domain(p.links[0])}
            </span>
            <button
              className="text-left font-bold text-primary"
              onClick={() => open(p, true)}
            >
              {p.pages.length} <span className="xl:hidden">pages</span>
            </button>
            <div>
              <Badge s={p.status} />
            </div>
            <span>
              <span className="xl:hidden">HTTP </span>
              {p.results[0]?.code ?? "—"}
            </span>
            <span className="text-xs">{date(p.checked)}</span>
            <button
              className="rounded-xl bg-orange-50 px-2 py-2 font-bold text-orange-800"
              onClick={() => open(p)}
            >
              {p.status === "broken" ? "Fix Link" : "Review Link"}
            </button>
            {p.links.length > 1 && (
              <details className="col-span-full">
                <summary className="cursor-pointer">
                  {p.links.length} store destinations
                </summary>
                {p.links.map((url, i) => {
                  const r = p.results.find((x) => x.url === url);
                  return (
                    <p key={i} className="break-all py-2">
                      <Badge s={r?.status ?? "unchecked"} /> {r?.code} · {url}
                    </p>
                  );
                })}
              </details>
            )}
          </article>
        ))}
        {!rows.length && (
          <p className="p-8 text-center">No matching products</p>
        )}
      </section>
      <dialog
        ref={modal}
        onClose={() => I(0)}
        className="m-auto max-h-[90dvh] w-[min(94vw,36rem)] overflow-y-auto rounded-3xl p-6 shadow-xl backdrop:bg-slate-950/45"
      >
        {current && (
          <form
            key={current.id + "-" + current.revision}
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              save(
                current,
                new FormData(e.currentTarget).getAll("url").map(String),
              );
            }}
          >
            <button
              type="button"
              aria-label="Close"
              className="float-right text-xl"
              onClick={() => modal.current?.close()}
            >
              ×
            </button>
            <Identity p={current} />
            {pagesOnly ? (
              <Pages p={current} />
            ) : (
              <>
                <p>Last checked · {date(current.checked)}</p>
                <div className="rounded-xl bg-orange-50 p-3">
                  Updating this product link will automatically update all{" "}
                  {current.pages.length} landing pages containing this product.
                  You do not need to publish your pages again.
                </div>
                <details>
                  <summary className="cursor-pointer font-bold">
                    {current.pages.length} affected pages
                  </summary>
                  <Pages p={current} />
                </details>
                {current.links.map((url, i) => {
                  const result = current.results.find((r) => r.url === url),
                    s =
                      current.status === "checking"
                        ? "checking"
                        : (result?.status ?? "unchecked");
                  return (
                    <fieldset
                      key={i}
                      className="min-w-0 space-y-2 border-t border-slate-100 pt-3"
                    >
                      <Badge s={s} /> HTTP {result?.code ?? "—"}
                      <p>{descriptions[s]}</p>
                      <p className="break-all text-xs">{url}</p>
                      {/^https?:\/\//i.test(url) && (
                        <a
                          className="font-bold text-primary"
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Visit Current Link ↗
                        </a>
                      )}
                      <label className="block">
                        Replacement destination URL
                        <input
                          className={field + " mt-1 w-full"}
                          required
                          type="url"
                          name="url"
                          defaultValue={url}
                        />
                      </label>
                      {s === "broken" &&
                        current.discoverable?.includes(url) && (
                          <button
                            type="button"
                            className="font-bold text-primary"
                            disabled={busy}
                            onClick={() =>
                              start(async () => {
                                try {
                                  const list = await findOffers(
                                    id,
                                    current.revision,
                                    i,
                                  );
                                  setOffers(list);
                                  N(
                                    list.length
                                      ? ""
                                      : "No verified offers or allowance available.",
                                  );
                                } catch {
                                  N("Discovery unavailable.");
                                }
                              })
                            }
                          >
                            Find replacements · {current.credits} credits
                          </button>
                        )}
                    </fieldset>
                  );
                })}
                {offers
                  .filter(
                    ({ offer: o }) =>
                      o.id === id && o.revision === current.revision,
                  )
                  .map(({ offer, proof }) => (
                    <div className="rounded-xl bg-slate-50 p-4" key={proof}>
                      <strong>
                        {offer.item.kind === "similar"
                          ? "Different product"
                          : "Same product"}{" "}
                        · {offer.item.title}
                      </strong>
                      <Image unoptimized width={64} height={64}
                        alt=""
                        src={offer.item.image}
                        className="size-16 object-contain"
                      />
                      <p>
                        {offer.item.description} {offer.item.price}{" "}
                        {offer.item.currency}
                      </p>
                      <p className="break-all">{offer.item.url}</p>
                      <Pages p={current} />
                      <button
                        className={button}
                        disabled={busy}
                        type="button"
                        onClick={() => {
                          if (
                            confirm(
                              "Approve this replacement on all attached pages?",
                            )
                          )
                            start(async () => {
                              try {
                                await approveOffer(offer, proof);
                                modal.current?.close();
                                N("Replacement saved.");
                              } catch {
                                N("Offer unavailable. Refresh and try again.");
                              }
                            });
                        }}
                      >
                        Approve replacement
                      </button>
                    </div>
                  ))}
                {!current.discoverable?.length && (
                  <p className="text-xs">
                    Smart Link Recovery · Authorized product discovery is
                    unavailable. Enter a replacement manually and keep your
                    affiliate parameters.
                  </p>
                )}
                {current.history.length > 0 && (
                  <details>
                    <summary>Previous destinations</summary>
                    {current.history.map((h, i) => (
                      <button
                        type="button"
                        disabled={busy}
                        key={i}
                        className="block break-all py-2 text-left"
                        onClick={() => {
                          if (
                            confirm(
                              "Restore these destinations across all attached pages?",
                            )
                          )
                            save(current, h.links, true);
                        }}
                      >
                        Restore {date(h.when)} · {h.links.join(" · ")}
                      </button>
                    ))}
                  </details>
                )}
                <div className="flex flex-wrap gap-4 font-bold text-primary">
                  <button
                    disabled={busy}
                    type="button"
                    onClick={() => queue(id)}
                  >
                    Recheck Link
                  </button>
                  <a
                    href={`/dashboard/pages/${current.pages[0].page}?product=${current.pages[0].edit}`}
                  >
                    Edit Product
                  </a>
                </div>
                <p role="status">{notice}</p>
                <div className="flex justify-end gap-4">
                  <button type="button" onClick={() => modal.current?.close()}>
                    Cancel
                  </button>
                  <button className={button} disabled={busy}>
                    Save &amp; Recheck
                  </button>
                </div>
              </>
            )}
          </form>
        )}
      </dialog>
    </main>
  );
}
