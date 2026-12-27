"use client";
import { qrFilename } from "@/lib/qr-filename";
import Image from "next/image";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { publicStorageUrl } from "@/lib/storage";
import { publicPageUrl } from "@/lib/public-page-url";
import DeletePageButton from "@/components/DeletePageButton";

type PageRecord = {
  id: number;
  title: string;
  description: string | null;
  slug: string;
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
  const withScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(input) ? input : `https://${input}`;
  try {
    const url = new URL(withScheme);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.href.length > 4096) return "";
    return url.href;
  } catch {
    return "";
  }
}

export default function CreatePageScreen() {
  const [studio,setStudio]=useState(false);
  const [ready,setReady]=useState(false);
  const [mode, setMode] = useState("");
  const [destination, setDestination] = useState("");
  const [remember, setRemember] = useState(false);
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams.get("edit");

  const [page, setPage] = useState<PageRecord | null>(null);
  const [loaded, setLoaded] = useState(!editId);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(!!editId);
  const [qrColor, setQrColor] = useState("#000000");
  const [qrSvg, setQrSvg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const reserved = useRef(false);
  const [alert, setAlert] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const origin = process.env.NEXT_PUBLIC_SITE_URL || "https://buzzinbeats.com";
  const [username, setUsername] = useState("");
  const applied = useRef<{ color: string; logo?: File; reset: boolean; format: string }>({
    color: "#000000",
    reset: false,
    format: "png",
  });
  const dialog = useRef<HTMLDialogElement>(null);
  const [logo, setLogo] = useState<File>();
  const [format, setFormat] = useState("png");
  const [previewOpen, setPreviewOpen] = useState(false);
  const openedFromEditor = useRef(false);
  const [available, setAvailable] = useState("");
  useEffect(() => {
    if (editId || !slug) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/pages?slug=" + encodeURIComponent(slug), { signal: controller.signal });
        if (!response.ok) throw new Error("Availability check unavailable");
        const result = await response.json();
        if (!controller.signal.aborted) setAvailable(result.available ? slug : "!");
      } catch {
        if (!controller.signal.aborted) setAvailable("?");
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [slug, editId]);
  const previewTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isEditMode = !!page;
  const urlUsername = page?.public_username ?? username;

  useEffect(() => {
    fetch("/api/me")
      .then((r) => r.json())
      .then((d) => {
        setUsername(d.name ?? "");
        setReady(d.studio===true);
        const purpose = d.workspace === "store" ? "store" : "links";
        setMode(current => current || purpose);
      }).catch(() => setMode("links"));
  }, []);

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

  const previewUrl = urlUsername
    ? publicPageUrl({ public_username: urlUsername, slug: slug || "..." }, origin).replace(/^https?:\/\//, "")
    : "Loading your page address...";

  useEffect(() => {
    if (!previewOpen || !origin || !urlUsername) return;
    const controller = new AbortController();
    if (previewTimeout.current) clearTimeout(previewTimeout.current);
    previewTimeout.current = setTimeout(() => {
      const fullUrl = publicPageUrl({ public_username: urlUsername, slug: slug || "..." }, origin);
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
  }, [slug, qrColor, origin, urlUsername, previewOpen]);

  async function handleSave() {
    if (reserved.current || saving) return;
    if (!editId && !mode) return;
    const normalizedDestination = normalizeDestination(destination);
    if (mode === "direct" && !editId) {
      if (!normalizedDestination) {
        setAlert({type:"error",message:"Enter a valid HTTP or HTTPS address under 4,096 characters."});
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
    setSaving(true);
    setAlert(null);

    const formData = new FormData();
    formData.set("mode", mode);
    formData.set("destination", normalizedDestination || destination);
    if (remember) formData.set("remember","yes");
    formData.set("title", title);
    formData.set("description", description);
    formData.set("slug", slug);

    const url = isEditMode ? `/api/pages/${page!.id}` : "/api/pages";
    const method = isEditMode ? "PUT" : "POST";

    try {
      const res = await fetch(url, { method, body: formData });
      const data = await res.json();
      if (!data.success) throw new Error(data.message || "Something went wrong");

      if (!isEditMode) {
        reserved.current = true;
        if (mode !== "direct") {
          window.location.replace(data.redirect_url+(studio?"?studio=1":""));
          return;
        }
        try {
          if (qrColor !== "#000000" || logo) await saveQr(data.page_id);
          const response = await fetch(`/api/pages/${data.page_id}/qr-code?format=${format}`);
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
      setAlert({ type: "error", message: e instanceof Error ? e.message : "Something went wrong" });
    } finally {
      if (!reserved.current) setSaving(false);
    }
  }

  async function saveQr(id: number) {
    const body = new FormData();
    body.set("qr_color", qrColor);
    if (logo) body.set("qr_logo", logo);
    else if (reset.current) body.set("reset", "1");
    const response = await fetch(`/api/pages/${id}/qr-settings`, { method: "POST", body });
    if (!response.ok) throw new Error("Could not save QR settings.");
  }
  const reset = useRef(false);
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
    if (loaded && editId && searchParams.get("qr") && !openedFromEditor.current) {
      const frame = requestAnimationFrame(() => {
        openedFromEditor.current = true;
        setPreviewOpen(true);
        dialog.current?.showModal();
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [loaded, editId, searchParams]);
  if (!loaded) return <div className="mx-auto max-w-2xl py-12 text-center text-slate-400">Loading...</div>;

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{isEditMode ? "Edit Page Identity" : "Create New"}</h1>
          <p className="text-slate-500">
            {isEditMode ? "Update your page details and settings." : "Choose what you want to share."}
          </p>
        </div>
      </div>

      {alert && (
        <div
          className={`mb-6 flex items-center gap-2 rounded-xl border p-4 ${
            alert.type === "success" ? "border-green-100 bg-green-50 text-green-600" : "border-red-100 bg-red-50 text-red-600"
          }`}
        >
          <span className="material-symbols-outlined">{alert.type === "success" ? "check_circle" : "error"}</span>
          {alert.message}
        </div>
      )}

      {!editId && <section className="mb-4 space-y-4 rounded-xl border border-orange-100 bg-white p-5">
        {mode && <fieldset className="space-y-2">
          {mode !== "store" && <label className="block"><input type="radio" name="method" checked={mode === "direct"} onChange={() => {setStudio(false);setMode("direct")}}/> Direct Redirect · Send visitors straight to a URL</label>}
          <label className="block"><input type="radio" name="method" checked={mode !== "direct" && !studio} onChange={() => {setStudio(false);setMode(mode === "store" ? "store" : "links")}}/>
            {mode === "store" ? " Quick Store · Products, downloads, services and courses" : " Landing Page · Add external products and affiliate links"}</label>
          {ready && <label className="block text-slate-500"><input type="radio" name="method" checked={studio} onChange={()=>{setStudio(true);if(mode==="direct")setMode("links")}}/> {mode === "store" ? "AI Store" : "AI Showcase"} · Design a draft</label>}
        </fieldset>}
        <label className="block text-sm"><input type="checkbox" checked={remember} onChange={event => setRemember(event.target.checked)}/> Remember this as my default choice</label>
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
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-6">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="page-name" className="block text-sm font-medium text-slate-700">
                {editId ? "Page name" : mode === "direct" ? "Link name" : mode === "store" ? "Store heading" : "Page heading"}
              </label>
              <span className="text-[10px] text-slate-400">{title.length}/50</span>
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
              placeholder="e.g. Summer Tour 2024"
              required
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 outline-none transition-all focus:border-primary focus:ring-2 focus:ring-primary"
            />
          </div>
          <div hidden={!editId && mode === "direct"} className="space-y-2">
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
                setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"));
              }}
            />
          </label>
          <p className="break-all text-primary">{previewUrl}</p>
          <p className="text-xs text-slate-600">
            This address cannot change after creation, even if you rename your account.
          </p>
          <p aria-live="polite">
            {available === "?"
              ? "We’ll check the address when you create the page."
              : available === "!"
                ? "Address reserved. Choose another slug."
                : available && available === slug
                  ? "Address available"
                  : ""}
          </p>
        </div>
        {(editId || mode === "direct") && <div className="my-4 flex items-center gap-3 border-y border-slate-100 py-3">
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
        </div>}
        <dialog
          onClose={() => {
            setPreviewOpen(false);
            const saved = applied.current;
            setQrColor(saved.color);
            setLogo(saved.logo);
            setFormat(saved.format);
            reset.current = saved.reset;
            const input = document.getElementById("qr-logo") as HTMLInputElement;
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
                if (logo && (logo.type !== "image/png" || logo.size > 2097152)) {
                  window.alert("Use a PNG under 2 MB.");
                  return;
                }
                if (page) {
                  await saveQr(page.id);
                  router.refresh();
                }
                applied.current = { color: qrColor, logo, format, reset: reset.current };
                dialog.current?.close();
              } catch {
                window.alert("QR settings could not be saved. Please retry.");
              }
            }}
          >
            <h2 className="font-bold">{page ? "Customize QR Code" : "Provisional QR preview"}</h2>
            <div className="relative mx-auto size-44 [&_svg]:size-full [&>div]:size-full">
              {qrSvg && (
                <Image
                  unoptimized
                  width={176}
                  height={176}
                  className="size-full"
                  alt="QR preview"
                  src={"data:image/svg+xml;charset=utf-8," + encodeURIComponent(qrSvg)}
                />
              )}
              {!logo && page?.qr_logo_path && !reset.current && (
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
            <p className="text-xs text-slate-500">Light colors print in black for scan contrast.</p>
            <label>
              QR accent color <input type="color" value={qrColor} onChange={(e) => setQrColor(e.target.value)} />
            </label>
            <label>
              Center logo (PNG, up to 2 MB){" "}
              <input
                id="qr-logo"
                type="file"
                accept="image/png"
                onChange={(e) => {
                  reset.current = false;
                  setLogo(e.target.files?.[0]);
                }}
              />
            </label>
            <label>
              Download format{" "}
              <select value={format} onChange={(e) => setFormat(e.target.value)}>
                <option value="png">PNG</option>
                <option value="svg">SVG</option>
              </select>
            </label>
            <button
              type="button"
              onClick={() => {
                const input = document.getElementById("qr-logo") as HTMLInputElement;
                input.value = "";
                setLogo(undefined);
                reset.current = true;
                setFormat("png");
                setQrColor("#000000");
              }}
            >
              Reset to Default
            </button>
            <button className="rounded-lg bg-primary p-3 font-bold text-white">Apply Customization</button>
            {page && (
              <a className="text-center font-bold text-primary" href={`/api/pages/${page.id}/qr-code?format=${format}`}>
                Download saved QR ({format.toUpperCase()})
              </a>
            )}
            <button type="button" onClick={() => dialog.current?.close()}>
              Close
            </button>
          </form>
        </dialog>
        {!editId && slug && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) && (
          <p className="mb-2 text-xs text-red-600">Use letters and numbers separated by single hyphens.</p>
        )}
        <button
          disabled={saving || (!editId && !mode) || (!editId && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) || !slug || (!editId && available === "!")}
          onClick={handleSave}
          className="w-full rounded-lg bg-primary p-3 font-bold text-white disabled:opacity-60"
        >
          {saving ? "Saving…" : page ? "Save Changes" : mode === "direct" ? "Create link & download QR" : "Create draft"}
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
