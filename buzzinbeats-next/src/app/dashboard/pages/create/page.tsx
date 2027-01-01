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
  const brandPreview = brandDomain;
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
  if (!loaded)
    return (
      <div className="mx-auto max-w-2xl py-12 text-center text-slate-400">
        Loading...
      </div>
    );

  return (
    <div
      className={
        editId || mode === "store"
          ? "mx-auto max-w-2xl"
          : "mx-auto max-w-3xl rounded-3xl bg-gradient-to-br from-indigo-50 via-white to-orange-50 p-3 sm:p-6"
      }
    >
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {isEditMode ? "Edit Page Identity" : "Create New"}
          </h1>
          <p className="text-slate-500">
            {isEditMode
              ? "Update your page details and settings."
              : "Choose how your QR code should open for your audience."}
          </p>
        </div>
      </div>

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

      {!editId && (
        <section className="mb-4 space-y-4">
          {mode && (
            <fieldset className="grid gap-3 md:grid-cols-2">
              <legend className="sr-only">Page type</legend>
              {(mode === "store"
                ? [
                    [
                      "store",
                      "storefront",
                      "Quick Store",
                      "Showcase products, downloads, services and courses.",
                    ],
                  ]
                : [
                    [
                      "direct",
                      "link",
                      "Direct Link",
                      "Send people straight to a single target page (YouTube, Amazon, website, etc.).",
                    ],
                    [
                      "links",
                      "layers",
                      "Landing Page",
                      "Open a branded page to showcase multiple products, affiliate links and other links.",
                    ],
                  ]
              ).map(([value, icon, name, description]) => (
                <label
                  key={value}
                  className={`relative flex min-w-0 cursor-pointer flex-col gap-1 overflow-hidden rounded-2xl border p-3 shadow-sm transition hover:shadow-lg has-checked:border-orange-600 has-checked:ring-1 has-checked:ring-orange-600 has-focus-visible:outline-2 has-focus-visible:outline-orange-600 ${value === "direct" ? "border-indigo-200 bg-blue-50/80" : "border-orange-200 bg-orange-50/90"}`}
                >
                  <input
                    className="peer sr-only"
                    type="radio"
                    name="method"
                    checked={mode === value && !studio}
                    onChange={() => {
                      setStudio(false);
                      setMode(value);
                    }}
                  />
                  <span
                    className="absolute right-4 top-4 grid size-7 place-items-center rounded-full border-2 border-slate-300 text-transparent peer-checked:border-orange-600 peer-checked:bg-orange-600 peer-checked:text-white"
                    aria-hidden
                  >
                    ✓
                  </span>
                  <span className="flex gap-3 pr-8">
                    {value === "store" ? (
                      <span className="material-symbols-outlined">{icon}</span>
                    ) : (
                      <Image
                        alt=""
                        width={40}
                        height={40}
                        className="size-10 shrink-0"
                        src={
                          value === "direct"
                            ? "/template-demo/chain.webp"
                            : "/template-demo/layers.webp"
                        }
                      />
                    )}
                    <span>
                      <strong className="block text-xl tracking-tight text-slate-950">
                        {name}
                      </strong>
                      <span className="block text-[13px] leading-4 text-slate-600">
                        {description}
                      </span>
                    </span>
                  </span>
                  {value !== "store" && (
                    <Image
                      alt=""
                      width={value === "direct" ? 453 : 473}
                      height={value === "direct" ? 315 : 356}
                      src={
                        value === "direct"
                          ? "/template-demo/direct.webp"
                          : "/template-demo/landing.webp"
                      }
                      className="mx-auto mt-auto w-full max-w-[320px] rounded-xl"
                    />
                  )}
                </label>
              ))}
              {ready && (
                <label className="flex min-h-11 items-center gap-2 text-sm md:col-span-2">
                  <input
                    type="radio"
                    name="method"
                    checked={studio}
                    onChange={() => {
                      setStudio(true);
                      if (mode === "direct") setMode("links");
                    }}
                  />
                  {mode === "store" ? "AI Store" : "AI Showcase"}
                </label>
              )}
            </fieldset>
          )}
          {mode === "direct" && (
            <label className="block font-bold">
              Destination URL
              <input
                className="mt-2 w-full rounded-lg border p-3 font-normal"
                type="url"
                maxLength={4096}
                placeholder="Paste the full destination URL"
                value={destination}
                onChange={(event) => {
                  const value = event.target.value;
                  setDestination(value);
                  const normalized = normalizeDestination(value);
                  if (!title && normalized) {
                    const name = new URL(normalized).hostname.slice(0, 50);
                    setTitle(name);
                    if (!slugTouched)
                      setSlug(
                        (slugify(name) || "link") +
                          "-" +
                          crypto.randomUUID().slice(0, 6),
                      );
                  }
                }}
              />
              <span className="mt-1 block text-xs font-normal text-slate-500">
                Long Amazon links are okay. Paste the full URL (up to 4,096
                characters).
              </span>
            </label>
          )}
        </section>
      )}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className={editId ? "grid gap-4 md:grid-cols-2" : "grid gap-4"}>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="page-name"
                className="block text-sm font-medium text-slate-700"
              >
                {editId
                  ? "Page name"
                  : mode === "direct"
                    ? "Link name"
                    : mode === "store"
                      ? "Store heading"
                      : "Page title"}
              </label>
              <span className="text-[10px] text-slate-400">
                {title.length}/50
              </span>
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
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 outline-none transition-all focus:border-primary focus:ring-2 focus:ring-primary"
            />
          </div>
          <div hidden={!editId && mode !== "store"} className="space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="page-description"
                className="block text-sm font-medium text-slate-700"
              >
                Description (optional)
              </label>
              <span className="text-[10px] text-slate-400">
                {description.length}/150
              </span>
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

        <div className="mt-4 text-sm">
          <label>
            Permanent URL slug
            <input
              className="mt-1 w-full rounded-lg border border-slate-200 p-2"
              maxLength={editId ? undefined : 100}
              readOnly={!!editId}
              value={slug}
              onChange={(e) => {
                setSlugTouched(true);
                setAvailable("");
                setSlug(
                  e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"),
                );
              }}
            />
          </label>
          {!editId && mode !== "store" && brandStatus && (
            <p role="status">{brandStatus}</p>
          )}
          {mode !== "store" && !editId && brandOptions.brands.length > 0 && (
            <div className="my-3 flex flex-wrap gap-3">
              <label>
                Brand
                <select
                  className="ml-2 rounded-lg border p-2"
                  value={brandId}
                  onChange={(event) => {
                    setAvailable("");
                    setBrandId(event.target.value);
                    setBrandDomain("");
                  }}
                >
                  {brandOptions.brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Page Address
                <select
                  className="ml-2 rounded-lg border p-2"
                  value={brandDomain}
                  onChange={(event) => {
                    setAvailable("");
                    setBrandDomain(event.target.value);
                  }}
                >
                  <option value="">Free BuzzinBeats address</option>
                  {eligibleDomains.map((d) => (
                    <option key={d.name} value={d.name}>
                      {brandedHostname(d.name)}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                disabled={saving}
                className="font-semibold text-primary"
                onClick={() =>
                  leaveFor("/dashboard/brands/" + brandId + "?tab=profile")
                }
              >
                Customize Brand
              </button>
              <button
                type="button"
                disabled={saving}
                className="font-semibold text-primary"
                onClick={() =>
                  leaveFor("/dashboard/domains?acquire=1&brand=" + brandId)
                }
              >
                Get New Domain
              </button>
              {draftId && (
                <button
                  type="button"
                  onClick={async () => {
                    if (
                      confirm("Discard this page draft?") &&
                      (await fetch(draftUrl(draftId), { method: "DELETE" })).ok
                    )
                      location.replace("/dashboard/pages/create");
                  }}
                >
                  Discard draft
                </button>
              )}
            </div>
          )}
          <p className="break-all rounded-lg bg-orange-50 p-3 font-medium text-orange-900">
            {mode !== "store" && !editId && brandPreview
              ? brandedHostname(brandPreview) + "/" + (slug || "...")
              : previewUrl}
          </p>

          <p className="text-xs text-slate-600">
            {editId
              ? "Your permanent QR destination stays valid when your sharing address changes."
              : "The QR preview is provisional. Your download uses a permanent QR destination after the page is created."}
          </p>
          <p className="mt-1 text-sm text-slate-600" aria-live="polite">
            {available === "?"
              ? "We’ll check the address when you create the page."
              : available === "!"
                ? "Address reserved. Choose another slug."
                : available && available === slug
                  ? "Address available"
                  : !editId && slug && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)
                    ? "Checking address…"
                    : ""}
          </p>
        </div>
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
        {!editId && (
          <label className="my-3 flex min-h-11 items-center gap-3 text-sm font-medium">
            <input
              type="checkbox"
              className="size-4 accent-orange-600"
              checked={remember}
              onChange={(event) => setRemember(event.target.checked)}
            />
            Remember this page type
          </label>
        )}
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
          className="min-h-12 w-full rounded-xl bg-[#FF6500] p-3 font-bold text-[#241308] disabled:opacity-50"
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
