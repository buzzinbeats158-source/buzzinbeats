"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import { publicStorageUrl } from "@/lib/storage";
import ImageCropField from "@/components/ImageCropField";
import RichTextEditor from "@/components/RichTextEditor";
import { findCompatibleProducts } from "@/lib/data/products";
import { parseStringArray } from "@/lib/public-page/store-configs";

type Country = { id: number | null; name: string; code: string; currency_code: string | null; currency_symbol: string | null };
type StoreOption = { name: string };

type Product = {
  sourceId?: number; link_revision?:number;
  id: number;
  title: string;
  description: string | null;
  starting_price: number | null;
  show_price: boolean;
  primary_country_id: number | null;
  primary_country_name?: string | null;
  currency_code?: string | null;
  currency_symbol?: string | null;
  image_path: string | null;
  link: string;
  action_text?: string | null;
  store_platform: string | null;
};

const DEFAULT_PLATFORMS = ["Shopify", "Amazon", "Flipkart", "Meesho", "Myntra", "Etsy", "Walmart", "eBay", "Ajio"];

export default function ProductForm({
  pageId,
  compact = false,
  countries,
  defaultCountry,
  userStores,
  defaultShowPrice,
  editing,
  onCancelEdit: cancel,
  createAction,
  updateAction,
}: {
  pageId: number;
  compact?: boolean;
  countries: Country[];
  defaultCountry: Country;
  userStores: StoreOption[];
  defaultShowPrice: boolean;
  editing: Product | null;
  onCancelEdit?: () => void;
  createAction: (formData: FormData) => Promise<void>;
  updateAction: (formData: FormData) => Promise<void>;
}) {
  const router = useRouter();
  const onCancelEdit = cancel ?? (() => router.replace("/dashboard/pages/" + pageId));
  const editingLinks = editing ? parseStringArray(editing.link) : [];
  const editingPlatforms = editing ? parseStringArray(editing.store_platform) : [];

  const [title, setTitle] = useState(editing?.title ?? "");
  const [rows, setRows] = useState(
    editingLinks.length > 0
      ? editingLinks.map((link, i) => ({ platform: editingPlatforms[i] || DEFAULT_PLATFORMS[1], link }))
      : [{ platform: DEFAULT_PLATFORMS[1], link: "" }],
  );
  const [saveError, setSaveError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [matches, setMatches] = useState<Awaited<ReturnType<typeof findCompatibleProducts>>>([]);
  const [reuse, setReuse] = useState<string>("");
  const [matchKey, setMatchKey] = useState("");
  const [resetCount, setResetCount] = useState(0);

  const selectedCountry = countries.find((c) => c.id === editing?.primary_country_id) ?? defaultCountry;
  const currencyCode = editing?.currency_code ?? selectedCountry.currency_code ?? "INR";
  const currencySymbol = editing?.currency_symbol ?? selectedCountry.currency_symbol ?? currencyCode;
  const storeOptions = [...new Set([...DEFAULT_PLATFORMS, ...userStores.map((s) => s.name), ...editingPlatforms])];

  function updateRow(i: number, field: "platform" | "link", value: string) {
    setRows((r) => r.map((row, idx) => (idx === i ? { ...row, [field]: value } : row)));
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setSaveError("");
    setSubmitting(true);
    const formData = new FormData(form);
    if (editing?.id === 0 && editing.sourceId) formData.set("source_id", String(editing.sourceId));
    formData.set("page_id", String(pageId));
    const countryId = editing?.primary_country_id ?? (editing?.currency_code ? null : selectedCountry.id);
    if (countryId != null) formData.set("primary_country_id", String(countryId));
    formData.set("currency_code", currencyCode);
    formData.set("currency_symbol", currencySymbol);
    formData.set("primary_country_name", editing?.primary_country_name ?? (editing?.currency_code && countryId == null ? "" : selectedCountry.name));
    try {
      if (editing?.id) {
        formData.set("id", String(editing.id)); formData.set("revision",String(editing.link_revision??0));
        await updateAction(formData);
        onCancelEdit();
      } else {
        if (!editing?.sourceId) {
          const destinations = formData.getAll("product_link[]").map(String).filter(Boolean);
          const platforms = formData.getAll("store_platform[]").map(String).filter(Boolean);
          const key = JSON.stringify([title.trim(), destinations, platforms, currencyCode]);
          if (matchKey !== key) {
            const candidates = await findCompatibleProducts(pageId, title.trim(), destinations, platforms, currencyCode);
            if (candidates.length) {
              setMatches(candidates);
              setReuse(String(candidates[0].id));
              setMatchKey(key);
              return;
            }
          } else if (reuse) {
            formData.set("source_id", reuse);
            formData.set("attach", "yes");
          }
        }
        await createAction(formData);
        setMatches([]);
        setMatchKey("");
        setReuse("");
        if (editing) onCancelEdit();
        form.reset();
        setTitle("");
        setRows([{ platform: DEFAULT_PLATFORMS[1], link: "" }]);
        setResetCount((n) => n + 1);
      }
    } catch (error) {
      setSaveError(error instanceof Error && !error.message.includes("Minified React error")
        ? error.message : "Could not save the product. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      key={editing?.id ?? `new-${resetCount}`}
      onSubmit={handleSubmit}
      className={compact ? "flex min-w-0 flex-col gap-4" : "mb-4 flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"}
    >
      {matches.length > 0 && <label className="grid gap-1 rounded-xl bg-orange-50 p-3 text-sm font-semibold">
        A compatible product already exists
        <select className="rounded-lg border border-orange-200 bg-white p-2" value={reuse} onChange={(event) => setReuse(event.target.value)}>
          {matches.map((item) => <option key={item.id} value={item.id}>Reuse {item.title} (#{item.master})</option>)}
          <option value="">Create a separate product</option>
        </select>
      </label>}
      {!!editing?.id && <p className="rounded-xl bg-orange-50 p-3 text-sm">Destination changes update every attached page immediately, including published pages.</p>}
      {compact && (
      <ImageCropField
        name="image"
        label="Product Image"
        aspectRatio={1}
        existingImageUrl={editing?.image_path ? publicStorageUrl(editing.image_path) : null}
        required={!editing?.id && !editing?.sourceId}
      />
      )}
      <div>
        <div className="mb-1 flex items-center justify-between">
          <label className="block text-sm font-medium text-slate-700">Product Title</label>
          <span className="text-[10px] text-slate-400">{title.length}/100</span>
        </div>
        <input
          name="title"
          aria-label="Product title"
          value={title}
          onChange={(e) => setTitle(e.target.value.slice(0, 100))}
          maxLength={100}
          required
          placeholder="e.g. Limited Edition Vinyl"
          className="w-full rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 outline-none transition-all focus:border-primary focus:ring-2 focus:ring-primary"
        />
      </div>

      <label className="block text-sm font-medium text-slate-700">
        Button text (optional)
        <input name="action_text" maxLength={50} defaultValue={editing?.action_text ?? ""}
          placeholder={rows[0]?.platform ? "Buy on " + rows[0].platform : "View Product"} className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2" />
      </label>
      <div className="space-y-3">
        <label className="block text-sm font-medium text-slate-700">Store Links</label>
        <p className="text-xs text-slate-500">Paste the full affiliate URL or short link, including your tracking parameters. Use only images you have permission to share.</p>
        {rows.map((row, i) => (
          <div key={i} className="flex flex-wrap items-start gap-2">
            <select
              name="store_platform[]"
              aria-label={`Store ${i + 1}`}
              value={row.platform}
              onChange={(e) => updateRow(i, "platform", e.target.value)}
              required
              className="w-28 max-w-full shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary"
            >
              {storeOptions.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <div className="flex min-w-36 flex-1 gap-2">
              <input
                name="product_link[]"
                aria-label={`Affiliate URL ${i + 1}`}
                type="url"
                value={row.link}
                onChange={(e) => updateRow(i, "link", e.target.value)}
                required
                placeholder="https://..."
                className="min-w-0 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary"
              />
              {rows.length > 1 && (
                <button
                  type="button"
                  onClick={() => setRows((r) => r.filter((_, idx) => idx !== i))}
                  className="shrink-0 self-center rounded p-2 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-500"
                >
                  <span className="material-symbols-outlined text-lg">close</span>
                </button>
              )}
            </div>
          </div>
        ))}
        <button
          type="button"
          onClick={() => setRows((r) => [...r, { platform: DEFAULT_PLATFORMS[0], link: "" }])}
          className="flex items-center gap-1 text-xs font-bold text-primary hover:underline"
        >
          <span className="material-symbols-outlined text-sm">add_circle</span> Add Another Store Link
        </button>
      </div>

      {!compact && (
      <ImageCropField
        name="image"
        label="Product Image"
        aspectRatio={1}
        existingImageUrl={editing?.image_path ? publicStorageUrl(editing.image_path) : null}
        required={!editing?.id && !editing?.sourceId}
      />
      )}

      <div className="w-full flex-1">
        <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-500">
          Starting Price (optional)
        </label>
        <div className="flex items-center rounded-lg border border-slate-200 bg-white focus-within:border-primary focus-within:ring-2 focus-within:ring-primary">
          <span aria-hidden="true" className="flex shrink-0 items-center pl-3 text-sm text-slate-400">
            {currencySymbol}
          </span>
          <input
            name="starting_price"
            aria-label="Starting price"
            type="number"
            min="0"
            step="0.01"
            defaultValue={editing?.starting_price ?? ""}
            placeholder="e.g. 199.00"
            className="min-w-0 flex-1 bg-transparent px-2 py-2 text-sm outline-none"
          />
        </div>
      </div>
      <div>
        <p className="mb-1 text-sm font-medium text-slate-700">Description and product highlights (optional)</p>
        <RichTextEditor
          name="description"
          defaultValue={editing?.description ?? ""}
          placeholder="Briefly describe your product..."
        />
      </div>
      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          name="show_price"
          defaultChecked={editing?.show_price ?? defaultShowPrice}
          className="size-5 accent-primary"
        />
        Show price
      </label>
      {saveError && (
        <p role="alert">
          {saveError}{" "}
          <Link href="/profile/subscription" className="text-primary">
            View plans
          </Link>
        </p>
      )}
      <div className="mt-1 flex items-center gap-3">
        <button
          type="submit"
          disabled={submitting}
          className="self-start rounded-lg bg-primary px-5 py-2 text-sm font-bold text-white hover:bg-primary/90 disabled:opacity-60"
        >
          {submitting ? "Saving..." : editing?.id ? "Save Changes" : "Add product"}
        </button>
        {editing && (
          <button type="button" onClick={onCancelEdit} className="text-sm font-medium text-primary hover:text-primary/80">
            Cancel Edit
          </button>
        )}
      </div>
    </form>
  );
}
