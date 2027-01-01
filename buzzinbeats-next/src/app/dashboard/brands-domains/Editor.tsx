"use client";
import BrandCategory from "./BrandCategory";
import { useState, useEffect } from "react";

import { TemplateDemo } from "@/components/TemplateDemo";
import {
  keys,
  elements,
  validate,
  eligible,
  normalize,
  type Brand,
} from "@/lib/brand";
import {
  SOCIAL_PLATFORMS,
  socialLinkIcon,
  socialLinkLabel,
} from "@/lib/public-page/social-platforms";

import ImageCropField from "@/components/ImageCropField";
import SocialIcon from "@/components/SocialIcon";

const visibilityIcons = {
  logo: "person", cover: "image", name: "text_fields", category: "sell",
  tagline: "format_quote", bio: "notes", social: "share", contact: "call",
  address: "location_on", hours: "schedule",
};

export default function Editor({
  initial,
  previewTemplate,
  otherNames=[],
  save,
}: {
  otherNames?:string[];
  initial: Brand & { uid: number; accountPhoto?: string | null };
  previewTemplate: import("@/lib/templates").Template;
  save: (
    b: Brand,
    images: FormData,
  ) => Promise<{ error?: string; brand?: Brand }>;
}) {
  const [b, edit] = useState<Brand>(initial),
    [saved, commit] = useState<Brand>(initial);
  const [status, notify] = useState(""),
    [busy, loading] = useState(false),
    [query, search] = useState("");
  const dirty = JSON.stringify(b) !== JSON.stringify(saved);
  useEffect(() => {
    if (!dirty) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
    }
    function guard(e: MouseEvent){
      if(e.target instanceof Element && e.target.closest("a[href]:not([target])") &&
         !window.confirm("Discard unsaved branding changes?")){
        e.preventDefault();
        e.stopPropagation();
      }
    }
    document.addEventListener("click",guard,true);
    window.addEventListener("beforeunload", warn);
    return () => {
      document.removeEventListener("click",guard,true);
      window.removeEventListener("beforeunload", warn);
    };
  }, [dirty]);
  function patch(v: Partial<Brand>) {
    edit({ ...b, ...v });
    notify("");
  }
  function field(k: keyof Brand, title: string, type = "text") {
    if (type === "color") {
      const color = String(b[k] || "#000000");
      return (
        <div className="grid min-w-0 gap-1">
          {title}
          <span className="flex items-center gap-3 rounded-xl border border-slate-200 p-2">
            <input aria-label={title} type="color" className="h-10 min-w-0 flex-1 cursor-pointer rounded-lg p-0" style={{ backgroundColor: color }} value={color} onChange={e => patch({ [k]: e.target.value })} />
            <span className="font-mono uppercase">{b[k] ? color : "Default"}</span>
          </span>
          <button type="button" disabled={!b.primary} className="justify-self-start font-semibold text-violet-700 disabled:text-slate-400" onClick={() => patch({ primary: "" })}>Use theme color</button>
        </div>
      );
    }
    const props = {
      className: "w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-3 font-normal text-slate-900 transition focus:border-orange-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-orange-100",
      value: String(b[k] ?? ""),
      maxLength: k === "bio" ? 4000 : 200,
      onChange: (e: { target: { value: string } }) =>
        patch({ [k]: e.target.value }),
    };
    return (
      <label className="grid min-w-0 gap-1">
        {title}
        {type === "textarea" ? (
          <textarea {...props} />
        ) : (
          <input
            {...props}
            type={type}
            
          />
        )}
      </label>
    );
  }
  function pic(k: "logo" | "cover" | "favicon", label: string) {
    return (
      <div className="min-w-0">
        <ImageCropField
          key={k + ":" + saved.revision}
          name={k}
          label={label}
          aspectRatio={k === "cover" ? 3 : 1}
          outputWidth={k === "cover" ? 1200 : k === "logo" ? 480 : 96}
          shape={k === "logo" ? "circle" : "square"}
          sizeClassName={k === "cover" ? "w-full aspect-[3/1]" : k === "logo" ? "size-20" : "size-12"}
          existingImageUrl={b[k]}
          onApply={(url) => patch({ [k]: url })}
        />
      </div>
    );
  }
  async function submit() {
    loading(true);
    try {
      if(b.name!==saved.name&&otherNames.some(n=>n.trim().toLowerCase()===b.name?.trim().toLowerCase()))
        throw Error("A brand with this name already exists. Please choose a different name.");
      const data = validate(structuredClone(b));
      const images = new FormData();
      for (const k of ["logo", "cover", "favicon"] as const) {
        const url = data[k];
        if (!url?.startsWith("data:")) continue;
        images.set(k, await (await fetch(url)).blob(), k + ".webp");
        data[k] = "";
      }
      const result = await save(data, images);
      if (!result.brand) throw Error(result.error);
      edit(result.brand);
      commit(result.brand);
      notify("Changes saved");
    } catch (e) {
      notify(e instanceof Error ? e.message : "Save failed");
    } finally {
      loading(false);
    }
  }
  return (
    <div className="@container text-slate-900">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="grid items-start gap-5 text-sm @min-[740px]:grid-cols-[minmax(0,1fr)_320px]"
      >
        <header className="col-span-full flex flex-wrap items-center gap-4 rounded-2xl border border-orange-100 bg-gradient-to-r from-white via-white to-orange-50/70 px-5 py-5 shadow-sm @min-[740px]:px-7">
          <div className="mr-auto min-w-[220px]">
            <p className="mb-1 text-xs font-bold uppercase tracking-[0.16em] text-orange-600">Brand workspace</p>
            <h1 className="text-2xl font-extrabold tracking-tight">Edit Branding</h1>
            <p className="mt-1 text-slate-600">Manage your brand identity across your landing pages.</p>
          </div>
          <label className="flex cursor-pointer items-center gap-3 font-semibold">
            <span className={b.enabled ? "rounded-full bg-green-100 px-3 py-1 text-green-800" : "text-slate-500"}>{b.enabled ? "Branding active" : "Branding off"}</span>
            <input aria-label="Enable brand profile" disabled={busy} type="checkbox" role="switch" className="h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-slate-300 p-[3px] transition-colors before:block before:size-[18px] before:rounded-full before:bg-white before:shadow before:transition-transform checked:bg-violet-700 checked:before:translate-x-5 focus-visible:outline-2 focus-visible:outline-violet-600" checked={b.enabled} onChange={e => patch({ enabled: e.target.checked })} />
          </label>
          <div className="flex flex-wrap gap-3 items-center text-xs">
            <span role="status" aria-live="polite" className="text-slate-500">
              {busy
                ? "Saving…"
                : status || (dirty ? "Unsaved changes" : "Saved")}
            </span>
            <button
              disabled={!dirty}
              className="ml-auto min-h-11 rounded-xl bg-gradient-to-r from-orange-600 to-orange-500 px-5 py-3 text-sm font-bold text-white shadow-md shadow-orange-500/20 transition hover:-translate-y-0.5 hover:shadow-lg disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0"
            >
              Save Changes
            </button>
            {!dirty && (
              <button
                type="button"
                onClick={() => {
                  const back = new URLSearchParams(location.search).get("back");
                  location.assign(
                    back?.match(/^\/dashboard\/pages\/\d+$/)
                      ? back
                      : "/dashboard/pages",
                  );
                }}
              >
                Return to pages
              </button>
            )}
          </div>
        </header>
        <fieldset disabled={busy} className="grid min-w-0 items-start gap-4">
          <div className="grid min-w-0 gap-4 [&_details]:rounded-2xl [&_details]:border [&_details]:border-slate-200 [&_details]:bg-white [&_details]:p-5 [&_details]:shadow-sm [&_details]:transition-shadow [&_details[open]]:shadow-md [&_summary]:flex [&_summary]:min-h-11 [&_summary]:list-none [&_summary]:cursor-pointer [&_summary]:items-center [&_summary]:font-bold [&_summary]:text-base [&_summary]:before:mr-1 [&_summary]:before:text-orange-500 [&_summary]:before:content-['＋'] [&_details[open]_summary]:before:content-['−'] [&_input]:max-w-full [&_textarea]:min-h-24 [&_textarea]:resize-y [&_select]:mt-2 [&_select]:min-h-11 [&_select]:rounded-xl [&_select]:border [&_select]:border-slate-200 [&_select]:bg-slate-50 [&_select]:px-3 [&_select]:focus:border-orange-400 [&_select]:focus:outline-none [&_select]:focus:ring-4 [&_select]:focus:ring-orange-100">
          <details open>
            <summary className="flex items-center gap-3"><span className="material-symbols-outlined rounded-full bg-violet-100 p-2 text-violet-800">person</span>Profile Identity</summary>
            <div className="grid gap-4 mt-5">
              <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-start gap-3">
                {pic("logo", "Profile Logo")}
                {pic("cover", "Cover Image")}
              </div>
              {initial.accountPhoto && initial.accountPhoto !== b.logo && (
                <button
                  type="button"
                  className="justify-self-start rounded-xl border border-violet-300 bg-violet-50 px-3 py-2 font-semibold text-violet-800 hover:bg-violet-100"
                  onClick={() => patch({ logo: initial.accountPhoto! })}
                >
                  Use account photo as public logo
                </button>
              )}
              <div className="grid grid-cols-1 gap-3 @min-[560px]:grid-cols-2">
              {field("name", "Brand / Display Name")}
              <BrandCategory value={b.category ?? ""} onChange={(category) => patch({ category })} />
              </div>
              
              {field("tagline", "Tagline")}
              {field("bio", "Bio / About", "textarea")}
              <div className="text-sm text-slate-500">
                Public username · @{b.username}
              </div>
              {pic("favicon", "Favicon")}
            </div>
          </details>
          <details>
            <summary className="flex items-center gap-3"><span className="material-symbols-outlined rounded-full bg-violet-100 p-2 text-violet-800">call</span>Social &amp; Contact Information</summary>
            <div className="grid gap-4 mt-5">
              {field("email", "Public email", "email")}
              {field("phone", "Public phone with country code", "tel")}
              {field("whatsapp", "WhatsApp with country code", "tel")}
              {field("website", "Website")}
              {field("address", "Business address", "textarea")}
              {field("hours", "Business hours", "textarea")}
              {field("maps", "Google Maps link")}
            </div>
          </details>
          <details>
            <summary className="flex items-center gap-3"><span className="material-symbols-outlined rounded-full bg-violet-100 p-2 text-violet-800">share</span>Social Media Profiles</summary>
            {!b.social.length && (
              <p className="py-4">No social profiles yet.</p>
            )}
            {b.social.map((s, i) => {
              function update(v: Partial<typeof s>) {
                patch({
                  social: b.social.map((t) => (t === s ? { ...t, ...v } : t)),
                });
              }
              return (
                <div
                  className="grid gap-2 border-b py-4"
                  key={s.id}
                  draggable
                  onDragStart={(e) =>
                    e.dataTransfer.setData(
                      "application/x-profile-index",
                      String(i),
                    )
                  }
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (
                      !e.dataTransfer.types.includes(
                        "application/x-profile-index",
                      )
                    )
                      return;
                    const rows = b.social.slice();
                    rows.splice(
                      i,
                      0,
                      ...rows.splice(
                        +e.dataTransfer.getData("application/x-profile-index"),
                        1,
                      ),
                    );
                    patch({ social: rows });
                  }}
                >
                  <label className="flex gap-2 items-center">
                    <span className="material-symbols-outlined">
                      <SocialIcon platform={s.platform} fallback={socialLinkIcon(s)} />
                    </span>
                    {socialLinkLabel(s)}
                    <input
                      className="ml-auto"
                      type="checkbox"
                      checked={s.is_enabled}
                      onChange={(e) => update({ is_enabled: e.target.checked })}
                    />
                  </label>
                  {s.platform === "custom" && (
                    <input
                      placeholder="Link name"
                      value={s.label ?? ""}
                      onChange={(e) => update({ label: e.target.value })}
                    />
                  )}
                  <input
                    className="border p-2 rounded-lg"
                    aria-label={socialLinkLabel(s)}
                    placeholder={
                      ["website", "custom", "discord"].includes(s.platform)
                        ? "https://example.com/profile"
                        : s.platform === "whatsapp"
                          ? "International phone or URL"
                          : "Username or profile URL"
                    }
                    value={s.url}
                    onChange={(e) => update({ url: e.target.value })}
                  />
                  <div className="flex flex-wrap gap-4">
                    <button
                      type="button"
                      disabled={!i}
                      onClick={() => {
                        const rows = b.social.slice();
                        rows.splice(i - 1, 0, ...rows.splice(i, 1));
                        patch({ social: rows });
                      }}
                    >
                      Move up
                    </button>
                    <button
                      type="button"
                      disabled={i === b.social.length - 1}
                      onClick={() => {
                        const rows = b.social.slice();
                        rows.splice(i + 1, 0, ...rows.splice(i, 1));
                        patch({ social: rows });
                      }}
                    >
                      Move down
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        patch({ social: b.social.filter((t) => t !== s) })
                      }
                    >
                      Remove
                    </button>
                  </div>
                </div>
              );
            })}
            <button
              type="button"
              className="text-orange-600 py-3"
              onClick={() => {
                search("");
                document
                  .querySelector<HTMLDialogElement>("#networks")
                  ?.showModal();
              }}
            >
              + Add Social Profile
            </button>
            <dialog
              id="networks"
              className="m-auto p-6 rounded-2xl backdrop:bg-black/40"
            >
              <button
                type="button"
                onClick={() =>
                  document
                    .querySelector<HTMLDialogElement>("#networks")
                    ?.close()
                }
              >
                Close
              </button>
              <input
                className="border rounded-lg p-2 m-2"
                placeholder="Search platforms"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              <div className="grid gap-3 grid-cols-2">
                {Object.entries(SOCIAL_PLATFORMS)
                  .filter(([k, v]) =>
                    (k + v.label).toLowerCase().includes(query.toLowerCase()),
                  )
                  .map(([platform, v]) => (
                    <button
                      type="button"
                      key={platform}
                      className="flex items-center gap-2"
                      onClick={(e) => {
                        patch({
                          social: [
                            ...b.social,
                            {
                              id: -Date.now(),
                              platform,
                              label: null,
                              url: "",
                              icon: null,
                              is_enabled: true,
                            },
                          ],
                        });
                        e.currentTarget.closest("dialog")?.close();
                      }}
                    >
                      <span
                        style={{ color: v.color }}
                        className="material-symbols-outlined"
                      >
                        <SocialIcon platform={platform} fallback={v.icon} />
                      </span>
                      {v.label}
                    </button>
                  ))}
              </div>
            </dialog>
          </details>
          <details>
            <summary className="flex items-center gap-3"><span className="material-symbols-outlined rounded-full bg-violet-100 p-2 text-violet-800">palette</span>Brand Appearance</summary>
            <div className="grid gap-4 mt-4">
              {field("primary", "Primary color (brand name only)", "color")}

              {(["font", "shape"] as const).map((k) => (
                <label key={k}>
                  {k === "font" ? "Preferred font" : "Logo shape"}{" "}
                  <select
                    value={b[k]}
                    onChange={(e) => patch({ [k]: e.target.value })}
                  >
                    {(k === "font"
                      ? ["inherit", "Arial", "Georgia", "Verdana", "monospace"]
                      : ["Circle", "Rounded", "Square"]
                    ).map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </details>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-base font-bold"><span className="material-symbols-outlined text-violet-700">visibility</span>Public Visibility (Default)</h2>
            <p className="my-4">
              Choose which details can appear on your landing pages.
            </p>
            {keys.map((k) => (
              <label className="flex cursor-pointer items-center justify-between gap-2 border-t border-slate-100 py-2.5 font-medium" key={k}>
                <input
                  type="checkbox" role="switch" className="h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-slate-300 p-[3px] transition-colors before:block before:size-[18px] before:rounded-full before:bg-white before:shadow before:transition-transform checked:bg-green-600 checked:before:translate-x-5 focus-visible:outline-2 focus-visible:outline-violet-600"
                  checked={!b.hidden.includes(k)}
                  onChange={(e) =>
                    patch({
                      hidden: e.target.checked
                        ? b.hidden.filter((x) => x !== k)
                        : [...b.hidden, k],
                    })
                  }
                />{" "}
                <span className="order-first flex items-center gap-2"><span className="material-symbols-outlined rounded-full bg-slate-100 p-1 text-base">{visibilityIcons[k]}</span>{elements[k]}</span>
              </label>
            ))}
          </section>
          </div>
        </fieldset>
      <aside
        id="preview"
        className="@min-[740px]:sticky top-4 min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <div className="flex items-center gap-2 text-base text-slate-900 pb-3">
          {b.favicon && (
            <img width={18} height={18} alt="Favicon preview" src={b.favicon} />
          )}
          <span className="material-symbols-outlined text-violet-700">smartphone</span>
          <strong>Live Preview – Storefront</strong>
        </div>
        <div className="mx-auto h-[min(70dvh,620px)] min-h-96 max-w-[340px] overflow-y-auto overscroll-contain rounded-[36px] border-[7px] border-slate-900 bg-white shadow-lg" tabIndex={0} aria-label="Storefront preview with sample products">
          <TemplateDemo
            id={previewTemplate}
            brand={eligible({
              ...b,
              social: b.social.map((s) => {
                try {
                  return { ...s, url: normalize(s.url, s.platform) };
                } catch {
                  return { ...s, url: "" };
                }
              }),
            })}
          />
        </div>
        <p className="mt-2 text-center text-xs text-slate-600">
          {!b.enabled && "Brand profile is off. "}Sample products and links
        </p>
      </aside>
      </form>
    </div>
  );
}
