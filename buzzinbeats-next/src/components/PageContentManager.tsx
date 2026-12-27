"use client";
import { useEffectEvent, useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import AffiliateDisclosure from "./AffiliateDisclosure";
import PreviewViewport from "./PreviewViewport";
import BuilderView from "./BuilderView";
import {
  choices,
  kinds,
  presets,
  type Design,
  type Block,
} from "@/lib/builder";
import "./builder.css";
import type { Flags } from "@/lib/features";
import AsinImportForm from "@/components/AsinImportForm";
import ProductForm from "@/components/ProductForm";
import RedirectLinkForm from "@/components/RedirectLinkForm";
import DigitalProductForm from "@/components/DigitalProductForm";
import { SOCIAL_PLATFORMS, type SocialLinkRow } from "@/lib/public-page/social-platforms";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRow = any;

export default function PageContentManager({
  library,
  share,
  previewHeader,
  previewSections,
  previewFooter,
  publicAccess,
  published,
  publicUrl,
  initialLayout,
  saveLayout,
  freezeLegacy,
  flags,
  pageId,
  pageNumber,

  hasAmazonStoreId,
  countries,
  userStores,
  defaultShowPrice,
  products,
  redirectLinks,
  digitalProducts,
  createProduct,
  updateProduct,

  createRedirectLink,
  updateRedirectLink,

  createDigitalProduct,
  updateDigitalProduct,
  socialLinks: initialSocialLinks,
  saveSocialLink,
}: {
  library: AnyRow[];
  share: React.ReactNode;
  previewHeader: React.ReactNode;
  previewSections: React.ReactNode;
  previewFooter: React.ReactNode;
  publicAccess: boolean;
  published: boolean;
  publicUrl: string;
  initialLayout: Design;
  freezeLegacy: () => Promise<void>;
  saveLayout: (layout: Design, publish?: boolean) => Promise<void>;
  flags: Flags;
  pageId: number;
  pageNumber: string;

  hasAmazonStoreId: boolean;
  countries: AnyRow[];
  userStores: AnyRow[];
  defaultShowPrice: boolean;
  products: AnyRow[];
  redirectLinks: AnyRow[];
  digitalProducts: AnyRow[];
  createProduct: (formData: FormData) => Promise<void>;
  updateProduct: (formData: FormData) => Promise<void>;
  createRedirectLink: (formData: FormData) => Promise<void>;
  updateRedirectLink: (formData: FormData) => Promise<void>;
  createDigitalProduct: (formData: FormData) => Promise<void>;
  updateDigitalProduct: (formData: FormData) => Promise<void>;
  socialLinks: SocialLinkRow[];
  saveSocialLink: (input: { platform: string; label: string; url: string; icon?: string }) => Promise<SocialLinkRow & { is_enabled: boolean; sort_order: number }>;
}) {
  const groups = [products, redirectLinks, digitalProducts];
  const router = useRouter();
  const [design, setDesign] = useState(initialLayout);
  const [socialLinks, setSocialLinks] = useState(initialSocialLinks);
  const [newSocial, setNewSocial] = useState({ platform: "instagram", label: "", url: "", icon: "" });
  const [socialError, setSocialError] = useState("");
  const [savingSocial, setSavingSocial] = useState(false);
  const [past, setPast] = useState<Design[]>([]),
    [future, setFuture] = useState<Design[]>([]);
  const [size, resize] = useState(390),
    [preview, setPreview] = useState(false),
    [search, setSearch] = useState("");
  const [selection, select] = useState("Header"),
    [left, collapseLeft] = useState(false),
    [right, collapseRight] = useState(false);
  useEffect(() => {
    const small = matchMedia("(max-width: 899px)");
    function closePanels() {
      if (small.matches) {
        collapseLeft(true);
        collapseRight(true);
        resize(390);
      }
    }
    const frame = requestAnimationFrame(closePanels);
    small.addEventListener("change", closePanels);
    return () => {
      cancelAnimationFrame(frame);
      small.removeEventListener("change", closePanels);
    };
  }, []);
  const [structureWidth, setStructureWidth] = useState(254);
  const [settingsWidth, setSettingsWidth] = useState<number | null>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState(1280);
  useEffect(() => {
    const container = canvas.current;
    if (!container) return;
    const observer = new ResizeObserver(([entry]) =>
      setAvailable(entry.contentRect.width),
    );
    observer.observe(container);
    return () => observer.disconnect();
  }, []);
  function handle(rightSide: boolean) {
    const update = rightSide ? setSettingsWidth : setStructureWidth;
    return (
      <button
        aria-label={rightSide ? "Resize settings" : "Resize structure"}
        className="bb-resize"
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const width = rightSide ? innerWidth - e.clientX : e.clientX;
          update(Math.max(220, Math.min(innerWidth * 0.4, width)));
        }}
        onKeyDown={(e) => {
          if (["ArrowLeft", "ArrowRight"].includes(e.key))
            update((w: number | null) =>
              Math.max(
                220,
                Math.min(
                  innerWidth * 0.4,
                  (w ?? innerWidth * 0.38) +
                    (e.key === "ArrowRight" ? 1 : -1) * (rightSide ? -16 : 16),
                ),
              ),
            );
        }}
      />
    );
  }
  const [live, setLive] = useState(published),
    [status, setStatus] = useState("Saved"),
    [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<AnyRow>(null);
  const [panel, setPanel] = useState("");
  const queue = useRef(Promise.resolve()),
    drag = useRef("");
  const [saved, setSaved] = useState(initialLayout);
  const [pendingWrites, setPendingWrites] = useState(0);
  const dirty = saved !== design || pendingWrites > 0;
  const [formDirty, markForm] = useState(false);
  function leaveForm() {
    return !formDirty || window.confirm("Discard unsaved listing changes?");
  }
  function change(p: Partial<Design>) {
    setPast([...past.slice(-49), design]);
    setFuture([]);
    setDesign({ ...design, ...p });
    setStatus("Unsaved");
  }
  function save(doc: Design, publish = false) {
    setPendingWrites((n) => n + 1);
    setStatus(publish ? "Publishing…" : "Saving…");
    const task = queue.current.then(() => saveLayout(doc, publish));
    queue.current = task.catch(() => {});
    return task.then(
      () => {
        setPendingWrites((n) => n - 1);
        setSaved(doc);
        setStatus("Saved");
        if (publish) {
          setLive(true);
          router.refresh();
        }
        return true;
      },
      () => {
        setPendingWrites((n) => n - 1);
        setStatus("Failed · Retry");
        return false;
      },
    );
  }
  const autosave = useEffectEvent((doc: Design) => save(doc));
  useEffect(() => {
    if (!dirty && !formDirty) return;
    const timer =
      dirty && !pendingWrites && status !== "Failed · Retry"
        ? setTimeout(() => autosave(design), 850)
        : undefined;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", warn);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("beforeunload", warn);
    };
  }, [design, dirty, formDirty, pendingWrites, status]);
  const block = design.blocks.find((b) => b.id === selection);
  const [adding, setAdding] = useState(false);
  const [position, setPosition] = useState<number>();
  const [choice, pick] = useState<number>();
  const [tab, setTab] = useState("Content");
  const [checked, check] = useState<number[]>([]);
  const [problem, report] = useState("");
  function focus(id: string) {
    if (!leaveForm()) return;
    markForm(false);
    setPosition(undefined);
    setAdding(false);
    setTab("Content");
    check([]);
    report("");
    select(id);
    collapseRight(false);
    setPanel("");
    setEditing(null);
    if (innerWidth < 900) collapseLeft(true);
  }

  const focusImported = useEffectEvent((id: string) => focus(id));
  const seen = useRef(new Set(initialLayout.blocks.map((b) => b.id)));
  useEffect(() => {
    const fresh = initialLayout.blocks.filter((b) => !seen.current.has(b.id));
    if (fresh.length) {
      fresh.forEach((b) => seen.current.add(b.id));
      queueMicrotask(() => {
        setDesign((prev) => {
          const target = prev.blocks.find(
            (b) =>
              b.id === selection &&
              (b.kind === 3 ? 0 : b.kind) === fresh[0].kind,
          );
          if (!target) return { ...prev, blocks: [...prev.blocks, ...fresh] };
          return {
            ...prev,
            blocks: [
              ...prev.blocks.map((b) =>
                b === target
                  ? { ...b, refs: [...b.refs, ...fresh.flatMap((x) => x.refs)] }
                  : b,
              ),
            ],
          };
        });
        focusImported(
          block && (block.kind === 3 ? 0 : block.kind) === fresh[0].kind
            ? block.id
            : fresh[0].id,
        );
      });
    }
  }, [initialLayout, selection, block]);
  function patch(b: Block, p: Partial<Block>) {
    change({
      blocks: design.blocks.map((x) => (x === b ? { ...b, ...p } : x)),
    });
  }
  function openLibrary(index?: number) {
    if (!leaveForm()) return;
    markForm(false);
    setPanel("");
    setAdding(true);
    collapseLeft(false);
    if (innerWidth < 900) collapseRight(true);
    setPosition(index);
    pick(undefined);
    setSearch("");
  }
  function gallery(
    kind: number,
    current: string | undefined,
    apply: (v: string) => void,
  ) {
    return (
      <div className="visual-options">
        {choices(kind).map((name, i) => (
          <button
            key={name}
            aria-pressed={current === name}
            onClick={() => apply(name)}
          >
            <span className="mini" data-layout={name}>
              {Array.from({ length: [4, 3, 1, 2, 3, 3][i] }, (_, j) => (
                <i key={j}>
                  <b />
                  <em />
                </i>
              ))}
            </span>
            {name}
          </button>
        ))}
      </div>
    );
  }
  function insert(kind: number, source?: Block, layout?: string) {
    const b = { kind, refs: [], layout, ...(kind === 7 && !source ? { socialIds: socialLinks.filter((s) => (s as AnyRow).is_enabled !== false).map((s) => s.id) } : {}), ...source, id: crypto.randomUUID() };
    const blocks = design.blocks.slice();
    blocks.splice(
      source ? blocks.indexOf(source) + 1 : (position ?? blocks.length),
      0,
      b,
    );
    change({ blocks });
    focus(b.id);
    if (kind < 4 && !source)
      setPanel(kind === 0 || kind === 3 ? "choose" : "form");
  }
  function move(b: Block, i: number) {
    const blocks = design.blocks.filter((x) => x !== b);
    blocks.splice(Math.max(0, i), 0, b);
    change({ blocks });
  }
  function icon(name: string, label: string, fn: () => void, disabled = false) {
    return (
      <button disabled={disabled} title={label} aria-label={label} onClick={fn}>
        <span className="material-symbols-outlined">{name}</span>
      </button>
    );
  }
  function actions(b: Block) {
    const i = design.blocks.indexOf(b);
    return (
      <div className="bb-actions bg-white text-slate-700">
        {icon("edit", "Edit", () => focus(b.id))}
        {icon("content_copy", "Duplicate", () => insert(b.kind, b))}
        {icon("arrow_upward", "Move up", () => move(b, i - 1), !i)}
        {icon(
          "arrow_downward",
          "Move down",
          () => move(b, i + 1),
          i === design.blocks.length - 1,
        )}
        {icon(
          b.hidden ? "visibility_off" : "visibility",
          "Toggle visibility",
          () => patch(b, { hidden: !b.hidden }),
        )}
        {icon("delete", "Remove block", () => {
          change({ blocks: design.blocks.filter((x) => x !== b) });
          focus("Header");
        })}
      </div>
    );
  }
  function nav(id: string, glyph: string, label = id) {
    return (
      <button
        className={"bb-nav " + (selection === id ? "chosen" : "")}
        onClick={() => focus(id)}
      >
        <span className="material-symbols-outlined">{glyph}</span>
        {label}
      </button>
    );
  }
  function field(
    label: string,
    value: string | undefined,
    fn: (v: string) => void,
    max = 500,
    multi = false,
  ) {
    const props = {
      value: value || "",
      maxLength: max,
      onChange: (
        e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
      ) => fn(e.target.value),
    };
    return (
      <label>
        {label}
        {multi ? <textarea rows={4} {...props} /> : <input {...props} />}
      </label>
    );
  }
  function options(
    label: string,
    value: string,
    values: string[],
    fn: (v: string) => void,
  ) {
    return (
      <label>
        {label}
        <select value={value} onChange={(e) => fn(e.target.value)}>
          {values.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
    );
  }
  function color(label: string, value: string, fn: (v: string) => void) {
    return (
      <label>
        {label}
        <input
          type="color"
          value={value}
          onChange={(e) => fn(e.target.value)}
        />
      </label>
    );
  }
  function range(
    label: string,
    value: number,
    max: number,
    fn: (n: number) => void,
    min = 0,
  ) {
    return (
      <label>
        {label} · {value}px
        <input
          type="range"
          min={min}
          max={max}
          value={value}
          onChange={(e) => fn(+e.target.value)}
        />
      </label>
    );
  }
  const settings = "/dashboard/pages/create?edit=" + pageId;
  function done() {
    markForm(false);
    setPanel("");
    setEditing(null);
    router.refresh();
  }
  function submit(action: typeof createProduct) {
    return async (fd: FormData) => {
      await action(fd);
      done();
    };
  }
  function controls(b: Block) {
    const type = b.kind === 3 ? 0 : b.kind;
    const rows = groups[type] || [];
    const update = (p: Partial<Block>) => patch(b, p);
    const availableProducts = [
      ...products.filter((row) => !b.refs.includes("0-" + row.id)),
      ...library,
    ];
    const common = { pageId, onCancelEdit: done, editing };
    return (
      <>
        <div className="flex gap-2 bb-tabs">
          {(type < 3
            ? ["Content", "Layout", "Style"]
            : ["Content", "Style"]
          ).map((t) => (
            <button
              key={t}
              className={tab === t ? "chosen" : ""}
              onClick={() => {
                if (leaveForm()) {
                  markForm(false);
                  setPanel("");
                  setTab(t);
                }
              }}
            >
              {t}
            </button>
          ))}
        </div>
        {tab === "Content" && (
          <>
            {field("Section title", b.title, (title) => update({ title }))}
            {type < 3 && (
              <>
                {[...rows]
                  .sort((a, c) => {
                    const rank = (r: AnyRow) => {
                      const i = b.refs.indexOf(type + "-" + r.id);
                      return i < 0 ? Infinity : i;
                    };
                    return rank(a) - rank(c);
                  })
                  .map((row) => {
                    const key = type + "-" + row.id;
                    return (
                      <div key={key} className="flex items-center gap-1">
                        <label className="flex-1">
                          <input
                            type="checkbox"
                            checked={b.refs.includes(key)}
                            onChange={(e) =>
                              update({
                                refs: e.target.checked
                                  ? [...b.refs, key]
                                  : b.refs.filter((r) => r !== key),
                              })
                            }
                          />
                          {row.title}
                        </label>
                        {b.refs.includes(key) &&
                          [-1, 1].map((step) => {
                            const i = b.refs.indexOf(key);
                            return (
                              <span key={step}>
                                {icon(
                                  step < 0 ? "arrow_upward" : "arrow_downward",
                                  "Move item " + (step < 0 ? "up" : "down"),
                                  () => {
                                    const refs = b.refs.slice();
                                    refs.splice(i, 1);
                                    refs.splice(i + step, 0, key);
                                    update({ refs });
                                  },
                                  i + step < 0 || i + step >= b.refs.length,
                                )}
                              </span>
                            );
                          })}
                        {icon("edit", "Edit listing", () => {
                          setEditing(row);
                          setPanel("form");
                        })}
                      </div>
                    );
                  })}
                <button
                  onClick={() => {
                    setEditing(null);
                    setPanel(type ? "form" : "choose");
                  }}
                >
                  ＋ Add {kinds[type]}
                </button>
                {(panel === "choose" || panel === "library") && (
                  <div className="fixed inset-0 z-50 grid place-items-center bg-black/30 p-4">
                    <div
                      role="dialog"
                      aria-modal="true"
                      aria-label="Add products"
                      className="bb-picker"
                    >
                      <button
                        className="float-right"
                        disabled={busy}
                        onClick={() => setPanel("")}
                      >
                        Close
                      </button>
                      <h2>Add products</h2>
                      {panel === "choose" ? (
                        [
                          ...(flags.amazon
                            ? [
                                [
                                  "download",
                                  "Import from Amazon",
                                  "Use an ASIN or product URL",
                                  "amazon",
                                ],
                              ]
                            : []),
                          [
                            "add_box",
                            "Add manually",
                            "Enter details and store links",
                            "form",
                          ],
                          [
                            "library_books",
                            "My Products",
                            "Choose saved products",
                            "library",
                          ],
                        ].map(([glyph, name, hint, key]) => (
                          <button
                            className="bb-choice"
                            key={key}
                            onClick={() => setPanel(key)}
                          >
                            <span className="material-symbols-outlined">
                              {glyph}
                            </span>
                            <strong>
                              {name}
                              <small>{hint}</small>
                            </strong>
                            ›
                          </button>
                        ))
                      ) : (
                        <>
                          {!availableProducts.length && (
                            <p>No more saved products available.</p>
                          )}
                          {availableProducts.map((row) => (
                            <label key={row.id}>
                              <input
                                type="checkbox"
                                disabled={busy}
                                checked={checked.includes(row.id)}
                                onChange={(e) =>
                                  check(
                                    e.target.checked
                                      ? [...checked, row.id]
                                      : checked.filter((id) => id !== row.id),
                                  )
                                }
                              />
                              {row.title}
                            </label>
                          ))}
                          <p>{problem}</p>
                          <button
                            disabled={busy}
                            onClick={() => setPanel("choose")}
                          >
                            Back
                          </button>
                          <button
                            className="bb-primary"
                            disabled={busy || !checked.length}
                            onClick={async () => {
                              setBusy(true);
                              report("");
                              try {
                                const existing = products.filter((row) =>
                                  checked.includes(row.id),
                                );
                                if (existing.length) {
                                  update({
                                    refs: [
                                      ...b.refs,
                                      ...existing.map((row) => "0-" + row.id),
                                    ],
                                  });
                                  check((ids) =>
                                    ids.filter(
                                      (id) =>
                                        !existing.some((row) => row.id === id),
                                    ),
                                  );
                                }
                                for (const id of checked) {
                                  if (existing.some((row) => row.id === id))
                                    continue;
                                  const row = library.find((x) => x.id === id);
                                  const fd = new FormData();
                                  const country = countries.find(
                                    (c) => c.id === row.primary_country_id,
                                  );
                                  for (const [key, value] of Object.entries({
                                    page_id: pageId,
                                    source_id: id,
                                    title: row.title,
                                    description: row.description,
                                    starting_price: row.starting_price,
                                    show_price: row.show_price ? "on" : "",
                                    primary_country_id: row.primary_country_id,
                                    currency_code: country?.currency_code,
                                    currency_symbol: country?.currency_symbol,
                                    primary_country_name: country?.name,
                                  }))
                                    if (value != null)
                                      fd.set(key, String(value));
                                  for (const key of [
                                    "link",
                                    "store_platform",
                                  ]) {
                                    let values = row[key];
                                    if (typeof values === "string") {
                                      try {
                                        values = JSON.parse(values);
                                      } catch {}
                                    }
                                    for (const value of Array.isArray(values)
                                      ? values
                                      : [values])
                                      if (value)
                                        fd.append(
                                          key === "link"
                                            ? "product_link[]"
                                            : "store_platform[]",
                                          value,
                                        );
                                  }
                                  await createProduct(fd);
                                  check((ids) => ids.filter((x) => x !== id));
                                }
                                done();
                              } catch (error) {
                                report(
                                  error instanceof Error
                                    ? error.message
                                    : "Could not add products",
                                );
                                router.refresh();
                              } finally {
                                setBusy(false);
                              }
                            }}
                          >
                            Add selected ({checked.length})
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}
                {panel === "amazon" && (
                  <AsinImportForm
                    beforeImport={freezeLegacy}
                    pageId={pageId}
                    hasStoreId={hasAmazonStoreId}
                  />
                )}
                {panel === "form" && (
                  <div
                    key={editing?.id ?? "new"}
                    onInput={() => markForm(true)}
                    className="border-y py-4"
                  >
                    {type === 0 ? (
                      <ProductForm
                        {...common}
                        countries={countries}
                        userStores={userStores}
                        defaultShowPrice={defaultShowPrice}
                        createAction={submit(createProduct)}
                        updateAction={submit(updateProduct)}
                      />
                    ) : type === 1 ? (
                      <RedirectLinkForm
                        {...common}
                        createAction={submit(createRedirectLink)}
                        updateAction={submit(updateRedirectLink)}
                      />
                    ) : (
                      <DigitalProductForm
                        {...common}
                        createAction={submit(createDigitalProduct)}
                        updateAction={submit(updateDigitalProduct)}
                      />
                    )}
                  </div>
                )}
              </>
            )}{" "}
          </>
        )}
        {type < 3 && tab === "Layout" && (
          <>
            {gallery(type, b.layout, (layout) => update({ layout }))}
            {options(
              "Image ratio",
              b.ratio || "Auto",
              ["Auto", "1/1", "16/9", "4/5"],
              (ratio) =>
                update({ ratio: ratio === "Auto" ? undefined : ratio }),
            )}
            <label>
              <input
                type="checkbox"
                checked={!b.noTitle}
                onChange={() => update({ noTitle: !b.noTitle })}
              />{" "}
              Show section title
            </label>
            <label>
              <input
                type="checkbox"
                checked={!b.noImage}
                onChange={(e) => update({ noImage: !e.target.checked })}
              />{" "}
              Show images
            </label>
            {type !== 1 && (
              <label>
                <input
                  type="checkbox"
                  checked={!b.noPrice}
                  onChange={(e) => update({ noPrice: !e.target.checked })}
                />{" "}
                Show price
              </label>
            )}
          </>
        )}
        {tab === "Content" && (
          <>
            {" "}
            {[0, 1, 3, 8].includes(b.kind) &&
              field("Button label", b.button, (button) => update({ button }))}
            {[5, 6, 8].includes(b.kind) &&
              field(
                b.kind === 8
                  ? "Phone with country code"
                  : b.kind === 6
                    ? "YouTube or HTTPS video URL"
                    : "HTTPS image URL",
                b.url,
                (url) => update({ url }),
                2048,
              )}
            {b.kind === 7 && (
              <div className="space-y-3">
                <p className="text-xs text-slate-500">Choose profile links to show. New links are saved to your profile for reuse on other pages.</p>
                <div className="space-y-2">
                  {socialLinks.map((social) => (
                    <label key={social.id} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={(b.socialIds ?? []).includes(social.id)} onChange={(e) => update({ socialIds: e.target.checked ? [...new Set([...(b.socialIds ?? []), social.id])] : (b.socialIds ?? []).filter((id) => id !== social.id) })} />
                      <span className="material-symbols-outlined text-base" style={{ color: SOCIAL_PLATFORMS[social.platform]?.color }}>{social.icon || SOCIAL_PLATFORMS[social.platform]?.icon || "link"}</span>
                      {social.platform === "custom" ? social.label || "Custom link" : SOCIAL_PLATFORMS[social.platform]?.label || social.platform}
                    </label>
                  ))}
                  {!socialLinks.length && <p className="text-xs text-slate-500">No saved links yet. Add one below.</p>}
                </div>
                <div className="space-y-2 rounded-lg border border-slate-200 p-3">
                  <label className="block text-xs font-semibold">Add a profile link</label>
                  <select className="w-full rounded border p-2 text-sm" value={newSocial.platform} onChange={(e) => setNewSocial({ ...newSocial, platform: e.target.value })}>
                    {Object.entries(SOCIAL_PLATFORMS).filter(([key]) => key !== "custom").map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
                    <option value="custom">Custom</option>
                  </select>
                  {newSocial.platform === "custom" && <input className="w-full rounded border p-2 text-sm" placeholder="Link name" value={newSocial.label} onChange={(e) => setNewSocial({ ...newSocial, label: e.target.value })} />}
                  <input className="w-full rounded border p-2 text-sm" placeholder="https://…" value={newSocial.url} onChange={(e) => setNewSocial({ ...newSocial, url: e.target.value })} />
                  {newSocial.platform === "custom" && <input className="w-full rounded border p-2 text-sm" placeholder="Optional icon name (for example: star)" value={newSocial.icon} onChange={(e) => setNewSocial({ ...newSocial, icon: e.target.value })} />}
                  {socialError && <p role="alert" className="text-xs text-red-600">{socialError}</p>}
                  <button type="button" className="rounded bg-slate-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50" disabled={savingSocial || !newSocial.url.trim()} onClick={async () => { setSavingSocial(true); setSocialError(""); try { const saved = await saveSocialLink(newSocial); setSocialLinks((items) => [...items, saved]); update({ socialIds: [...new Set([...(b.socialIds ?? []), saved.id])] }); setNewSocial({ platform: "instagram", label: "", url: "", icon: "" }); } catch (error) { setSocialError(error instanceof Error ? error.message : "Could not save this link"); } finally { setSavingSocial(false); } }}>{savingSocial ? "Saving…" : "Save to profile and add"}</button>
                </div>
              </div>
            )}
            {[4, 5, 8].includes(b.kind) &&
              field(
                (
                  {
                    4: "Text",
                    5: "Optional HTTPS destination",
                    8: "Message",
                  } as Record<number, string>
                )[b.kind],
                b.text,
                (text) => update({ text }),
                12000,
                true,
              )}
            {b.kind === 9 &&
              range("Padding", b.gap ?? 16, 120, (gap) => update({ gap }))}
          </>
        )}
        {tab === "Style" && (
          <>
            <label>
              <input
                type="checkbox"
                checked={!b.color && !b.accent && !b.card && b.radius == null}
                onChange={(e) =>
                  update(
                    e.target.checked
                      ? {
                          color: undefined,
                          accent: undefined,
                          card: undefined,
                          radius: undefined,
                        }
                      : { color: design.ink },
                  )
                }
              />{" "}
              Use page theme
            </label>
            {(b.color || b.accent || b.card || b.radius != null) && (
              <>
                {color("Text", b.color || design.ink, (color) =>
                  update({ color }),
                )}
                {type < 4 &&
                  color("Accent", b.accent || design.accent, (accent) =>
                    update({ accent }),
                  )}
                {options(
                  "Card",
                  b.card || design.card,
                  ["Plain", "Outline", "Shadow"],
                  (card) => update({ card }),
                )}
                {type < 4 &&
                  options(
                    "Buttons",
                    ["Sharp", "Rounded", "Pill"][
                      [0, 12, 48].indexOf(b.radius ?? design.radius)
                    ],
                    ["Sharp", "Rounded", "Pill"],
                    (v) =>
                      update({
                        radius: [0, 12, 48][
                          ["Sharp", "Rounded", "Pill"].indexOf(v)
                        ],
                      }),
                  )}
              </>
            )}
          </>
        )}
      </>
    );
  }

  return (
    <div className="bb fixed inset-0 z-40 flex flex-col bg-[#f1f3f6] text-sm text-slate-800">
      <div className={preview ? "bb-bar" : "bb-bar bb-edit"}>
        {preview ? (
          <button onClick={() => setPreview(false)}>Close preview</button>
        ) : (
          <>
            <button
              onClick={async () => {
                if (leaveForm() && (!dirty || (await save(design))))
                  router.push("/dashboard/pages");
              }}
            >
              <span aria-hidden="true">←</span> Exit
              <span className="hidden sm:inline"> Editor</span>
            </button>
            <span>{pageNumber}</span>
            <input
              aria-label="Page name"
              maxLength={50}
              value={design.title}
              onChange={(e) => change({ title: e.target.value })}
            />
            <span>
              {live
                ? publicAccess
                  ? "Published"
                  : "Published · Access paused"
                : "Draft"}
            </span>
            <button aria-live="polite" onClick={() => save(design)}>
              {formDirty
                ? "Save listing first"
                : dirty && status === "Saved"
                  ? "Unsaved"
                  : status}
            </button>
            {icon(
              "undo",
              "Undo",
              () => {
                setFuture([design, ...future]);
                setDesign(past.at(-1)!);
                setPast(past.slice(0, -1));
                setStatus("Unsaved");
              },
              !past.length,
            )}
            {icon(
              "redo",
              "Redo",
              () => {
                setPast([...past, design]);
                setDesign(future[0]);
                setFuture(future.slice(1));
                setStatus("Unsaved");
              },
              !future.length,
            )}
            {icon("left_panel_open", "Toggle structure", () => {
              collapseLeft(!left);
              if (innerWidth < 900) collapseRight(true);
            })}
            {icon("right_panel_open", "Toggle settings", () => {
              collapseRight(!right);
              if (innerWidth < 900) collapseLeft(true);
            })}
          </>
        )}
        {!preview && !publicAccess && (
          <Link
            className="bb-access text-xs text-orange-800 underline"
            href="/profile/subscription"
          >
            Subscription needed for public viewing
          </Link>
        )}
        <div className="flex flex-1 justify-center">
          {["smartphone", "tablet_mac", "desktop_windows"].map((x, i) => (
            <span
              key={x}
              className={size === [390, 768, 1280][i] ? "chosen" : ""}
            >
              {icon(x, ["Mobile", "Tablet", "Desktop"][i], () =>
                resize([390, 768, 1280][i]),
              )}
            </span>
          ))}
        </div>
        {!preview && (
          <>
            <button
              onClick={() => {
                setPreview(true);
                if (panel === "share") setPanel("");
              }}
            >
              Preview
            </button>
            {live && (
              <a
                className="px-2"
                href={publicUrl}
                target="_blank"
                rel="noopener"
              >
                View Page ↗
              </a>
            )}
            <button
              disabled={formDirty}
              onClick={() => setPanel(panel === "share" ? "" : "share")}
            >
              Share ▾
            </button>
            <button
              disabled={busy || formDirty || !design.title.trim()}
              className="bb-primary"
              onClick={async () => {
                setBusy(true);
                await save(design, true);
                setBusy(false);
              }}
            >
              Publish
              <span className="hidden sm:inline">
                {live ? " Changes" : " Page"}
              </span>
            </button>
          </>
        )}
      </div>
      {panel === "share" && (
        <div className="absolute right-4 top-16 z-50 max-h-[75vh] w-80 overflow-auto rounded-xl bg-white p-4 shadow-xl">
          {live ? share : "Publish your page to share it. Preview is private."}
        </div>
      )}
      <div className="relative flex min-h-0 flex-1">
        {!preview && !left && (
          <aside
            style={{ width: adding ? 390 : structureWidth }}
            className="bb-side"
          >
            {adding ? (
              <div className="bb-library">
                <button
                  onClick={() =>
                    choice == null ? setAdding(false) : pick(undefined)
                  }
                >
                  ← Back
                </button>
                <h2>{choice == null ? "Add content" : "Choose layout"}</h2>
                {choice != null ? (
                  <>
                    <button
                      className="bb-primary"
                      onClick={() =>
                        insert(choice, undefined, choices(choice)[0])
                      }
                    >
                      Quick add · {choices(choice)[0]}
                    </button>
                    {gallery(choice, choices(choice)[0], (layout) =>
                      insert(choice, undefined, layout),
                    )}
                  </>
                ) : (
                  <>
                    {field("Search blocks", search, setSearch)}
                    {["Commerce", "Page elements"].map((group, g) => (
                      <div key={group}>
                        <h3>{group}</h3>
                        <div className="visual-options">
                          {kinds.map((name, i) =>
                            i !== 8 &&
                            (i < 4 ? 0 : 1) === g &&
                            name.toLowerCase().includes(search.toLowerCase()) &&
                            ([
                              flags.products,
                              flags.redirects,
                              flags.digital,
                              flags.products,
                            ][i] ??
                              true) ? (
                              <button
                                key={name}
                                onClick={() => (i < 4 ? pick(i) : insert(i))}
                              >
                                <span className="material-symbols-outlined">
                                  {
                                    [
                                      "shopping_bag",
                                      "open_in_new",
                                      "download",
                                      "category",
                                      "title",
                                      "image",
                                      "videocam",
                                      "public",
                                      "chat",
                                      "remove",
                                    ][i]
                                  }
                                </span>
                                {name}
                                <small>
                                  {
                                    [
                                      "Affiliate and store links",
                                      "Sites and profiles",
                                      "Sell downloads",
                                      "Group products",
                                    ][i]
                                  }
                                </small>
                              </button>
                            ) : null,
                          )}
                        </div>
                      </div>
                    ))}
                  </>
                )}
              </div>
            ) : (
              <>
                <h2>Page structure</h2>
                <button
                  className="bb-primary w-full"
                  onClick={() => openLibrary()}
                >
                  + Add Content
                </button>
                {nav("Header", "title")}
                {design.blocks.map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center"
                    draggable
                    onDragStart={() => (drag.current = b.id)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      const src = design.blocks.find(
                        (x) => x.id === drag.current,
                      );
                      if (src) move(src, design.blocks.indexOf(b));
                    }}
                  >
                    <span className="material-symbols-outlined cursor-grab">
                      drag_indicator
                    </span>
                    {nav(
                      b.id,
                      [
                        "inventory_2",
                        "link",
                        "download",
                        "collections",
                        "notes",
                        "image",
                        "movie",
                        "public",
                        "chat",
                        "horizontal_rule",
                      ][b.kind],
                      b.title || kinds[b.kind],
                    )}
                    {icon(
                      b.hidden ? "visibility_off" : "visibility",
                      "Toggle visibility",
                      () => patch(b, { hidden: !b.hidden }),
                    )}
                  </div>
                ))}
                {nav("Footer", "copyright")}
                <h2>Customization</h2>
                {nav("Theme", "palette", "Appearance & Theme")}
                {nav("Page Settings", "settings")}
                {nav("SEO & Sharing", "share")}
                {nav("QR Code Settings", "qr_code")}
              </>
            )}
          </aside>
        )}
        {!preview && !left && !adding && handle(false)}
        <div ref={canvas} className="min-w-0 flex-1 overflow-auto p-4">
          <div
            style={{
              width: size,
              zoom: Math.min(1, Math.max(0.2, available / size)),
            }}
            className="mx-auto h-full overflow-auto rounded-xl bg-white shadow-lg"
          >
            {preview ? (
              <PreviewViewport>
                {previewHeader}
                <BuilderView d={design} groups={groups} socialLinks={socialLinks}>
                  {previewSections}
                </BuilderView>
                <AffiliateDisclosure
                  products={products.filter((row) =>
                    design.blocks.some(
                      (b) => !b.hidden && b.refs.includes("0-" + row.id),
                    ),
                  )}
                />
                {design.branding && previewFooter}
              </PreviewViewport>
            ) : (
              <BuilderView
                d={design}
                groups={groups}
                socialLinks={socialLinks}
                wrap={(id, node) => (
                  <div
                    key={id}
                    className={
                      "relative cursor-pointer rounded-lg hover:outline hover:outline-orange-300 " +
                      (selection === id ? "outline-2 outline-orange-500" : "")
                    }
                    onClick={() => focus(id)}
                  >
                    {id !== "Footer" && (
                      <button
                        className="bb-between"
                        aria-label="Insert content after"
                        onClick={(e) => {
                          e.stopPropagation();
                          openLibrary(
                            design.blocks.findIndex((x) => x.id === id) + 1,
                          );
                        }}
                      >
                        +
                      </button>
                    )}
                    {selection === id && block && (
                      <div
                        className="sticky top-0 z-10 w-fit shadow"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {actions(block)}
                      </div>
                    )}
                    <div inert className="pointer-events-none min-h-9">
                      {node}
                    </div>
                    {design.blocks.find(
                      (b) => b.id === id && b.kind < 4 && !b.refs.length,
                    ) && (
                      <div className="border border-dashed p-4 text-center">
                        <button
                          className="bb-primary"
                          onClick={(e) => {
                            e.stopPropagation();
                            focus(id);
                            const k = design.blocks.find(
                              (x) => x.id === id,
                            )?.kind;
                            setPanel(k === 0 || k === 3 ? "choose" : "form");
                          }}
                        >
                          + Add{" "}
                          {kinds[design.blocks.find((x) => x.id === id)!.kind]}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              >
                {previewSections}
              </BuilderView>
            )}
            {!preview && !design.blocks.length && (
              <div className="mt-6 text-center">
                <button className="bb-primary" onClick={() => openLibrary()}>
                  ＋ Add Content
                </button>
              </div>
            )}
          </div>
        </div>
        {!preview && !right && handle(true)}
        {!preview && !right && (
          <aside
            style={{ width: settingsWidth ?? undefined }}
            className="bb-side bb-right"
            data-theme-panel={selection === "Theme"}
            key={selection}
          >
            <div className="flex items-center justify-between">
              <h2>{block ? kinds[block.kind] : selection}</h2>
              {icon("close", "Close settings", () => collapseRight(true))}
            </div>
            {block && controls(block)}
            {["Header", "Page Settings"].includes(selection) && (
              <>
                {field(
                  "Page name",
                  design.title,
                  (title) => change({ title }),
                  50,
                )}
                {field(
                  "Description",
                  design.description,
                  (description) => change({ description }),
                  150,
                  true,
                )}
                <p>{publicUrl}</p>
                <a href={settings}>Page and QR settings ↗</a>
              </>
            )}
            {selection === "QR Code Settings" && (
              <a href={settings + "&qr=1"}>Customize QR Code ↗</a>
            )}
            {selection === "SEO & Sharing" && (
              <>
                {field(
                  "Search and social title",
                  design.seo,
                  (seo) => change({ seo }),
                  80,
                )}
                {field(
                  "Meta description",
                  design.summary,
                  (summary) => change({ summary }),
                  200,
                  true,
                )}
              </>
            )}
            {selection === "Theme" && (
              <>
                <h2>Choose a theme</h2>
                <div className="visual-options theme-gallery">
                  {Object.entries(presets).map(
                    ([theme, [background, ink, accent, font]], i) => {
                      const radius = [12, 16, 8, 10, 48, 20][i],
                        card = [
                          "Plain",
                          "Shadow",
                          "Outline",
                          "Plain",
                          "Outline",
                          "Shadow",
                        ][i];
                      return (
                        <button
                          key={theme}
                          aria-pressed={design.theme === theme}
                          onClick={() =>
                            change({
                              theme,
                              background,
                              ink,
                              accent,
                              font,
                              radius,
                              card,
                              gap: 18,
                              width: 920,
                            })
                          }
                        >
                          <span
                            style={
                              {
                                background,
                                color: ink,
                                fontFamily: font,
                                "--sample-accent": accent,
                              } as React.CSSProperties
                            }
                            className="sample"
                            data-theme-index={i}
                          >
                            <i style={{ background: accent }} />
                            {design.title.slice(0, 15) || "Your page"}
                            <span
                              style={{
                                background: accent,
                                borderRadius: radius,
                              }}
                            >
                              Explore
                            </span>
                            <b
                              style={{
                                borderRadius: Math.min(radius, 14),
                                boxShadow:
                                  card === "Shadow"
                                    ? "0 3px 6px #0002"
                                    : "none",
                                border: card === "Outline" ? "1px solid" : "",
                              }}
                            />
                          </span>
                          {theme}
                        </button>
                      );
                    },
                  )}
                </div>
                {color("Background", design.background, (background) =>
                  change({ background }),
                )}
                {color("Text", design.ink, (ink) => change({ ink }))}
                {color("Accent", design.accent, (accent) => change({ accent }))}
                {options(
                  "Font",
                  design.font,
                  ["system-ui", "Arial", "Georgia", "Verdana", "monospace"],
                  (font) => change({ font }),
                )}
                {options(
                  "Cards",
                  design.card,
                  ["Plain", "Outline", "Shadow"],
                  (card) => change({ card }),
                )}
                {(
                  [
                    [
                      "Corners",
                      "radius",
                      ["Sharp", "Rounded", "Pill"],
                      [0, 12, 48],
                    ],
                    [
                      "Spacing",
                      "gap",
                      ["Compact", "Comfortable", "Spacious"],
                      [10, 18, 32],
                    ],
                    [
                      "Page width",
                      "width",
                      ["Narrow", "Standard", "Wide"],
                      [520, 920, 1280],
                    ],
                  ] as const
                ).map(([label, key, names, values]) => (
                  <div key={key}>
                    {options(
                      label,
                      names[values.findIndex((x) => x === design[key])] || "",
                      [...names],
                      (v) =>
                        change({
                          [key]: values[names.findIndex((x) => x === v)],
                        }),
                    )}
                  </div>
                ))}
              </>
            )}
            {selection === "Footer" && (
              <label>
                <input
                  type="checkbox"
                  checked={design.branding}
                  onChange={(e) => change({ branding: e.target.checked })}
                />{" "}
                Show branding
              </label>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
