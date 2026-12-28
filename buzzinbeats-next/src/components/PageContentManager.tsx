"use client";
import { useEffectEvent, useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import AffiliateDisclosure from "./AffiliateDisclosure";
import PreviewViewport from "./PreviewViewport";
import LinkPaste from "./LinkPaste";
import {suggestDesign} from "@/lib/data/studio";
import StoreListings from "./StoreListings";
import type {Listing} from "@/lib/data/catalogue";
import BuilderView from "./BuilderView";
import {
  choices,
  kinds,
  presets,
  type Design,
  type Block,
} from "@/lib/builder";
import "./builder.css";
import QuickEditorShell, { QuickDialog, QuickIcon, type QuickSection } from "./QuickEditorShell";
import QuickSharing from "./QuickSharing";
import PagePublicationButton from "./PagePublicationButton";
import { publicStorageUrl } from "@/lib/storage";
import { LAYOUTS, landingPreset } from "@/lib/landing-layouts";
import { showcaseLayouts, showcaseLinkLayouts } from "@/lib/builder";
import type { Flags } from "@/lib/features";

import AsinImportForm from "@/components/AsinImportForm";
import ProductForm from "@/components/ProductForm";
import RedirectLinkForm from "@/components/RedirectLinkForm";
import DigitalProductForm from "@/components/DigitalProductForm";
import { BrandControls } from "./BrandControls";
import { actions as brandActions, type Brand } from "@/lib/brand";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRow = any;

export default function PageContentManager({
  inventory = [],
  studioReady=false,
  startStudio=false,
  workspace,
  library,
  share,
  qrColor,
  hasQrLogo,
  initialPreview = false,
  previewHeader,
  previewSections,
  previewServices,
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
  brand,
  profileAllowed,
  savedProfile,
  modern,
}: {
  inventory?: Listing[];
  studioReady?:boolean;
  startStudio?:boolean;
  workspace?: "links" | "store" | null;
  library: AnyRow[];
  share: React.ReactNode;
  qrColor?: string | null;
  hasQrLogo?: boolean;
  initialPreview?: boolean;
  previewHeader: React.ReactNode;
  previewSections: React.ReactNode;
  previewServices?: React.ReactNode;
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
  brand: Brand;
  profileAllowed: boolean;
  savedProfile: Pick<Brand, "logo" | "cover" | "name" | "category" | "tagline" | "bio">;
  modern: boolean;
}) {
  const [studio,setStudio]=useState(studioReady && startStudio);
  const [prompt,setPrompt]=useState("");
  const [waiting,setWaiting]=useState(false);
  const [studioMessage,setStudioMessage]=useState("");
  const redesigned = workspace === "links";
  const [quickSection, setQuickSection] = useState<QuickSection>("content");
  const [mobileSheet, setMobileSheet] = useState(false);
  const [quickAdd, setQuickAdd] = useState(false);
  const [quickForm, setQuickForm] = useState<{ kind: number; row: AnyRow } | null>(null);
  const quickWrite = useRef(false);
  const dismissed = useRef(new Set<string>());
  const [quick, setQuick] = useState(redesigned || (!!workspace && initialLayout.blocks.every(b => b.kind < 3)));
  const groups = [products, redirectLinks, digitalProducts];
  const router = useRouter();
  useEffect(() => {
    // Branding can be edited in a separate tab.
    const refreshBrand = () => router.refresh();
    window.addEventListener("focus", refreshBrand);
    return () => window.removeEventListener("focus", refreshBrand);
  }, [router]);
  const [design, setDesign] = useState(initialLayout);
  const activeDesign=useRef(design);
  useEffect(()=>{activeDesign.current=design},[design]);
  const selectedItems=(design.catalogue??[]).flatMap(id=>inventory.filter(item=>item.id===id));
  const [past, setPast] = useState<Design[]>([]),
    [future, setFuture] = useState<Design[]>([]);
  const [size, resize] = useState(390),
    [preview, setPreview] = useState(initialPreview),
    [search, setSearch] = useState("");
  const [selection, select] = useState("Header"),
    [left, collapseLeft] = useState(false),
    [right, collapseRight] = useState(quick);
  useEffect(() => {
    const small = matchMedia("(max-width: 960px)");
    function closePanels() {
      if (!matchMedia("(max-width: 960px)").matches) setMobileSheet(false);
      if (small.matches) {
        collapseLeft(!quick);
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
  }, [quick]);
  const [structureWidth, setStructureWidth] = useState(254);
  const [settingsWidth, setSettingsWidth] = useState<number | null>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const quickCanvas = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState(1280);
  useEffect(() => {
    const container = redesigned && quick ? quickCanvas.current : canvas.current;
    if (!container) return;
    const observer = new ResizeObserver(([entry]) =>
      setAvailable(entry.contentRect.width),
    );
    observer.observe(container);
    return () => observer.disconnect();
  }, [redesigned, quick]);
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
    const input = dismissed.current.size ? { ...doc, known: [...new Set([...(doc.known ?? []), ...dismissed.current])] } : doc;
    const task = queue.current.then(() => saveLayout(input, publish));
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
      dirty && design.title.trim() && !pendingWrites && status !== "Failed · Retry"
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
  function focus(id: string, confirmed = false) {
    if (!confirmed && !leaveForm()) return false;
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
    return true;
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
          if ((redesigned && quick) || !target) return { ...prev, blocks: [...prev.blocks, ...fresh] };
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
        if (!(redesigned && quick)) focusImported(
          block && (block.kind === 3 ? 0 : block.kind) === fresh[0].kind
            ? block.id
            : fresh[0].id,
        );
      });
    }
  }, [initialLayout, selection, block, redesigned, quick]);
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
  function brandingPanel(kind?: number) {
    async function manage() {
      if (formDirty) {
        window.alert("Save your listing edits before opening branding.");
        return;
      }
      if (await save(design)) {
        router.push(
          "/profile/branding?back=" + encodeURIComponent(location.pathname),
        );
      }
    }
    return (
      <BrandControls profileAllowed={profileAllowed} brand={brand} design={design} kind={kind}
        update={change} manage={manage} />
    );
  }
  function insert(kind: number, source?: Block, layout?: string) {
    if (!leaveForm()) return;
    const brandingBlock = kind === 7 || kind >= 10;
    if (brandingBlock) {
      const existing = design.blocks.find((x) => x.kind === kind);
      if (existing) {
        focus(existing.id);
        return;
      }
    }
    const b = { kind, refs: [], layout, ...source, id: crypto.randomUUID() };
    const blocks = design.blocks.slice();
    blocks.splice(
      source ? blocks.indexOf(source) + 1 : (position ?? blocks.length),
      0,
      b,
    );
    change(brandingBlock ? { blocks, brand: design.brand ?? {} } : { blocks });
    focus(b.id, true);
    if (quick) setTab("Content");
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
        {!quick && <div className="flex gap-2 bb-tabs">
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
        </div>}
        {tab === "Content" && (
          <>
            {!quick && field("Section title", b.title, (title) => update({ title }))}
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
                      <div key={key} className="bb-content-row">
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
                          ...(flags.amazon ? [["download", "Import by ASIN", "Preview an Amazon India product before adding it.", "amazon"]] : []),
                          [
                            "add_box",
                            flags.amazon ? "Paste Affiliate Link" : "Add manually",
                            "Enter product details and links manually. No API connection required.",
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
                                    action_text: row.action_text,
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
                {panel === "amazon" && flags.amazon && <AsinImportForm pageId={pageId} freezeLegacy={freezeLegacy} done={done} />}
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
            {(b.kind === 7 || b.kind >= 10) && brandingPanel(b.kind)}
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

  if (redesigned && quick) {
    const listings = design.blocks.flatMap(b => b.kind > 1 ? [] : b.refs.flatMap(ref => {
      const row = groups[b.kind]?.find(item => ref === b.kind + "-" + item.id);
      return row ? [{ b, ref, row }] : [];
    }));
    const openSection = (section: QuickSection) => {
      if (quickWrite.current || !leaveForm()) return;
      setQuickForm(null);
      markForm(false);
      setQuickSection(section);
      setMobileSheet(matchMedia("(max-width: 960px)").matches);
    };
    const closeForm = () => {
      if (quickWrite.current || !leaveForm()) return;
      markForm(false);
      setQuickForm(null);
    };
    const submitQuick = (action: typeof createProduct) => async (fd: FormData) => {
      if (quickWrite.current) return;
      quickWrite.current = true;
      setBusy(true);
      try {
        if (dirty && !await save(design)) throw Error("Save your draft before editing content.");
        await action(fd);
        markForm(false);
        setQuickForm(null);
        router.refresh();
      } finally {
        quickWrite.current = false;
        setBusy(false);
      }
    };
    const editListing = (kind: number, row: AnyRow) => {
      if (quickWrite.current || !leaveForm()) return;
      setQuickSection("content");
      markForm(false);
      const entry = row?.id && listings.find(item => item.b.kind === kind && item.row.id === row.id);
      if (entry) select(entry.b.id + ":" + entry.ref);
      setQuickForm({ kind, row });
    };
    const isVisible = (b: Block, ref: string) => !b.hidden && !b.hiddenRefs?.includes(ref);
    const history = (redo: boolean) => {
      if (redo) {
        setPast([...past, design]);
        setDesign(future[0]);
        setFuture(future.slice(1));
      } else {
        setFuture([design, ...future]);
        setDesign(past.at(-1)!);
        setPast(past.slice(0, -1));
      }
      setStatus("Unsaved");
    };
    const exit = async () => {
      if (leaveForm() && (!dirty || await save(design))) router.push("/dashboard");
    };
    const advanced = <button type="button" className="qe-button" onClick={() => {
      if (!leaveForm()) return;
      setQuick(false);
      setMobileSheet(false);
      collapseLeft(innerWidth < 900);
      collapseRight(innerWidth < 900);
      select("Header");
    }}><QuickIcon name="tune" /> Advanced Editor</button>;
    function reorder(source: typeof listings[number], target: typeof listings[number]) {
      if (source.b === target.b) {
        const refs = source.b.refs.filter(ref => ref !== source.ref);
        refs.splice(source.b.refs.indexOf(target.ref), 0, source.ref);
        patch(source.b, { refs });
      } else if (source.b.refs.length === 1) {
        move(source.b, design.blocks.indexOf(target.b));
      } else {
        const sourceIndex = design.blocks.indexOf(source.b);
        const targetIndex = design.blocks.indexOf(target.b);
        const blocks = design.blocks.slice();
        blocks[sourceIndex] = {
          ...source.b,
          refs: source.b.refs.filter(ref => ref !== source.ref),
          hiddenRefs: source.b.hiddenRefs?.filter(ref => ref !== source.ref),
        };
        blocks.splice(targetIndex + (targetIndex > sourceIndex ? 1 : 0), 0, {
          ...source.b,
          id: crypto.randomUUID(),
          title: undefined,
          refs: [source.ref],
          hidden: !isVisible(source.b, source.ref),
          hiddenRefs: undefined,
        });
        change({ blocks });
      }
    }
    const panels: Record<QuickSection, React.ReactNode> = {
      layout: !flags.layouts ? <p>Landing page layouts are unavailable on your current plan.</p> : <div className="qe-layouts !grid-cols-1">
        {LAYOUTS.map(layout => (
          <button type="button" key={layout.key} aria-pressed={design.landingLayout === layout.key}
            onClick={() => {
              change(landingPreset(layout, design.brand));
              setMobileSheet(false);
            }}>
            <span className="flex items-center gap-2 font-bold">
              <QuickIcon name={layout.icon} />{layout.label}
              {design.landingLayout === layout.key && <QuickIcon name="check" />}
            </span>
            <span className="mt-1 block text-xs text-slate-600">{layout.profile} profile · {layout.description}</span>
          </button>
        ))}
      </div>,
      profile: <div className="qe-fields">
        {field("Page heading", design.title, title => change({ title }), 50)}
        {field("Page description", design.description, description => change({ description }), 150, true)}
        {Object.values(savedProfile).some(Boolean) && (
          <section className="grid gap-2 rounded-lg border border-slate-200 p-3">
            <h3 className="font-bold">Saved profile</h3>
            {savedProfile.cover && <img src={savedProfile.cover} alt="Saved cover" className="aspect-[3/1] w-full rounded object-cover" />}
            {savedProfile.logo && <img src={savedProfile.logo} alt="Saved logo" className="size-14 rounded-full object-cover" />}
            {savedProfile.name && <strong>{savedProfile.name}</strong>}
            {savedProfile.category && <p>{savedProfile.category}</p>}
            {savedProfile.tagline && <p>{savedProfile.tagline}</p>}
            {savedProfile.bio && <p className="whitespace-pre-wrap">{savedProfile.bio}</p>}
            {!profileAllowed && <p>Your plan limits public profile display. Your saved details are still available here.</p>}
          </section>
        )}
        <label><input type="checkbox" checked={design.branding} onChange={event => change({ branding: event.target.checked })} /> Show branding</label>
        {design.branding && brandingPanel()}
        <Link className="qe-button border border-slate-200" href="/profile/branding" target="_blank" rel="noopener">Edit saved branding ↗</Link>
      </div>,
      content: <div className="qe-fields">
        <button className="qe-primary" disabled={!flags.products && !flags.redirects} onClick={() => setQuickAdd(true)}><QuickIcon name="add" /> Add Content</button>
        {!flags.products && !flags.redirects && <p>Content creation is unavailable on your current plan.</p>}
        {["Affiliate Products", "External Links"].map((name, kind) => {
          const entries = listings.filter(item => item.b.kind === kind);
          return <section key={name} className="grid gap-2">
            <h3 className="font-bold">{name} ({entries.length})</h3>
            {!entries.length && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">{kind ? "No external links have been added." : "No affiliate products have been added."}</p>}
            {entries.map((item, index) => {
              const { b, ref, row } = item;
              const image = publicStorageUrl(row.image_path);
              return <div key={b.id + ":" + ref} className="qe-listing"
                onDragOver={event => event.preventDefault()}
                onDrop={event => {
                  event.preventDefault();
                  const source = listings.find(entry => entry.b.id + ":" + entry.ref === drag.current);
                  if (source && source !== item) reorder(source, item);
                  drag.current = "";
                }}>
                <span draggable onDragStart={event => {
                  drag.current = b.id + ":" + ref;
                  event.dataTransfer.setData("text/plain", drag.current);
                  event.dataTransfer.effectAllowed = "move";
                }} className="cursor-grab text-slate-500" title="Drag to reorder"><QuickIcon name="drag_indicator" /></span>
                <span className="qe-thumb">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {image ? <img src={image} alt="" /> : <QuickIcon name={kind ? "link" : "shopping_bag"} />}
                </span>
                <span className="min-w-0 flex-1 truncate font-medium" title={row.title}>{row.title}</span>
                <button className="qe-icon" aria-label={"Show " + row.title} aria-pressed={isVisible(b, ref)}
                  onClick={() => {
                    const hiddenRefs = b.hidden ? b.refs : (b.hiddenRefs ?? []);
                    patch(b, { hidden: false, hiddenRefs: hiddenRefs.includes(ref) ? hiddenRefs.filter(key => key !== ref) : [...hiddenRefs, ref] });
                  }}><QuickIcon name={isVisible(b, ref) ? "visibility" : "visibility_off"} /></button>
                <button className="qe-icon" aria-label={"Edit " + row.title} onClick={() => editListing(kind, row)}><QuickIcon name="edit" /></button>
                <details onClick={event => {
                  if (event.target instanceof Element && event.target.closest("button")) event.currentTarget.open = false;
                }}>
                  <summary className="qe-icon" aria-label={"More options for " + row.title}><QuickIcon name="more_vert" /></summary>
                  <div className="qe-menu">
                    <button className="qe-button" disabled={!index} onClick={() => reorder(item, entries[index - 1])}>Move up</button>
                    <button className="qe-button" disabled={index === entries.length - 1} onClick={() => reorder(item, entries[index + 1])}>Move down</button>
                    <button className="qe-button" onClick={() => editListing(kind, { ...row, id: 0, sourceId: row.id })}>Duplicate</button>
                    <button className="qe-button text-red-700" onClick={() => {
                      if (!window.confirm("Remove this item from the draft? The published page updates when you publish again.")) return;
                      dismissed.current.add(ref);
                      if (b.refs.length > 1) patch(b, { refs: b.refs.filter(key => key !== ref), hiddenRefs: b.hiddenRefs?.filter(key => key !== ref) });
                      else change({ blocks: design.blocks.filter(block => block !== b) });
                    }}>Remove from page</button>
                  </div>
                </details>
              </div>;
            })}
          </section>;
        })}
        {flags.redirects && <details><summary>Paste multiple links</summary><LinkPaste add={createRedirectLink} prepare={async () => !dirty || await save(design)} /></details>}
        {studioReady && <details open={studio}>
          <summary onClick={() => setStudio(!studio)}>AI Studio</summary>
          <label>Design instructions<textarea maxLength={1600} value={prompt} onChange={event => setPrompt(event.target.value)} /></label>
          <button className="qe-button" disabled={waiting || !prompt.trim()} onClick={async () => {
            setWaiting(true);
            try {
              const suggestion = await suggestDesign(pageId, prompt, design);
              if (activeDesign.current !== design) throw Error("Your draft changed. Request a new design.");
              change(suggestion);
              setStudioMessage("Draft updated.");
            } catch (error) { setStudioMessage(error instanceof Error ? error.message : "Studio is unavailable."); }
            finally { setWaiting(false); }
          }}>{waiting ? "Designing…" : "Apply to draft · 1 credit"}</button>
          <p role="status">{studioMessage}</p>
        </details>}
      </div>,
      design: <div className="qe-fields">
        <h3 className="font-bold">Templates</h3>
        <div className="qe-layouts">{Object.entries(presets).map(([name, [background, ink, accent, font]]) => (
          <button key={name} aria-pressed={design.theme === name} onClick={() => change({ theme: name, background, ink, accent, font })}>
            <span className="qe-sample" style={{ background, color: ink }} aria-hidden="true"><strong>Aa</strong><b style={{ background: accent }} /></span>{name}
          </button>
        ))}</div>
        <h3 className="font-bold">Product layout</h3>
        <div className="qe-layouts">{showcaseLayouts.map(layout => <button key={layout} aria-pressed={design.showcaseLayout === layout}
          onClick={() => change({ landingLayout: undefined, showcaseLayout: layout })}>
          <span className="qe-sample" data-layout={layout} aria-hidden="true"><i />{layout === "Two-Column Grid" && <i />}<b /><b /></span>
          {layout}
        </button>)}</div>
        <label>External link layout<select value={design.showcaseLinks ?? ""} onChange={event => change({ showcaseLinks: (event.target.value || undefined) as Design["showcaseLinks"] })}>
          <option value="">Original layout</option>{showcaseLinkLayouts.map(layout => <option key={layout}>{layout}</option>)}
        </select></label>
        {color("Primary colour", design.accent, accent => change({ accent }))}
        {color("Background colour", design.background, background => change({ background }))}
        <details className="space-y-3">
          <summary className="cursor-pointer font-bold">Advanced Styling</summary>
          <label>Font<select value={design.font} onChange={event => change({ font: event.target.value })}>
            {[...new Set([design.font, "system-ui", "Arial", "Georgia", "Verdana"])].map(font => <option key={font}>{font}</option>)}
          </select></label>
          {range("Font size", design.fontSize ?? 16, 20, fontSize => change({ fontSize }), 14)}
          {range("Card corner radius", design.radius, 32, radius => change({ radius }), 0)}
          {range("Button corner radius", design.buttonRadius ?? design.radius, 32, buttonRadius => change({ buttonRadius }), 0)}
          {range("Card spacing", design.gap, 48, gap => change({ gap }), 0)}
          {range("Page width", design.width, 1280, width => change({ width }), 360)}
          <label>Card shadow<select value={design.card} onChange={event => change({ card: event.target.value })}>
            {[...new Set([design.card, "Plain", "Shadow"])].map(card => <option key={card}>{card}</option>)}
          </select></label>
          <label>Image aspect ratio<select value={design.imageRatio ?? ""} onChange={event => change({ imageRatio: event.target.value || undefined })}>
            <option value="">Automatic</option><option value="1/1">Square</option><option value="16/9">Wide</option><option value="4/5">Portrait</option>
          </select></label>
        </details>
        <button className="qe-button border border-slate-200" onClick={() => {
          const [background, ink, accent, font] = presets.Minimal;
          change({ theme: undefined, background, ink, accent, font, width: 920, radius: 12, gap: 18, card: "Plain",
            landingLayout: undefined, showcaseLayout: "Compact Horizontal", showcaseLinks: "Classic Buttons", fontSize: undefined, buttonRadius: undefined, imageRatio: undefined });
        }}>Reset to Default</button>
      </div>,
      settings: <div className="qe-fields">
        {field("Page title", design.title, title => change({ title }), 50)}
        {field("SEO title", design.seo, seo => change({ seo }), 70)}
        {field("SEO description", design.summary, summary => change({ summary }), 160, true)}
        <label>Permanent URL<input readOnly value={publicUrl} /></label>
        <p>{live ? publicAccess ? "Published" : "Published · Access paused" : "Draft"}</p>
        {live && <PagePublicationButton pageId={pageId} isPublished={live} onChange={() => setLive(false)} />}
        <button className="qe-button border border-slate-200" onClick={() => { setMobileSheet(false); setPreview(true); }}>Preview Page</button>
        {advanced}
      </div>,
      share: <QuickSharing pageId={pageId} url={publicUrl} published={live} color={qrColor} hasLogo={hasQrLogo} canCustomize={flags.create} />,
    };
    const frameZoom = size > 390 && !mobileSheet && available > 500 ? Math.min(1, available / size) : 1;
    const canvas = <div ref={quickCanvas} className="qe-frame" style={{ maxWidth: size }}>
      <div className="h-full" style={frameZoom < 1 ? { width: size, height: (100 / frameZoom) + "%", zoom: frameZoom } : undefined}>
      <PreviewViewport>
        {design.branding && !design.brand && previewHeader}
        <BuilderView shareUrl={live ? publicUrl : null} d={design} groups={groups} brand={design.branding && (modern || design.brand) ? brand : undefined}
          socialLinks={brand.social} wrapRow={preview ? undefined : (b, ref, node) => {
            const item = listings.find(entry => entry.b.id === b.id && entry.ref === ref);
            if (!item) return node;
            const id = b.id + ":" + ref;
            const activate = () => { select(id); editListing(b.kind, item.row); };
            return <div key={id} role="button" tabIndex={0} className={"qe-preview-hit " + (selection === id ? "qe-preview-selection" : "")}
              aria-label={"Edit " + item.row.title} onClick={activate} onKeyDown={event => {
                if (["Enter", " "].includes(event.key)) { event.preventDefault(); activate(); }
              }}><div inert>{node}</div></div>;
          }} wrap={preview ? undefined : (id, node) => {
            const profile = ["Header", "Profile"].includes(id);
            if (profile) return <div key={id} className={"qe-preview-hit " + (selection === id ? "qe-preview-selection" : "")}
              role="button" tabIndex={0} aria-label="Edit page profile"
              onClick={() => { select(id); openSection("profile"); }}
              onKeyDown={event => {
                if (["Enter", " "].includes(event.key)) {
                  event.preventDefault();
                  select(id);
                  openSection("profile");
                }
              }}><div inert>{node}</div></div>;
            return <div key={id} className={listings.some(entry => entry.b.id === id && entry.b.kind === 0) ? "showcase-product-slot" : undefined}>{node}</div>;
          }}>
          {design.branding && (design.brand && !modern ? previewServices : previewSections)}
        </BuilderView>
        <AffiliateDisclosure products={products.filter(row => design.blocks.some(b => isVisible(b, "0-" + row.id) && b.refs.includes("0-" + row.id)))} />
        {design.branding && previewFooter}
      </PreviewViewport>
      </div>
    </div>;
    const formTitle = quickForm
      ? (quickForm.row?.id ? "Edit " : quickForm.row?.sourceId ? "Duplicate " : "Add ") + (quickForm.kind ? "External Link" : "Affiliate Product")
      : undefined;
    const editorForm = quickForm && (
        <div className="qe-fields" onInputCapture={() => markForm(true)}>
          {quickForm.kind === 0 && !quickForm.row && library.length > 0 && <details>
            <summary>Use a saved product</summary>
            <div className="grid gap-1 pt-2">{library.map(row => <button key={row.id} type="button"
              className="qe-button justify-start border border-slate-200" onClick={() => {
                editListing(0, { ...row, id: 0, sourceId: row.id });
              }}>{row.title}</button>)}</div>
          </details>}
          {quickForm.kind === 0 ? <ProductForm pageId={pageId} countries={countries} userStores={userStores}
            key={quickForm.row?.sourceId ?? quickForm.row?.id ?? "new"} defaultShowPrice={defaultShowPrice} editing={quickForm.row} onCancelEdit={closeForm}
            createAction={submitQuick(createProduct)} updateAction={submitQuick(updateProduct)} compact />
            : <RedirectLinkForm pageId={pageId} editing={quickForm.row} onCancelEdit={closeForm}
              createAction={submitQuick(createRedirectLink)} updateAction={submitQuick(updateRedirectLink)} compact />}
        </div>
    );
    return <>
      <QuickEditorShell section={quickSection} navigate={openSection} mobileOpen={mobileSheet}
        close={() => setMobileSheet(false)} preview={preview} canvas={canvas} panel={panels[quickSection]}
        advanced={advanced} count={listings.length} editorForm={editorForm} editorFormTitle={formTitle}
        closeEditorForm={closeForm} toolbar={<>
          {preview ? <button onClick={() => setPreview(false)}><QuickIcon name="arrow_back" /> Back to Editor</button> : <>
            <button onClick={exit} aria-label="Back to Dashboard"><QuickIcon name="arrow_back" /><span className="qe-desktop">Dashboard</span></button>
            <input aria-label="Page title" maxLength={50} value={design.title} onChange={event => change({ title: event.target.value })} />
            <span className="qe-draft qe-status">{live ? "Published" : "Draft"}</span>
            <span className="qe-status" role="status">{status === "Failed · Retry" ? "Unable to save" : dirty && !design.title.trim() ? "Title required" : pendingWrites || dirty ? "Saving…" : "All changes saved"}</span>
            {status === "Failed · Retry" && <button onClick={() => save(design)}>Retry</button>}
            <div className="qe-spacer" />
            <div className="qe-desktop flex">
              {icon("undo", "Undo", () => history(false), !past.length)}
              {icon("redo", "Redo", () => history(true), !future.length)}
            </div>
          </>}
          <div className="qe-desktop flex" aria-label="Preview size">
            <button aria-label="Mobile preview" aria-pressed={size === 390} onClick={() => resize(390)}><QuickIcon name="smartphone" /></button>
            <button aria-label="Desktop preview" aria-pressed={size !== 390} onClick={() => resize(1440)}><QuickIcon name="desktop_windows" /></button>
          </div>
          {!preview && <>
            <button className="qe-desktop" onClick={() => {
              if (quickWrite.current || !leaveForm()) return;
              setQuickForm(null);
              markForm(false);
              setPreview(true);
            }}>Preview</button>
            <button className="qe-desktop" onClick={() => openSection("share")}>Share</button>
            <button className="qe-primary whitespace-nowrap" disabled={busy || formDirty || !design.title.trim()} onClick={async () => {
              if (quickWrite.current) return;
              quickWrite.current = true;
              setBusy(true);
              try { await save(design, true); }
              finally { quickWrite.current = false; setBusy(false); }
            }}>Publish<span className="qe-desktop">{live ? " Changes" : " Page"}</span></button>
          </>}
        </>} />
      {quickAdd && <QuickDialog title="Add Content" close={() => setQuickAdd(false)}>
        <div className="qe-fields">
          {[[0, "shopping_bag", "Affiliate Product", "Showcase products from Amazon or another store."],
            [1, "link", "External Link", "Link to a website, video, service or social profile."]].map(([kind, glyph, title, hint]) =>
              (kind === 0 ? flags.products : flags.redirects) && <button key={kind} className="qe-option" onClick={() => {
                setQuickAdd(false);
                editListing(Number(kind), null);
              }}><QuickIcon name={String(glyph)} /><span><strong>{title}</strong><small className="block text-slate-600">{hint}</small></span></button>)}
        </div>
      </QuickDialog>}

    </>;
  }

  return (
    <div className="bb fixed inset-0 z-40 flex flex-col bg-[#f1f3f6] text-sm text-slate-800">
      <div className={preview ? "bb-bar" : "bb-bar bb-edit"}>
        {preview ? (
          <button onClick={() => setPreview(false)}>Close preview</button>
        ) : (
          <>
            <div className="bb-toolbar-left">
            <button
              onClick={async () => {
                if (leaveForm() && (!dirty || (await save(design))))
                  router.push("/dashboard/pages");
              }}
            >
              <span aria-hidden="true">←</span> Exit
              <span className="hidden sm:inline"> Editor</span>
            </button>
            {workspace && <button onClick={() => {
              if (!leaveForm()) return;
              markForm(false);
              setQuick(!quick);
              setTab("Content");
              setAdding(false);
              collapseLeft(false);
              collapseRight(!quick);
              select("Header");
            }}>{quick ? "Open Advanced Editor" : "Quick editor"}</button>}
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
            </div>
          </>
        )}
        <div className="bb-toolbar-center">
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
            <div className="bb-toolbar-right">
            {!publicAccess && <Link className="bb-access text-xs text-orange-800 underline" href="/profile/subscription">Subscription needed</Link>}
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
            </div>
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
            {quick ? (
              <>
                <h2>{workspace === "store" ? "Quick Store" : "Quick Showcase"}</h2>
                {workspace==="links" && flags.redirects && <LinkPaste add={createRedirectLink}
                  prepare={async ()=>leaveForm() && (!dirty || await save(design))}/>}
                {studioReady && <button onClick={()=>setStudio(!studio)}>{studio?"Close AI Studio":"Design with AI"}</button>}
                {studio && studioReady && <div className="space-y-2">
                  <label>Design instructions
                    <textarea maxLength={1600} className="w-full rounded-lg border p-2" value={prompt}
                      onChange={event=>setPrompt(event.target.value)} placeholder="Use a dark theme and put links first"/>
                  </label>
                  <button disabled={waiting || !prompt.trim()} className="bb-primary" onClick={async ()=>{
                    if(!leaveForm())return;
                    setWaiting(true);
                    setStudioMessage("");
                    try {
                      const patch=await suggestDesign(pageId,prompt,design);
                      if (activeDesign.current!==design) {
                        setStudioMessage("Your draft changed. Request a new design.");
                        return;
                      }
                      change(patch);
                      setStudioMessage("Draft updated. Review before publishing or use Undo.");
                      setPrompt("");
                    } catch (err) {setStudioMessage(err instanceof Error?err.message:"Studio is unavailable.");}
                    finally {setWaiting(false);}
                  }}>{waiting?"Designing…":"Apply to draft · 1 credit"}</button>
                  <p role="status">{studioMessage}</p>
                </div>}
                {workspace === "store" && <p>Order requests are unpaid. Choose existing products or add new ones, then publish your selection.</p>}
                {workspace === "store" && flags.digital && <>
                  <a href="/dashboard/inventory" target="_blank" rel="noopener">Add or edit a product ↗</a>
                  <button type="button" onClick={()=>router.refresh()}>Refresh products</button>
                  {inventory.map(item=><label key={item.id} className="block"><input type="checkbox" checked={design.catalogue?.includes(item.id)??false} onChange={event=>change({
                    catalogue:event.target.checked ? [...(design.catalogue??[]),item.id] : design.catalogue?.filter(id=>id!==item.id)
                  })}/> {item.title} · ₹{item.price_minor/100}</label>)}
                  {design.catalogue?.map((id,index)=><div key={id} className="flex gap-2">
                    <span className="min-w-0 flex-1 truncate">{inventory.find(item=>item.id===id)?.title??"Unavailable"}</span>
                    <button disabled={!index} onClick={()=>{
                      const ids=[...(design.catalogue??[])];
                      ids.splice(index,1);ids.splice(index-1,0,id);change({catalogue:ids});
                    }}>Move up</button>
                    <button onClick={()=>change({catalogue:design.catalogue?.filter(key=>key!==id)})}>Remove</button>
                  </div>)}
                </>}
                {field("Heading", design.title, title => change({title}), 50)}
                {field("Description", design.description, description => change({description}), 150, true)}
                <label><input type="checkbox" checked={design.branding} onChange={event => change({branding:event.target.checked})}/> Show my branding</label>
                {design.branding && <details className="rounded-lg border border-slate-200 p-3">
                  <summary className="cursor-pointer font-semibold">Choose profile items to show</summary>
                  <p className="mt-2 text-xs text-slate-500">Select social icons and contact buttons separately. The active page template controls their layout.</p>
                  <fieldset className="mt-3 grid gap-2">
                    <legend className="font-bold">Social icons</legend>
                    {brand.social.map((social) => {
                      const ids = design.brand?.ids ?? brand.social.map((item) => item.id);
                      return <label key={social.id} className="flex items-center gap-2">
                        <span>{social.label || social.platform}</span>
                        <input className="ml-auto" type="checkbox" checked={ids.includes(social.id)} onChange={(event) => change({brand:{...design.brand,ids:event.target.checked?[...ids,social.id]:ids.filter((id)=>id!==social.id)}})}/>
                      </label>;
                    })}
                    {!brand.social.length && <p className="text-xs text-slate-500">No social profiles are configured yet.</p>}
                  </fieldset>
                  <fieldset className="mt-4 grid gap-2">
                    <legend className="font-bold">Contact buttons</legend>
                    {brandActions(brand).map(([label]) => {
                      const name = String(label);
                      const ids = design.brand?.contactIds ?? brandActions(brand).map(([item]) => String(item));
                      return <label key={name} className="flex items-center gap-2">{name}
                        <input className="ml-auto" type="checkbox" checked={ids.includes(name)} onChange={(event) => change({brand:{...design.brand,contactIds:event.target.checked?[...ids,name]:ids.filter((id)=>id!==name)}})}/>
                      </label>;
                    })}
                    {!brandActions(brand).length && <p className="text-xs text-slate-500">No contact methods are configured yet.</p>}
                  </fieldset>
                </details>}
                <a href="/profile/branding" target="_blank" rel="noopener">Manage Branding ↗</a>
                {design.blocks.some(b => b.kind > 2) && <p>Custom sections are preserved. Open Advanced Editor to edit them.</p>}
                {["Affiliate Products","External Links","Digital Products"].map((label,kind) =>
                  [flags.products,flags.redirects,flags.digital][kind] &&
                  <div key={label}>
                    <h3>{label}</h3>
                    {design.blocks.filter(b => b.kind === kind).map(b =>
                      <button key={b.id} className="w-full text-left" onClick={() => focus(b.id)}>
                        {b.title || label} ({b.refs.length}) · Edit
                      </button>)}
                    <button className="bb-primary w-full" onClick={() => {
                      const existing = design.blocks.find(b => b.kind === kind);
                      if (existing) {
                        if (!focus(existing.id)) return;
                        setPanel(kind === 0 ? "choose" : "form");
                      } else insert(kind, undefined, choices(kind)[0]);
                    }}>+ {["Add affiliate product","Add external link","Add digital product"][kind]}</button>
                  </div>)}
                <a href={settings}>Page and QR settings ↗</a>
              </>
            ) : adding ? (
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
                                      "account_circle","panorama","article","contact_phone","storefront",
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
                {nav("Branding", "badge")}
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
        {!quick && !preview && !left && !adding && handle(false)}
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
                {(!workspace || design.branding) && !design.brand && previewHeader}
                <BuilderView shareUrl={live ? publicUrl : null} d={design} groups={groups} brand={(!workspace || design.branding) && (modern || design.brand) ? brand : undefined} socialLinks={brand.social}>
                  {(!workspace || design.branding) && (design.brand && !modern ? previewServices : previewSections)}
                </BuilderView>
                <AffiliateDisclosure
                  products={products.filter((row) =>
                    design.blocks.some(
                      (b) => !b.hidden && b.refs.includes("0-" + row.id),
                    ),
                  )}
                />
                <StoreListings items={selectedItems}/>
                {design.branding && previewFooter}
              </PreviewViewport>
            ) : (
              <BuilderView
                shareUrl={live ? publicUrl : null}
                d={design}
                groups={groups}
                brand={(!workspace || design.branding) && (modern || design.brand) ? brand : undefined} socialLinks={brand.social}
                wrap={(id, node) => (
                  <div
                    key={id}
                    className={
                      "relative cursor-pointer rounded-lg hover:outline hover:outline-orange-300 " +
                      (selection === id ? "outline-2 outline-orange-500" : "")
                    }
                    onClick={() => { if (!quick || design.blocks.some(item => item.id === id && item.kind < 3)) focus(id); }}
                  >
                    {!quick && id !== "Footer" && (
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
                    {!quick && selection === id && block && (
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
                {(!workspace || design.branding) && (design.brand && !modern ? previewServices : previewSections)}
              </BuilderView>
            )}
            {!preview && <StoreListings items={selectedItems}/>}
            {!quick && !preview && !design.blocks.length && (
              <div className="mt-6 text-center">
                <button className="bb-primary" onClick={() => openLibrary()}>
                  ＋ Add Content
                </button>
              </div>
            )}
          </div>
        </div>
        {!preview && !right && (!quick || !!block) && handle(true)}
        {!preview && !right && (!quick || !!block) && (
          <aside
            style={{ width: settingsWidth ?? undefined }}
            className="bb-side bb-right"
            data-theme-panel={selection === "Theme"}
            key={selection}
          >
            <div className="flex items-center justify-between">
              <h2>{block ? kinds[block.kind] : selection}</h2>
              {icon("close", "Close settings", () => { if (leaveForm()) { collapseRight(true); if (quick) collapseLeft(false); } })}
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
            {selection === "Branding" && brandingPanel()}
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
