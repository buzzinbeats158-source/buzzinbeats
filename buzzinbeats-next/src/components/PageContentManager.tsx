"use client";
import Image from "next/image";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Flags } from "@/lib/features";
import AsinImportForm from "@/components/AsinImportForm";
import ProductForm from "@/components/ProductForm";
import RedirectLinkForm from "@/components/RedirectLinkForm";
import DigitalProductForm from "@/components/DigitalProductForm";
import { arrange, placement, type Layout } from "@/lib/page-layout";
import ProductClassicGrid from "./ProductClassicGrid";
import RedirectLinkSection from "./RedirectLinkSection";
import DigitalProductSection from "./DigitalProductSection";
import { publicStorageUrl } from "@/lib/storage";
import { createPortal } from "react-dom";

import { useDraftObjectUrl, useLiveFormDraft } from "@/lib/use-live-form-draft";

const TABS = [
  { key: "product", label: "Products", icon: "inventory_2" },
  { key: "redirect_link", label: "External Links", icon: "open_in_new" },
  { key: "digital_product", label: "Digital Products", icon: "cloud_download" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRow = any;

const DESKTOP_QUERY = "(min-width: 1024px)";

function subscribeToDesktopQuery(onChange: () => void) {
  const mq = window.matchMedia(DESKTOP_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function getIsDesktopSnapshot() {
  return window.matchMedia(DESKTOP_QUERY).matches;
}

export default function PageContentManager({
  library,
  initialLayout,
  saveLayout,
  flags,
  pageId,
  pageTitle,
  pageDescription,
  hasAmazonStoreId,
  countries,
  userStores,
  defaultShowPrice,
  products,
  redirectLinks,
  digitalProducts,
  createProduct,
  updateProduct,
  deleteProduct,
  createRedirectLink,
  updateRedirectLink,
  deleteRedirectLink,
  createDigitalProduct,
  updateDigitalProduct,
  deleteDigitalProduct,
}: {
  library: AnyRow[];
  initialLayout: Layout | null;
  saveLayout: (layout: Layout) => Promise<void>;
  flags: Flags;
  pageId: number;
  pageTitle: string;
  pageDescription: string | null;
  hasAmazonStoreId: boolean;
  countries: AnyRow[];
  userStores: AnyRow[];
  defaultShowPrice: boolean;
  products: AnyRow[];
  redirectLinks: AnyRow[];
  digitalProducts: AnyRow[];
  createProduct: (formData: FormData) => Promise<void>;
  updateProduct: (formData: FormData) => Promise<void>;
  deleteProduct: (id: number) => Promise<void>;
  createRedirectLink: (formData: FormData) => Promise<void>;
  updateRedirectLink: (formData: FormData) => Promise<void>;
  deleteRedirectLink: (id: number) => Promise<void>;
  createDigitalProduct: (formData: FormData) => Promise<void>;
  updateDigitalProduct: (formData: FormData) => Promise<void>;
  deleteDigitalProduct: (id: number) => Promise<void>;
}) {
  const tabs = TABS.filter(
    (tab) =>
      ({
        product: flags.products,
        redirect_link: flags.redirects,
        digital_product: flags.digital,
      })[tab.key],
  );
  const [active, setActive] = useState<TabKey>(tabs[0]?.key ?? "product");
  const [editingProduct, setEditingProduct] = useState<AnyRow | null>(null);
  const [editingLink, setEditingLink] = useState<AnyRow | null>(null);
  const [editingDigitalProduct, setEditingDigitalProduct] = useState<AnyRow | null>(null);
  const formRef = useRef<HTMLDivElement>(null);

  const productSectionRef = useRef<HTMLDivElement>(null);
  const linkSectionRef = useRef<HTMLDivElement>(null);
  const digitalSectionRef = useRef<HTMLDivElement>(null);

  function goEdit(tab: TabKey, setter: (row: AnyRow) => void, row: AnyRow) {
    setEditingProduct(null);
    setEditingLink(null);
    setEditingDigitalProduct(null);
    setter(row);
    setCollapsed(false);
    setPanel(isDesktop ? "both" : "edit");
    setActive(tab);
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  // --- Live preview: mirror the currently-typed (unsaved) form state -----

  const productDraft = useLiveFormDraft(productSectionRef, (fd) => {
    const title = String(fd.get("title") ?? "").trim();
    if (!title) return null;
    const countryId = Number(fd.get("primary_country_id") ?? 0);
    const country = countries.find((c) => c.id === countryId);
    const priceRaw = fd.get("starting_price");
    const image = fd.get("image");
    return {
      title,
      description: String(fd.get("description") ?? ""),
      show_price: fd.get("show_price") != null,
      starting_price: priceRaw ? Number(priceRaw) : null,
      currency_symbol: country?.currency_symbol ?? "₹",
      store_platform: fd.getAll("store_platform[]").map(String),
      link: fd.getAll("product_link[]").map(String),
      imageFile: image instanceof File ? image : null,
    };
  });
  const productDraftImageUrl = useDraftObjectUrl(productDraft?.imageFile);

  const linkDraft = useLiveFormDraft(linkSectionRef, (fd) => {
    const title = String(fd.get("title") ?? "").trim();
    if (!title) return null;
    const image = fd.get("image");
    return {
      title,
      description: String(fd.get("description") ?? ""),
      button_text: String(fd.get("button_text") ?? "") || null,
      open_in_new_tab: fd.get("open_in_new_tab") != null,
      imageFile: image instanceof File ? image : null,
    };
  });
  const linkDraftImageUrl = useDraftObjectUrl(linkDraft?.imageFile);

  const digitalDraft = useLiveFormDraft(digitalSectionRef, (fd) => {
    const title = String(fd.get("title") ?? "").trim();
    if (!title) return null;
    const priceRaw = fd.get("price");
    const image = fd.get("cover_image");
    return {
      title,
      description: String(fd.get("description") ?? ""),
      price: priceRaw ? Number(priceRaw) : 0,
      imageFile: image instanceof File ? image : null,
    };
  });
  const digitalDraftImageUrl = useDraftObjectUrl(digitalDraft?.imageFile);

  const previewProducts = useMemo(() => {
    if (!productDraft) return products;
    const overrides: AnyRow = {
      title: productDraft.title,
      description: productDraft.description,
      show_price: productDraft.show_price,
      starting_price: productDraft.starting_price,
      currency_symbol: productDraft.currency_symbol,
      store_platform: productDraft.store_platform,
      link: productDraft.link,
      ...(productDraftImageUrl ? { image_path: productDraftImageUrl } : {}),
    };
    if (editingProduct?.id) {
      return products.map((p) => (p.id === editingProduct.id ? { ...p, ...overrides } : p));
    }
    return [...products, { id: -1, image_path: null, ...overrides }];
  }, [products, productDraft, productDraftImageUrl, editingProduct]);

  const previewRedirectLinks = useMemo(() => {
    if (!linkDraft) return redirectLinks;
    const overrides: AnyRow = {
      title: linkDraft.title,
      description: linkDraft.description,
      button_text: linkDraft.button_text,
      open_in_new_tab: linkDraft.open_in_new_tab,
      ...(linkDraftImageUrl ? { image_path: linkDraftImageUrl } : {}),
    };
    if (editingLink?.id) {
      return redirectLinks.map((l) => (l.id === editingLink.id ? { ...l, ...overrides } : l));
    }
    return [...redirectLinks, { id: -1, image_path: null, ...overrides }];
  }, [redirectLinks, linkDraft, linkDraftImageUrl, editingLink]);

  const previewDigitalProducts = useMemo(() => {
    if (!digitalDraft) return digitalProducts;
    const overrides: AnyRow = {
      title: digitalDraft.title,
      description: digitalDraft.description,
      price: digitalDraft.price,
      ...(digitalDraftImageUrl ? { cover_image_path: digitalDraftImageUrl } : {}),
    };
    if (editingDigitalProduct?.id) {
      return digitalProducts.map((d) => (d.id === editingDigitalProduct.id ? { ...d, ...overrides } : d));
    }
    return [...digitalProducts, { id: -1, cover_image_path: null, delivery_note: null, currency_symbol: "₹", ...overrides }];
  }, [digitalProducts, digitalDraft, digitalDraftImageUrl, editingDigitalProduct]);

  // --- Resizable split between the editor and the preview ----------------

  const splitRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const [leftPct, setLeftPct] = useState(55);
  const isDesktop = useSyncExternalStore(subscribeToDesktopQuery, getIsDesktopSnapshot, () => false);

  useEffect(() => {
    function handleMove(e: PointerEvent) {
      if (!draggingRef.current || !splitRef.current) return;
      const rect = splitRef.current.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      const width = Math.min(70, Math.max(30, pct));
      setLeftPct(width);
      localStorage.setItem("editorWidth", String(width));
    }
    function handleUp() {
      if (!draggingRef.current) return;
      draggingRef.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    }
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
  }, []);

  function startDrag() {
    draggingRef.current = true;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  }

  const [layout, setLayout] = useState<Layout>(
    initialLayout ?? { mode: "Vertical", order: [], hidden: [], compact: [], wide: [] },
  );
  const [panel, setPanel] = useState("both");
  const [collapsed, setCollapsed] = useState(products.length + redirectLinks.length + digitalProducts.length > 0);
  const [mobile, setMobile] = useState(false);
  const [popup, setPopup] = useState<Window | null>(null);
  const [status, setStatus] = useState(initialLayout ? "Saved" : "");
  const [busy, setBusy] = useState(false);
  const drag = useRef("");
  const [over, setOver] = useState("");
  useEffect(() => {
    if (!popup) return;
    const close = () => setPopup(null);
    popup.addEventListener("pagehide", close);
    return () => popup.removeEventListener("pagehide", close);
  }, [popup]);
  const items = arrange<AnyRow>([products, redirectLinks, digitalProducts], layout);
  const preview = arrange<AnyRow>(
    [
      active === "product" ? previewProducts : products,
      active === "redirect_link" ? previewRedirectLinks : redirectLinks,
      active === "digital_product" ? previewDigitalProducts : digitalProducts,
    ],
    layout,
  );
  const keys = items.map((item) => item.key);
  const edit = [
    (row: AnyRow) => goEdit("product", setEditingProduct, row),
    (row: AnyRow) => goEdit("redirect_link", setEditingLink, row),
    (row: AnyRow) => goEdit("digital_product", setEditingDigitalProduct, row),
  ];
  const remove = [deleteProduct, deleteRedirectLink, deleteDigitalProduct];
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const width = Number(localStorage.getItem("editorWidth"));
      if (width >= 30 && width <= 70) setLeftPct(width);
      const remembered = localStorage.getItem("contentTab") as TabKey;
      if (
        (remembered === "product" && flags.products) ||
        (remembered === "redirect_link" && flags.redirects) ||
        (remembered === "digital_product" && flags.digital)
      )
        setActive(remembered);
    });
    return () => cancelAnimationFrame(frame);
  }, [flags.products, flags.redirects, flags.digital]);
  async function persist(change: Partial<Layout>) {
    if (busy) return;
    const next = { ...layout, order: keys, ...change };
    setBusy(true);
    setLayout(next);
    setStatus("Saving…");
    try {
      await saveLayout(next);
      setStatus("Saved");
    } catch {
      setLayout(layout);
      setStatus("Save failed. Retry your change.");
    } finally {
      setBusy(false);
    }
  }
  function move(key: string, index: number) {
    const order = keys.filter((k) => k !== key);
    if (!keys.includes(key) || keys[index] === key || index < 0 || index > order.length) return;
    order.splice(index, 0, key);
    void persist({ order });
  }
  function toggle(field: "wide" | "hidden" | "compact", key: string) {
    const values = layout[field];
    void persist({ [field]: values.includes(key) ? values.filter((k) => k !== key) : [...values, key] });
  }
  function openPreview() {
    const win = window.open("", "_blank");
    if (!win) {
      setStatus("Allow pop-ups to open the preview.");
      return;
    }
    win.opener = null;
    win.document.documentElement.className = document.documentElement.className;
    win.document.body.className = document.body.className;
    win.document.body.style.backgroundColor = "white";
    const viewport = win.document.createElement("meta");
    viewport.name = "viewport";
    viewport.content = "width=device-width, initial-scale=1";
    win.document.head.appendChild(viewport);
    win.document.title = pageTitle;
    document
      .querySelectorAll('style,link[rel="stylesheet"]')
      .forEach((node) => win.document.head.appendChild(node.cloneNode(true)));
    setPopup(win);
  }
  function renderItems(list: typeof items, cards = false, clean = false) {
    return (
      <div className={cards ? "grid grid-cols-2 gap-2 sm:gap-4" : "space-y-1"}>
        {list.map(({ key, row, type, label }) => {
          const index = keys.indexOf(key);
          const hidden = layout.hidden.includes(key);
          if (cards && hidden) return null;
          const price = type === 0 && !row.show_price ? null : type === 0 ? row.starting_price : row.price;
          const image = publicStorageUrl(row.image_path ?? row.cover_image_path);
          return (
            <article
              key={key}
              data-item={clean ? undefined : key}
              className={`relative rounded-lg bg-white ${cards ? placement(layout, key) : "border border-slate-100"} ${over === key ? "ring-2 ring-primary" : ""}`}
              onDragOver={(e) => {
                if (clean || index < 0 || !drag.current) return;
                e.preventDefault();
                setOver(key);
              }}
              onDrop={(e) => {
                if (clean || index < 0 || !drag.current) return;
                e.preventDefault();
                move(drag.current, index);
                setOver("");
              }}
            >
              {!clean && index >= 0 && (
                <div className="flex flex-wrap items-center gap-1 p-1.5 text-xs sm:gap-2 sm:p-2">
                  <button
                    draggable
                    disabled={busy}
                    aria-label="Move item"
                    className="material-symbols-outlined grid size-9 shrink-0 cursor-grab touch-none place-items-center"
                    onDragStart={(e) => {
                      drag.current = key;
                      e.dataTransfer.setData("text/plain", key);
                    }}
                    onDragEnd={() => {
                      drag.current = "";
                      setOver("");
                    }}
                    onPointerDown={(e) => {
                      if (e.pointerType !== "mouse") {
                        drag.current = key;
                        e.currentTarget.setPointerCapture(e.pointerId);
                      }
                    }}
                    onPointerMove={(e) => {
                      if (e.currentTarget.hasPointerCapture(e.pointerId))
                        setOver(
                          document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-item]")?.dataset
                            .item ?? "",
                        );
                    }}
                    onPointerCancel={(event) => {
                      // Starting native HTML drag cancels the mouse pointer before drop.
                      if (event.pointerType === "mouse") return;
                      drag.current = "";
                      setOver("");
                    }}
                    onPointerUp={(event) => {
                      if (event.pointerType === "mouse") return;
                      const target = document
                        .elementFromPoint(event.clientX, event.clientY)
                        ?.closest<HTMLElement>("[data-item]")?.dataset.item;
                      if (target && target !== key) move(key, keys.indexOf(target));
                      drag.current = "";
                      setOver("");
                    }}
                  >
                    drag_indicator
                  </button>
                  {!cards && image && (
                    <Image unoptimized width={36} height={36} alt="" src={image} className="size-9 rounded object-cover" />
                  )}
                  {!cards && (
                    <div className="min-w-0 flex-1 break-words">
                      <p className="truncate text-sm font-bold">{row.title}</p>
                      {label} · {hidden ? "Hidden" : "Visible"} {price != null && `· ${row.currency_symbol ?? ""}${price}`}
                    </div>
                  )}
                  <button className="text-primary" onClick={() => edit[type](row)}>
                    Edit
                  </button>
                  <select
                    disabled={busy}
                    aria-label={row.title + " actions"}
                    className="ml-auto w-12"
                    value=""
                    onChange={async (e) => {
                      switch (e.target.value) {
                        case "up":
                          move(key, index - 1);
                          break;
                        case "down":
                          move(key, index + 1);
                          break;
                        case "hidden":
                          toggle("hidden", key);
                          break;
                        case "wide":
                          toggle("wide", key);
                          break;
                        case "compact":
                          toggle("compact", key);
                          break;
                        case "duplicate":
                          edit[type]({
                            ...row,
                            sourceId: row.id,
                            id: 0,
                            title: row.title.slice(0, 43) + " (copy)",
                            original_file_name: null,
                          });
                          break;
                        case "remove":
                          if (confirm("Permanently remove " + row.title + "? Use Hide to keep this item.")) {
                            try {
                              await remove[type](row.id);
                              setStatus("Removed");
                            } catch {
                              setStatus("Removal failed. Try again.");
                            }
                          }
                          break;
                      }
                    }}
                  >
                    <option value="">•••</option>
                    <option value="up" disabled={!index}>
                      Move up
                    </option>
                    <option value="down" disabled={index === keys.length - 1}>
                      Move down
                    </option>
                    <option value="hidden">{hidden ? "Show" : "Hide"}</option>
                    {layout.mode === "Mixed" && (
                      <option value="wide">{layout.wide.includes(key) ? "Half width" : "Full width"}</option>
                    )}
                    <option value="compact">{layout.compact.includes(key) ? "Detailed card" : "Compact card"}</option>
                    <option value="duplicate">Duplicate into form</option>
                    <option value="remove">Remove</option>
                  </select>
                </div>
              )}
              {cards && (
                <div inert className="pointer-events-none">
                  {type === 0 ? (
                    <ProductClassicGrid products={[row]} />
                  ) : type === 1 ? (
                    <RedirectLinkSection items={[row]} />
                  ) : (
                    <DigitalProductSection items={[row]} />
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>
    );
  }
  function landing(clean = false) {
    return (
      <div className={mobile && !clean ? "mx-auto max-w-[360px]" : "mx-auto max-w-6xl"}>
        <h2 className="my-4 text-center text-2xl font-bold">{pageTitle}</h2>
        <p className="mb-5 text-center">{pageDescription}</p>
        {preview.length ? (
          renderItems(preview, true, clean)
        ) : (
          <p className="rounded-xl border border-dashed p-8 text-center text-slate-400">No content yet.</p>
        )}
      </div>
    );
  }
  return (
    <>
      <div className="mb-2 flex flex-wrap gap-4 text-sm font-bold text-primary [&_button[aria-pressed=true]]:border-b-2">
        <button aria-pressed={panel === "edit" || (!isDesktop && panel === "both")} onClick={() => setPanel("edit")}>
          Editor
        </button>
        <button aria-pressed={panel === "preview"} onClick={() => setPanel("preview")}>
          Preview
        </button>
        {isDesktop && (
          <button aria-pressed={panel === "both"} onClick={() => setPanel("both")}>
            Split view
          </button>
        )}
        <span role="status" className="ml-auto text-slate-500">
          {status}
        </span>
      </div>
      <div ref={splitRef} className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-0">
        <div
          hidden={panel === "preview"}
          className="min-w-0 flex-1 lg:overflow-y-auto lg:max-h-[85vh]"
          style={isDesktop && panel === "both" ? { flex: `0 0 ${leftPct}%` } : undefined}
        >
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div ref={formRef} className="border-b border-slate-100 p-3">
              <button className="font-bold text-primary" onClick={() => setCollapsed(!collapsed)}>
                {collapsed ? "＋ Add content" : "− Collapse form"}
              </button>
            </div>

            <div className="flex border-b border-slate-200 bg-slate-50">
              {tabs.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setActive(tab.key);
                    localStorage.setItem("contentTab", tab.key);
                    setCollapsed(false);
                  }}
                  className={`flex min-w-0 flex-1 items-center justify-center gap-1 px-1 py-3 text-xs transition-all ${
                    active === tab.key
                      ? "border-b-2 border-primary bg-white font-bold text-primary"
                      : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  <span className="material-symbols-outlined hidden text-sm sm:inline">{tab.icon}</span>
                  {tab.label}
                </button>
              ))}
            </div>

            <div hidden={collapsed} className="p-3">
              {flags.products && (
                <div ref={productSectionRef} className={active === "product" ? "" : "hidden"}>
                  {flags.amazon && !editingProduct && (
                    <div className="mb-3">
                      <h3 className="mb-2 font-bold">Import from Amazon</h3>
                      <AsinImportForm pageId={pageId} hasStoreId={hasAmazonStoreId} />
                    </div>
                  )}
                  <h3 className="mb-2 font-bold">{editingProduct ? "Edit Product" : "Add Product Manually"}</h3>
                  {!!library.length && !editingProduct && (
                    <select
                      aria-label="Product Library"
                      className="mb-2 w-full rounded-lg border border-slate-200 p-2 text-sm"
                      value=""
                      onChange={(e) => {
                        const row = library.find((product) => String(product.id) === e.target.value);
                        if (row) edit[0]({ ...row, sourceId: row.id, id: 0 });
                      }}
                    >
                      <option value="">Choose from Product Library</option>
                      {library.map((product) => (
                        <option key={product.id} value={product.id}>
                          {product.title}
                        </option>
                      ))}
                    </select>
                  )}
                  {editingProduct?.id === 0 && <p className="text-sm">Review the details and save to add a new listing.</p>}
                  <ProductForm
                    key={editingProduct?.sourceId ? "copy-" + editingProduct.sourceId : (editingProduct?.id ?? "create")}
                    pageId={pageId}
                    countries={countries}
                    userStores={userStores}
                    defaultShowPrice={defaultShowPrice}
                    editing={editingProduct}
                    onCancelEdit={() => setEditingProduct(null)}
                    createAction={createProduct}
                    updateAction={updateProduct}
                  />
                </div>
              )}

              {flags.redirects && (
                <div ref={linkSectionRef} className={active === "redirect_link" ? "" : "hidden"}>
                  <RedirectLinkForm
                    key={editingLink?.sourceId ? "copy-" + editingLink.sourceId : (editingLink?.id ?? "create")}
                    pageId={pageId}
                    editing={editingLink}
                    onCancelEdit={() => setEditingLink(null)}
                    createAction={createRedirectLink}
                    updateAction={updateRedirectLink}
                  />
                </div>
              )}

              {flags.digital && (
                <div ref={digitalSectionRef} className={active === "digital_product" ? "" : "hidden"}>
                  <DigitalProductForm
                    key={
                      editingDigitalProduct?.sourceId
                        ? "copy-" + editingDigitalProduct.sourceId
                        : (editingDigitalProduct?.id ?? "create")
                    }
                    pageId={pageId}
                    editing={editingDigitalProduct}
                    onCancelEdit={() => setEditingDigitalProduct(null)}
                    createAction={createDigitalProduct}
                    updateAction={updateDigitalProduct}
                  />
                </div>
              )}
            </div>
          </div>

          <section className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
            <h2 className="mb-2 font-bold">Added Content · {items.length}</h2>
            {renderItems(items)}
          </section>
        </div>
        {isDesktop && panel === "both" && (
          <div
            role="separator"
            aria-orientation="vertical"
            onPointerDown={startDrag}
            className="group relative mx-3 touch-none hidden w-2 shrink-0 cursor-col-resize select-none items-stretch justify-center self-stretch lg:flex"
          >
            <div className="w-px bg-slate-200 transition-colors group-hover:bg-primary/50" />
            <div className="absolute inset-y-0 my-auto h-10 w-1.5 rounded-full bg-slate-300 transition-colors group-hover:bg-primary" />
          </div>
        )}

        <section
          hidden={panel === "edit" || (!isDesktop && panel !== "preview")}
          className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white p-2 sm:p-3 lg:sticky lg:top-4 lg:max-h-[85vh] lg:overflow-y-auto"
        >
          <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 pb-3 text-xs font-bold text-primary">
            <button onClick={() => setMobile(!mobile)}>{mobile ? "Desktop" : "Mobile"}</button>
            <select
              aria-label="Layout"
              value={layout.mode}
              disabled={busy}
              onChange={(e) => persist({ mode: e.target.value as Layout["mode"] })}
            >
              <option value="Vertical">☰ Vertical</option>
              <option value="Grid">▦ Grid</option>
              <option value="Mixed">▤ Mixed</option>
            </select>
            {isDesktop && (
              <button onClick={() => setPanel(panel === "preview" ? "both" : "preview")}>
                {panel === "preview" ? "Restore" : "Expand"}
              </button>
            )}
            <button onClick={openPreview}>Open Preview in New Tab ↗</button>
          </div>
          {landing()}
        </section>
        {popup && !popup.closed && createPortal(landing(true), popup.document.body)}
      </div>
    </>
  );
}
