"use client";
import type {
  AssignmentBrand,
  AssignmentDomain,
} from "@/components/BrandAssignment";
import { qrFilename } from "@/lib/qr-filename";

import Image from "next/image";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { publicStorageUrl } from "@/lib/storage";
import {
  brandedHostname,
  permanentQrUrl,
  publicPageUrl,
} from "@/lib/public-page-url";
import DeletePageButton from "@/components/DeletePageButton";
import PageTypeIllustration, { PageTypeIcon, QrMark } from "@/components/PageTypeIllustration";

type PageRecord = {
  id: number;
  title: string;
  description: string | null;
  slug: string;
  public_origin: string;
  public_username: string;
  qr_color: string | null;
  qr_logo_path: string | null;
};

function slugify(title: string) {
  return title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function normalizeDestination(value: string) {
  const input = value.trim();
  if (!input) return "";
  const withScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(input)
    ? input
    : `https://${input}`;
  try {
    const url = new URL(withScheme);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.href.length > 4096
    )
      return "";
    return url.href;
  } catch {
    return "";
  }
}

export default function CreatePageScreen() {
  const [studio, setStudio] = useState(false);
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState("");
  const [destination, setDestination] = useState("");
  const [rememberBrand, setRememberBrand] = useState(false);
  const [remember, setRemember] = useState(false);
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams.get("edit");
  const requestedDirect = !editId && searchParams.get("mode") === "direct";

  const [page, setPage] = useState<PageRecord | null>(null);
  const [loaded, setLoaded] = useState(!editId);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const draftId = searchParams.get("draft");
  const requestedBrand = searchParams.get("brand");
  const draftUrl = (id: string) =>
    "/api/pages/creation-draft?id=" + encodeURIComponent(id);
  const [brandOptions, setBrandOptions] = useState<{
    brands: AssignmentBrand[];
    domains: AssignmentDomain[];
  }>({ brands: [], domains: [] });
  const [brandStatus, setBrandStatus] = useState("Loading brands…");
  const [brandId, setBrandId] = useState("");
  const [brandDomain, setBrandDomain] = useState("");
  const eligibleDomains = brandOptions.domains.filter(
    (domain) => domain.brand_id === brandId,
  );
  const brandPreview = brandDomain === "primary" ? eligibleDomains.find(domain => domain.is_primary)?.name : brandDomain;
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(!!editId);
  const [qrColor, setQrColor] = useState("#000000");
  const [qrSvg, setQrSvg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const reserved = useRef(false);
  const [alert, setAlert] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [creationOrigin, setCreationOrigin] = useState("");
  const origin = page?.public_origin ?? (editId ? "" : creationOrigin);
  const [username, setUsername] = useState("");
  const [accountId, setAccountId] = useState<number>();
  const applied = useRef<{
    color: string;
    logo?: File;
    reset: boolean;
    format: string;
  }>({
    color: "#000000",
    reset: false,
    format: "png",
  });
  const dialog = useRef<HTMLDialogElement>(null);
  const [logo, setLogo] = useState<File>();
  const [format, setFormat] = useState("png");
  const [previewOpen, setPreviewOpen] = useState(false);
  const openedFromEditor = useRef(false);
  const [reset, setReset] = useState(false);
  const storeMode = mode === "store";
  useEffect(() => {
    if (editId || !accountId || storeMode) return;
    let cancelled = false;
    async function restore() {
      const response = await fetch("/api/pages?brand-options");
      if (!response.ok) throw Error();
      const options = await response.json();
      let id = requestedBrand || options.defaultBrand,
        host = "";
      if (!requestedBrand && !draftId) {
        try {
          const saved = localStorage.getItem("buzzinbeats.brand." + accountId);
          if (options.brands.some((brand: AssignmentBrand) => brand.id === saved)) {
            id = saved;
            setRememberBrand(true);
          }
        } catch { /* Storage can be disabled. */ }
      }
      if (draftId) {
        const res = await fetch(draftUrl(draftId));
        if (!res.ok) throw Error();
        const form = await res.formData();
        const d = JSON.parse(String(form.get("fields")));
        if (cancelled) return;
        if (d.mode !== "direct" && d.mode !== "links") throw Error();
        setMode(d.mode);
        setStudio(d.studio===true);
        setTitle(d.title);
        setDestination(d.destination);
        setDescription(d.description);
        setSlug(d.slug);
        setSlugTouched(d.slugTouched);
        setRemember(d.remember);
        setQrColor(d.qrColor);
        setFormat(d.format);
        setReset(d.reset);
        const file = form.get("logo");
        const logo = file instanceof File ? file : undefined;
        setLogo(logo);
        applied.current = {
          color: d.qrColor,
          format: d.format,
          reset: d.reset,
          logo,
        };
        id = d.brandId;
        host = d.brandDomain;
      }
      if (cancelled) return;
      if (!options.brands.some((b: AssignmentBrand) => b.id === id)) {
        if (draftId && id)
          setAlert({
            type: "error",
            message:
              "The saved brand is no longer available. Review the default brand.",
          });
        id = options.defaultBrand;
      }
      if (
        host &&
        !options.domains.some(
          (d: AssignmentDomain) => d.name === host && d.brand_id === id,
        )
      ) {
        host = "";
        setAlert({
          type: "error",
          message:
            "The saved domain is no longer available. Review the free address before creating.",
        });
      }
      setBrandId(id || "");
      setBrandDomain(host);
      setBrandOptions(options);
      setBrandStatus("");
    }
    restore().catch(() => {
      if (!cancelled)
        setBrandStatus(
          "Could not load your brand or draft. Sign in and refresh to retry.",
        );
    });
    return () => {
      cancelled = true;
    };
  }, [editId, accountId, draftId, requestedBrand, storeMode]);
  async function leaveFor(path: string) {
    const id = draftId || crypto.randomUUID();
    const body = new FormData();
    body.set(
      "fields",
      JSON.stringify({
        mode,
        studio,
        title,
        destination,
        description,
        slug,
        slugTouched,
        remember,
        qrColor,
        format,
        reset,
        brandId,
        brandDomain,
      }),
    );
    if (logo) body.set("logo", logo);
    setSaving(true);
    try {
      const response = await fetch(draftUrl(id), { method: "PUT", body });
      if (!response.ok) throw Error();
      history.replaceState(null, "", "/dashboard/pages/create?draft=" + id);
      location.assign(path + "&draft=" + encodeURIComponent(id));
    } catch {
      setAlert({
        type: "error",
        message: "Could not save your draft. Stay here and retry.",
      });
      setSaving(false);
    }
  }
  const [available, setAvailable] = useState("");
  useEffect(() => {
    if (editId || !slug) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(
          "/api/pages?slug=" +
            encodeURIComponent(slug) +
            "&host=" +
            encodeURIComponent(mode === "store" ? "" : brandPreview || ""),
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error("Availability check unavailable");
        const result = await response.json();
        if (!controller.signal.aborted)
          setAvailable(result.available ? slug : "!");
      } catch {
        if (!controller.signal.aborted) setAvailable("?");
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [slug, editId, brandPreview, mode, brandId, brandDomain]);
  const previewTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isEditMode = !!page;
  const urlUsername = page?.public_username ?? username;

  useEffect(() => {
    fetch("/api/me")
      .then((r) => r.json())
      .then((d) => {
        if (!d.id) throw Error("Your account could not be loaded.");
        setCreationOrigin(d.publicOrigin ?? "");
        setUsername(d.publicOrigin ? (d.publicUsername ?? "") : "");
        setAccountId(d.id);
        setReady(d.studio === true);
        const purpose = d.workspace === "store" ? "store" : "links";
        let preference: string | null = null;
        try {
          preference = localStorage.getItem("buzzinbeats.creation." + d.id);
        } catch {
          /* Creation works without browser storage. */
        }
        const savedMode =
          purpose === "links" && preference === "direct" ? "direct" : purpose;
        setRemember(preference === savedMode);
        setMode(
          (current) =>
            current ||
            (requestedDirect && purpose === "links" ? "direct" : savedMode),
        );
        if ((!d.publicUsername || !d.publicOrigin) && !editId)
          setAlert({
            type: "error",
            message: "Your page address could not be loaded. Refresh to retry.",
          });
      })
      .catch(() => {
        if (!editId)
          setAlert({
            type: "error",
            message: "Your account could not be loaded. Refresh to retry.",
          });
      });
  }, [editId, requestedDirect]);

  useEffect(() => {
    if (!editId) return;
    fetch(`/api/pages/${editId}/details`)
      .then((r) => r.json())
      .then((d: PageRecord) => {
        setPage(d);
        setTitle(d.title);
        setDescription(d.description ?? "");
        setSlug(d.slug);
        applied.current.color = d.qr_color ?? "#000000";
        setQrColor(applied.current.color);
        setLoaded(true);
      });
  }, [editId]);

  const previewUrl =
    origin && urlUsername
      ? publicPageUrl({
          public_username: urlUsername,
          slug: slug || "...",
          public_origin: origin,
        }).replace(/^https?:\/\//, "")
      : "Loading your page address...";

  useEffect(() => {
    if (!previewOpen || !origin || !urlUsername) return;
    const controller = new AbortController();
    if (previewTimeout.current) clearTimeout(previewTimeout.current);
    previewTimeout.current = setTimeout(() => {
      const fullUrl = page
        ? permanentQrUrl(page)
        : publicPageUrl({
            public_username: urlUsername,
            slug: slug || "...",
            public_origin: origin,
          });
      fetch("/api/pages/qr-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ url: fullUrl, color: qrColor }),
      })
        .then((r) => r.json())
        .then((d) => {
          if (!controller.signal.aborted) setQrSvg(d.svg);
        })
        .catch(() => {});
    }, 300);
    return () => {
      controller.abort();
      if (previewTimeout.current) clearTimeout(previewTimeout.current);
    };
  }, [slug, qrColor, origin, urlUsername, previewOpen, page]);

  async function handleSave() {
    if (reserved.current || saving) return;
    if (!editId && !mode) return;
    const normalizedDestination = normalizeDestination(destination);
    if (mode === "direct" && !editId) {
      if (!normalizedDestination) {
        setAlert({
          type: "error",
          message:
            "Enter a valid HTTP or HTTPS address under 4,096 characters.",
        });
        return;
      }
      setDestination(normalizedDestination);
    }
    if (!title.trim()) {
      setAlert({ type: "error", message: "Please enter a page name." });
      return;
    }
    if (logo && (logo.type !== "image/png" || logo.size > 2097152)) {
      setAlert({ type: "error", message: "Use a PNG under 2 MB." });
      return;
    }
    if (!editId && !username) return;
    reserved.current = true;
    setSaving(true);
    setAlert(null);

    const formData = new FormData();
    formData.set("mode", mode);
    formData.set("destination", normalizedDestination || destination);
    if (remember) formData.set("remember", "yes");
    formData.set("title", title);
    formData.set("description", description);
    formData.set("slug", slug);
    if (!editId && mode !== "store") {
      if (draftId) formData.set("draftId", draftId);
      if (brandOptions.brands.length) {
        formData.set("brand", brandId);
        formData.set("brandDomain", brandDomain);
        formData.set("displayedDomain", brandPreview || "");
      }
    }

    const url = isEditMode ? `/api/pages/${page!.id}` : "/api/pages";
    const method = isEditMode ? "PUT" : "POST";

    try {
      const res = await fetch(url, { method, body: formData });
      const data = await res.json();
      if (!data.success)
        throw new Error(data.message || "Something went wrong");

      if (!isEditMode) {
        if (draftId)
          await fetch(draftUrl(draftId), { method: "DELETE" }).catch(
            () => undefined,
          );
        if (accountId) {
          try {
            const key = "buzzinbeats.creation." + accountId;
            if (mode !== "store" && brandOptions.brands.length) {
              const brandKey = "buzzinbeats.brand." + accountId;
              if (rememberBrand && brandId) localStorage.setItem(brandKey, brandId);
              else localStorage.removeItem(brandKey);
            }
            if (remember) localStorage.setItem(key, mode);
            else localStorage.removeItem(key);
          } catch {
            // A browser storage restriction should not stop a successful creation.
          }
        }
        if (mode !== "direct") {
          window.location.replace(
            data.redirect_url + (studio ? "?studio=1" : ""),
          );
          return;
        }
        try {
          if (qrColor !== "#000000" || logo) await saveQr(data.page_id);
          const response = await fetch(
            `/api/pages/${data.page_id}/qr-code?format=${format}`,
          );
          if (!response.ok) throw new Error();
          const anchor = document.createElement("a");
          anchor.href = URL.createObjectURL(await response.blob());
          anchor.download = qrFilename(data.page_number, data.title, format);
          anchor.click();
          setTimeout(() => URL.revokeObjectURL(anchor.href), 30000);
        } catch {
          router.replace(data.redirect_url + "?qr=retry");
          return;
        }
        window.location.replace(data.redirect_url);
        return;
      }
      router.push(data.redirect_url);
    } catch (e) {
      reserved.current = false;
      setAlert({
        type: "error",
        message: e instanceof Error ? e.message : "Something went wrong",
      });
    } finally {
      if (!reserved.current) setSaving(false);
    }
  }

  async function saveQr(id: number) {
    const body = new FormData();
    body.set("qr_color", qrColor);
    if (logo) body.set("qr_logo", logo);
    else if (reset) body.set("reset", "1");
    const response = await fetch(`/api/pages/${id}/qr-settings`, {
      method: "POST",
      body,
    });
    if (!response.ok) throw new Error("Could not save QR settings.");
  }
  const [logoUrl, setLogoUrl] = useState("");
  useEffect(() => {
    if (!logo) return;
    const url = URL.createObjectURL(logo);
    const frame = requestAnimationFrame(() => setLogoUrl(url));
    return () => {
      cancelAnimationFrame(frame);
      URL.revokeObjectURL(url);
    };
  }, [logo]);
  useEffect(() => {
    if (
      loaded &&
      editId &&
      searchParams.get("qr") &&
      !openedFromEditor.current
    ) {
      const frame = requestAnimationFrame(() => {
        openedFromEditor.current = true;
        setPreviewOpen(true);
        dialog.current?.showModal();
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [loaded, editId, searchParams]);
  const creating = !editId && mode !== "store";
  const [changeAddress, setChangeAddress] = useState(false);
  const selectedBrand = brandOptions.brands.find(brand => brand.id === brandId);
  const addressPrefix = brandPreview ? brandedHostname(brandPreview) + "/" : previewUrl.slice(0, previewUrl.lastIndexOf("/") + 1);
  const hasBrands = creating && brandOptions.brands.length > 0;
  if (!loaded) return <div className="mx-auto max-w-2xl py-12 text-center text-slate-400">Loading...</div>;

  return (
    <div className={creating ? "mx-auto max-w-3xl text-slate-900 dark:text-slate-100" : "mx-auto max-w-2xl"}>
      <header className="relative mb-3 flex items-center gap-2 overflow-hidden border-b border-orange-100 py-5 dark:border-slate-700">
        {creating && <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-orange-100 text-3xl text-primary dark:bg-orange-950">+</span>}
        <div className="z-10 sm:pr-32">
          <h1 className="text-2xl font-extrabold tracking-tight">{isEditMode ? "Edit Page Identity" : "Create New Page"}</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {isEditMode ? "Update your page details and settings." : "Choose how your QR code should open for your audience."}
          </p>
        </div>
        {creating && <div aria-hidden="true" className="absolute inset-y-0 right-0 hidden w-40 items-center justify-center rounded-bl-full bg-orange-50 sm:flex dark:bg-orange-950/50">
          <div className="rotate-[15deg] rounded-lg bg-primary p-2.5 text-white shadow-md [&_path]:fill-white">
            <QrMark className="size-8"/>
          </div>
        </div>}
      </header>
      {alert && (
        <div
          className={`mb-6 flex items-center gap-2 rounded-xl border p-4 ${
            alert.type === "success"
              ? "border-green-100 bg-green-50 text-green-600"
              : "border-red-100 bg-red-50 text-red-600"
          }`}
        >
          <span className="material-symbols-outlined">
            {alert.type === "success" ? "check_circle" : "error"}
          </span>
          {alert.message}
        </div>
      )}


      {!editId && <section className="mb-4 space-y-3">
        {mode && <fieldset>
          <legend className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" className="size-5 text-primary"><path d="M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5"/></svg>Choose Your Page Type</legend>
          <div className="grid gap-3 min-[480px]:grid-cols-2">
          {(mode === "store"
            ? [["store", "storefront", "Quick Store", "Showcase products, downloads, services and courses."]]
            : [["direct", "link", "Direct Link", "Send people straight to a single target page (YouTube, Amazon, website, etc.)."],
               ["links", "layers", "Landing Page", "Open a branded page to showcase multiple products, affiliate links and other links."]]
          ).map(([value, icon, name, description]) => (
            <label key={value} className={`group relative flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-xl border bg-white p-2.5 shadow-sm transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-md has-checked:bg-gradient-to-br has-checked:from-orange-50/60 has-checked:via-white has-checked:to-orange-50 dark:has-checked:from-orange-950/40 dark:has-checked:via-slate-900 dark:has-checked:to-orange-950/40 has-checked:border-primary has-checked:ring-1 has-checked:ring-primary has-focus-visible:outline-2 has-focus-visible:outline-primary dark:bg-slate-900 ${value === "direct" ? "border-slate-200 dark:border-slate-700" : "border-slate-200 dark:border-slate-700"}`}>
              <input className="peer sr-only" type="radio" name="method" checked={mode === value && !studio}
                onChange={() => { setStudio(false); setMode(value); }} />
              <span className="absolute right-3 top-3 grid size-5 place-items-center rounded-full border-2 border-slate-300 text-[12px] font-bold text-transparent peer-checked:border-primary peer-checked:bg-primary peer-checked:text-white dark:border-slate-600" aria-hidden>✓</span>
              <span className="flex gap-2 pr-5">
                {value === "store" ? <span className="material-symbols-outlined text-primary">{icon}</span> : <PageTypeIcon type={value === "direct" ? "direct" : "landing"} />}
                <span className="min-w-0"><strong className="block text-base tracking-tight text-slate-950 dark:text-white">{name}</strong>
                <span className="mt-0.5 block text-[11px] leading-[1.35] sm:text-xs text-slate-600 dark:text-slate-300">{description}</span></span>
              </span>
              {value !== "store" && <PageTypeIllustration type={value === "direct" ? "direct" : "landing"} />}
            </label>
          ))}
          </div>
          {ready && <label className="flex min-h-11 items-center gap-2 text-sm md:col-span-2">
            <input type="radio" name="method" checked={studio} onChange={() => { setStudio(true); if (mode === "direct") setMode("links"); }} />
            {mode === "store" ? "AI Store" : "AI Showcase"}
          </label>}
        </fieldset>}
        {mode === "direct" && <label className="block font-bold">Destination URL
          <input className="mt-2 w-full rounded-lg border p-3 font-normal" type="url" maxLength={4096} placeholder="Paste the full destination URL" value={destination} onChange={event => {
            const value = event.target.value;
            setDestination(value);
            const normalized = normalizeDestination(value);
            if (!title && normalized) {
              const name = new URL(normalized).hostname.slice(0,50);
              setTitle(name);
              if (!slugTouched) setSlug((slugify(name) || "link") + "-" + crypto.randomUUID().slice(0,6));
            }
          }}/>
          <span className="mt-1 block text-xs font-normal text-slate-500">Long Amazon links are okay. Paste the full URL (up to 4,096 characters).</span>
        </label>}
      </section>}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-sm sm:p-5 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 [&_input]:dark:bg-slate-800 [&_select]:dark:bg-slate-800 [&_textarea]:dark:bg-slate-800 [&_label]:dark:text-slate-100">
        {creating && <h2 className="mb-3 flex items-center gap-2 text-base font-extrabold">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" className="size-5 text-primary"><path d="M5 2h9l5 5v15H5zM14 2v6h5M9 12h6m-6 4h6"/></svg>Page Details
        </h2>}
        <div className={editId || hasBrands ? "grid gap-4 min-[480px]:grid-cols-2" : "grid gap-4"}>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="page-name" className="block text-xs font-bold text-slate-900 dark:text-white">
                {editId ? "Page name" : mode === "direct" ? "Link name" : mode === "store" ? "Store heading" : "Page Title"} <span aria-hidden="true" className="text-primary">*</span>
              </label>
              <span className="text-xs text-slate-500 dark:text-slate-300">{title.length}/50</span>
            </div>
            <input
              id="page-name"
              value={title}
              onChange={(e) => {
                const name = e.target.value.slice(0, 50);
                setTitle(name);
                if (!slugTouched) {
                  setAvailable("");
                  setSlug(slugify(name));
                }
              }}
              placeholder="e.g. My favourite products"
              required
              className="h-10 w-full rounded-lg border border-slate-300 px-3 font-medium dark:border-slate-600 outline-none transition-all focus:border-primary focus:ring-2 focus:ring-primary"
            />
          </div>
          {hasBrands && <div className="min-w-0">
            <label htmlFor="brand-choice" className="block text-xs font-bold">Select Brand</label>
            <div className="relative mt-2 flex h-10 items-center gap-2 rounded-lg border border-slate-300 px-3 focus-within:ring-2 focus-within:ring-primary dark:border-slate-600">
              <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-md bg-orange-100 font-bold text-orange-900">{selectedBrand?.name.slice(0,1) || "B"}</span>
              <span className="min-w-0 text-xs"><strong className="block truncate">{selectedBrand?.name || "No Brand"}</strong>
                <span className="block truncate text-[11px] text-slate-600 dark:text-slate-300">{brandPreview ? brandedHostname(brandPreview) : "buzzinbeats.com"}</span>
              </span>
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" className="ml-auto size-5"><path d="M6 9l6 6 6-6"/></svg>
              <select id="brand-choice" className="absolute inset-0 h-full w-full cursor-pointer opacity-0" value={brandId} onChange={event => {
                setAvailable("");setBrandId(event.target.value);
                setBrandDomain(event.target.value ? "primary" : "");
              }}>
                <option value="">No Brand — buzzinbeats.com</option>
                {brandOptions.brands.map(brand => <option value={brand.id} key={brand.id}>{brand.name} — {brandOptions.domains.filter(d=>d.brand_id===brand.id && d.is_primary).map(d=>brandedHostname(d.name))[0] || "buzzinbeats.com"}</option>)}
              </select>
            </div>
          </div>}
          <div hidden={!editId && mode !== "store"} className="space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="page-description" className="block text-sm font-medium text-slate-700">
                Description (optional)
              </label>
              <span className="text-[10px] text-slate-400">{description.length}/150</span>
            </div>
            <textarea
              id="page-description"
              value={description}
              onChange={(e) => setDescription(e.target.value.slice(0, 150))}
              placeholder="Tell your audience what this page is about..."
              className="h-[42px] min-h-[42px] w-full rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 outline-none transition-all focus:border-primary focus:ring-2 focus:ring-primary"
            />
          </div>
        </div>

        <div className="mt-4">
          {creating && brandStatus && <p role="status">{brandStatus}</p>}
          <div className="mb-2 flex items-center justify-between gap-2">
            <label htmlFor="page-address" className="text-xs font-bold">{creating ? "Public Page Address" : "Permanent URL slug"} <span aria-hidden="true" className="text-primary">*</span></label>
            {creating && <button type="button" aria-expanded={changeAddress} onClick={() => setChangeAddress(!changeAddress)}
              className="flex items-center gap-1 rounded-lg border border-orange-200 px-2 py-1 text-xs font-semibold text-orange-700 dark:text-orange-300">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" className="size-4"><path d="M4 16L17 3l4 4-13 13-5 1zM14 6l4 4"/></svg>{changeAddress ? "Done" : "Change Address"}
            </button>}
          </div>
          {creating && changeAddress && <div className="mb-2 flex flex-wrap items-center gap-2">
            {brandId && eligibleDomains.length>0 && <label>Page domain
              <select className="max-w-full rounded-lg border p-2" value={brandDomain} onChange={event => {setAvailable("");setBrandDomain(event.target.value)}}>
                <option value="">buzzinbeats.com</option>
                {(brandDomain === "primary" || eligibleDomains.some(domain => domain.is_primary)) && <option value="primary">Follow brand’s primary domain</option>}
                {eligibleDomains.map(domain => <option key={domain.name} value={domain.name}>{brandedHostname(domain.name)}</option>)}
              </select>
            </label>}
            <p className="text-xs">Use letters and numbers separated by single hyphens.</p>
          </div>}
          <div className="flex min-h-10 flex-wrap items-stretch overflow-hidden rounded-lg border border-slate-300 focus-within:ring-2 focus-within:ring-primary dark:border-slate-600">
            {creating && <span className="flex w-full items-center break-all min-[520px]:w-auto max-w-full border-r border-orange-200 bg-orange-50 px-3 py-2 font-bold text-orange-900 dark:bg-orange-950 dark:text-orange-100">{addressPrefix}</span>}
            <input id="page-address" className="min-w-0 flex-1 px-3 py-2 outline-none" required
              maxLength={editId ? undefined : 100}
              readOnly={!!editId}
              value={slug}
              onChange={(e) => {
                setSlugTouched(true);
                setAvailable("");
                setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"));
              }}
            />
            {creating && available === slug && slug && <span aria-label="Address available" className="mr-3 self-center font-bold text-green-600">✓</span>}
          </div>
          {creating ? <p className="mt-1 flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" className="size-4"><path d="M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/></svg>The slug becomes permanent once your page is created.</p> :
            <p className="mt-2 break-all rounded-lg bg-orange-50 p-3 font-medium text-orange-900">{previewUrl}</p>}
          {editId && <p className="text-xs text-slate-600">Your permanent QR destination stays valid when your sharing address changes.</p>}
          <p className="text-xs text-slate-600 dark:text-slate-300" aria-live="polite">
            {available === "?"
              ? "We’ll check the address when you create the page."
              : available === "!"
                ? "Address reserved. Choose another slug."
                : available && available === slug
                  ? ""
                  : !editId && slug && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) ? "Checking address…" : ""}
          </p>
        </div>
        {creating && <div className="mt-3 flex items-center gap-3 rounded-xl border border-orange-100 bg-orange-50 p-3 dark:border-orange-900 dark:bg-orange-950/50">
          <QrMark className="size-11 shrink-0 rounded-xl border border-orange-200 p-1.5 text-primary"/>
          <div className="border-l border-orange-200 pl-3">
            <h3 className="font-bold">Permanent QR Code</h3>
            <p className="text-xs text-slate-700 dark:text-slate-200">A QR code will be generated automatically. You can update your links and content anytime without changing the QR code.</p>
          </div>
        </div>}
        {(editId || mode === "direct") && (
          <div className="my-4 flex items-center gap-3 border-y border-slate-100 py-3">
            QR Code
            <button
              className="ml-auto font-bold text-primary"
              onClick={() => {
                setPreviewOpen(true);
                dialog.current?.showModal();
              }}
            >
              Customize
            </button>
          </div>
        )}
        <dialog
          onClose={() => {
            setPreviewOpen(false);
            const saved = applied.current;
            setQrColor(saved.color);
            setLogo(saved.logo);
            setFormat(saved.format);
            setReset(saved.reset);
            const input = document.getElementById(
              "qr-logo",
            ) as HTMLInputElement;
            input.value = "";
          }}
          ref={dialog}
          className="fixed m-auto w-96 max-w-[95vw] rounded-xl p-5 backdrop:bg-black/40"
        >
          <form
            className="grid gap-4 text-sm"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                if (
                  logo &&
                  (logo.type !== "image/png" || logo.size > 2097152)
                ) {
                  window.alert("Use a PNG under 2 MB.");
                  return;
                }
                if (page) {
                  await saveQr(page.id);
                  router.refresh();
                }
                applied.current = {
                  color: qrColor,
                  logo,
                  format,
                  reset: reset,
                };
                dialog.current?.close();
              } catch {
                window.alert("QR settings could not be saved. Please retry.");
              }
            }}
          >
            <h2 className="font-bold">
              {page ? "Customize QR Code" : "Provisional QR preview"}
            </h2>
            <div className="relative mx-auto size-44 [&_svg]:size-full [&>div]:size-full">
              {qrSvg && (
                <Image
                  unoptimized
                  width={176}
                  height={176}
                  className="size-full"
                  alt="QR preview"
                  src={
                    "data:image/svg+xml;charset=utf-8," +
                    encodeURIComponent(qrSvg)
                  }
                />
              )}
              {!logo && page?.qr_logo_path && !reset && (
                <Image
                  unoptimized
                  width={35}
                  height={35}
                  alt="Existing logo"
                  className="absolute left-[40%] top-[40%] size-1/5"
                  src={publicStorageUrl(page.qr_logo_path)!}
                />
              )}
              {logo && logoUrl && (
                <Image
                  unoptimized
                  width={35}
                  height={35}
                  alt="Logo"
                  className="absolute left-[40%] top-[40%] size-1/5"
                  src={logoUrl}
                />
              )}
            </div>
            <p className="text-xs text-slate-500">
              Light colors print in black for scan contrast.
            </p>
            <label>
              QR accent color{" "}
              <input
                type="color"
                value={qrColor}
                onChange={(e) => setQrColor(e.target.value)}
              />
            </label>
            <label>
              Center logo (PNG, up to 2 MB){" "}
              <input
                id="qr-logo"
                type="file"
                accept="image/png"
                onChange={(e) => {
                  setReset(false);
                  setLogo(e.target.files?.[0]);
                }}
              />
            </label>
            <label>
              Download format{" "}
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value)}
              >
                <option value="png">PNG</option>
                <option value="svg">SVG</option>
              </select>
            </label>
            <button
              type="button"
              onClick={() => {
                const input = document.getElementById(
                  "qr-logo",
                ) as HTMLInputElement;
                input.value = "";
                setLogo(undefined);
                setReset(true);
                setFormat("png");
                setQrColor("#000000");
              }}
            >
              Reset to Default
            </button>
            <button className="rounded-lg bg-primary p-3 font-bold text-white">
              Apply Customization
            </button>
            {page && (
              <a
                className="text-center font-bold text-primary"
                href={`/api/pages/${page.id}/qr-code?format=${format}`}
              >
                Download saved QR ({format.toUpperCase()})
              </a>
            )}
            <button type="button" onClick={() => dialog.current?.close()}>
              Close
            </button>
          </form>
        </dialog>
        {!editId && slug && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) && (
          <p className="mb-2 text-xs text-red-600">
            Use letters and numbers separated by single hyphens.
          </p>
        )}
        {!editId && <div className="my-4 border-t border-slate-200 pt-3 dark:border-slate-700">
          <h2 className="mb-2 flex items-center gap-2 font-extrabold"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" className="size-5 text-primary"><path d="M12 8a4 4 0 1 0 .01 0M10 2h4l1 3 3 1 3-1 2 4-3 2v3l2 2-2 4-3-1-2 1-1 3h-4l-1-3-3-1-3 1-2-4 2-2v-3L1 9l2-4 3 1 3-1z"/></svg>Creation Preferences</h2>
          <div className="grid gap-2 text-xs font-medium min-[480px]:grid-cols-2">
            {hasBrands && <label className="flex min-h-8 items-center gap-2"><input className="size-4 accent-orange-600" type="checkbox" checked={rememberBrand} onChange={e=>setRememberBrand(e.target.checked)}/>Remember this brand for future pages</label>}
            <label className="flex min-h-8 items-center gap-2">
              <input type="checkbox" className="size-4 accent-orange-600" checked={remember} onChange={event => setRemember(event.target.checked)} />
              Remember this page type ({mode === "direct" ? "Direct Link" : mode === "store" ? "Quick Store" : "Landing Page"})
            </label>
          </div>
        </div>}
        <button
          disabled={
            saving ||
            (!editId && mode !== "store" && !!brandStatus) ||
            (!editId && !mode) ||
            (!editId && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) ||
            !slug ||
            (!editId &&
              (!username || (available !== slug && available !== "?")))
          }
          onClick={handleSave}
          className="min-h-11 w-full rounded-lg bg-primary py-2 font-bold text-white disabled:cursor-not-allowed"
        >
          {saving
            ? "Saving…"
            : page
              ? "Save Changes"
              : mode === "direct"
                ? "Create link & download QR"
                : "Continue to Editor →"}
        </button>
        {page && (
          <div className="mt-4 flex justify-between">
            <DeletePageButton pageId={page.id} title={page.title} />
            <a href={`/dashboard/pages/${page.id}`}>Manage Content</a>
          </div>
        )}
      </section>
    </div>
  );
}
