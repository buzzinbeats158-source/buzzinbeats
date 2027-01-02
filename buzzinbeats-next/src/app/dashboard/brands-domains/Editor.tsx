"use client";
import BrandCategory from "./BrandCategory";
import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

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
import BrandNav, { brandSections } from "./BrandNav";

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
  active: start = "profile",
  domain,
}: {
  otherNames?:string[];
  active?: string;
  domain?: string;
  initial: Brand & { uid: number; accountPhoto?: string | null };
  previewTemplate: import("@/lib/templates").Template;
  save: (
    b: Brand,
    images: FormData,
  ) => Promise<{ error?: string; brand?: Brand }>;
}) {
  const router = useRouter();
  const website = useRef<HTMLDialogElement>(null);
  const [active, setActive] = useState(start);
  const [previousStart, setPreviousStart] = useState(start);
  if (previousStart !== start) {
    setPreviousStart(start);
    setActive(start);
  }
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
      className: "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-normal text-slate-900 transition focus:border-orange-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-orange-100",
      value: String(b[k] ?? ""),
      maxLength: k === "bio" ? 4000 : 200,
      onChange: (e: { target: { value: string } }) =>
        patch({ [k]: e.target.value }),
    };
    return (
      <label className="grid min-w-0 gap-1">
        <span className="flex justify-between font-semibold">{title}
          {(k === "tagline" || k === "bio") && <small className="font-normal text-slate-500">{props.value.length} / {props.maxLength}</small>}
        </span>
        {type === "textarea" ? (
          <textarea {...props} rows={3} />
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
          brandLayout
          name={k}
          label={label}
          aspectRatio={k === "cover" ? 3 : 1}
          outputWidth={k === "cover" ? 1200 : k === "logo" ? 480 : 96}
          shape={k === "logo" ? "circle" : "square"}
          sizeClassName={k === "cover" ? "w-full h-36" : k === "logo" ? "size-28" : "size-14"}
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
      return true;
    } catch (e) {
      notify(e instanceof Error ? e.message : "Save failed");
      return false;
    } finally {
      loading(false);
    }
  }
  function selectTab(id: string) {
    if (busy || id === active) return;
    const url = new URL(location.href);
    url.searchParams.set("tab", id);
    history.replaceState(null, "", url);
    setActive(id);
  }
  async function move(offset: number) {
    const index = brandSections.findIndex((section) => section.id === active);
    const next = Math.max(0, Math.min(brandSections.length - 1, index + offset));
    if (!(await submit())) return;
    if (next !== index) selectTab(brandSections[next].id);
  }
  const storefront = (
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
  );
  return (
    <div className="@container text-slate-900">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="grid items-start gap-5 text-sm @min-[740px]:grid-cols-[minmax(0,1fr)_320px]"
      >
        <header className="col-span-full flex flex-wrap items-center gap-4 rounded-2xl border border-orange-100 bg-gradient-to-r from-white via-white to-orange-50/70 px-4 py-2 shadow-sm">
          <div className="mr-auto min-w-0 break-words">
            <h2 className="font-semibold">{b.name}</h2>
            <p>{b.category} {domain}</p>

          </div>
          <label className="flex cursor-pointer items-center gap-3 font-semibold">
            <span className={b.enabled ? "rounded-full bg-green-100 px-3 py-1 text-green-800" : "text-slate-500"}>{b.enabled ? "Branding active" : "Branding off"}</span>
            <input aria-label="Enable brand profile" disabled={busy} type="checkbox" role="switch" className="h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-slate-300 p-[3px] transition-colors before:block before:size-[18px] before:rounded-full before:bg-white before:shadow before:transition-transform checked:bg-orange-600 checked:before:translate-x-5 focus-visible:outline-2 focus-visible:outline-violet-600" checked={b.enabled} onChange={e => patch({ enabled: e.target.checked })} />
          </label>
          <span role="status" aria-live="polite" className="sr-only">{busy ? "Saving…" : status || (dirty ? "Unsaved changes" : "Saved")}</span>
        </header>
        <div className="grid min-w-0 gap-4">
          <BrandNav active={active} select={selectTab} />
        <fieldset disabled={busy} className="grid min-w-0 items-start gap-4">
          <div className="grid min-w-0 gap-4 [&_details]:rounded-2xl [&_details]:border [&_details]:border-slate-200 [&_details]:bg-white [&_details]:p-5 [&_details]:shadow-sm [&_details]:transition-shadow [&_details[open]]:shadow-md [&_summary]:flex [&_summary]:min-h-11 [&_summary]:list-none [&_summary]:cursor-pointer [&_summary]:items-center [&_summary]:font-bold [&_summary]:text-base [&_summary]:before:mr-1 [&_summary]:before:text-orange-500 [&_summary]:before:content-['＋'] [&_details[open]_summary]:before:content-['−'] [&_input]:max-w-full [&_textarea]:min-h-24 [&_textarea]:resize-y [&_select]:mt-2 [&_select]:min-h-11 [&_select]:rounded-xl [&_select]:border [&_select]:border-slate-200 [&_select]:bg-slate-50 [&_select]:px-3 [&_select]:focus:border-orange-400 [&_select]:focus:outline-none [&_select]:focus:ring-4 [&_select]:focus:ring-orange-100">
          {active === "profile" && <section className="min-w-0 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <div className="mb-5 flex items-center gap-3">
              <span className="material-symbols-outlined rounded-full bg-orange-50 p-2 text-orange-600">person</span>
              <div><h2 className="text-base font-bold">Public Profile (Brand Identity)</h2>
              <p className="text-slate-600">This information appears on your storefront and public pages.</p></div>
            </div>
            <div className="grid min-w-0 gap-3">
              <div className="relative mb-11">
                {pic("cover", "Cover")}
                <div className="absolute -bottom-10 left-6">{pic("logo", "Logo")}</div>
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
              <div className="grid items-end gap-4 @min-[860px]:grid-cols-2">
                <div><h3 className="mb-2 font-bold">Favicon <span className="font-normal">(Browser icon)</span></h3>
                  {pic("favicon", "Favicon")}
                </div>
                <div className="min-w-0 rounded-xl bg-orange-50 p-3 text-xs font-semibold">Browser Preview
                  <div className="mt-2 flex items-center gap-2 rounded-lg bg-stone-200 p-1 shadow-sm">
                    <span className="text-orange-500">● <span className="text-yellow-500">●</span> <span className="text-green-600">●</span></span>
                    <div className="flex min-w-0 flex-1 items-center gap-2 rounded-t-lg bg-white px-2 py-1">
                      {b.favicon && <img alt="" width={18} height={18} src={b.favicon} />}
                      <span className="mr-auto truncate">{b.name}</span>×
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>}
          {active === "contact" && <details open>
            <summary className="flex items-center gap-3"><span className="material-symbols-outlined rounded-full bg-violet-100 p-2 text-violet-800">call</span>Contact Information</summary>
            <div className="grid gap-4 mt-5">
              {field("email", "Public email", "email")}
              {field("phone", "Public phone with country code", "tel")}
              {field("whatsapp", "WhatsApp with country code", "tel")}
              {field("website", "Website")}
              {field("address", "Business address", "textarea")}
              {field("hours", "Business hours", "textarea")}
              {field("maps", "Google Maps link")}
            </div>
          </details>}
          {active === "social" && <section className="min-w-0 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-3 border-b border-stone-200 pb-4">
              <span className="material-symbols-outlined rounded-xl bg-orange-100 p-2 text-orange-600">share</span>
              <div><h2 className="text-base font-bold">Social Media Profiles</h2>
              <p className="text-slate-600">Add and manage your social media links. Visibility controls which profiles appear on your storefront.</p></div>
            </div>
            {!b.social.length && (
              <p className="py-4">No social profiles yet.</p>
            )}
            {b.social.map((s, i) => {
              function update(v: Partial<typeof s>) {
                patch({
                  social: b.social.map((t) => (t === s ? { ...t, ...v } : t)),
                });
              }
              let href = "";
              if (s.url.trim()) {
                try {
                  href = normalize(s.url, s.platform);
                } catch {
                  // Incomplete links stay editable until validation on save.
                }
              }
              return (
                <div
                  className="grid grid-cols-[1fr_auto_auto] items-center gap-2 border-b border-stone-200 py-2.5 @min-[850px]:grid-cols-[150px_minmax(0,1fr)_auto_auto]"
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
                  <div className="flex items-center gap-2 font-semibold">
                    <span className="material-symbols-outlined cursor-grab text-slate-500">drag_indicator</span>
                    <span className="grid size-7 shrink-0 place-items-center rounded-lg text-xl text-white" style={{background: s.platform === "instagram" ? "linear-gradient(35deg,#ffb300,#e60060,#6943dc)" : SOCIAL_PLATFORMS[s.platform]?.color || "#334155"}}>
                      <SocialIcon platform={s.platform} fallback={socialLinkIcon(s)} />
                    </span>
                    {socialLinkLabel(s)}
                  </div>
                  <div className="relative col-span-full row-start-2 grid min-w-0 gap-1 @min-[850px]:col-span-1 @min-[850px]:row-auto">
                  {s.platform === "custom" && (
                    <input
                      placeholder="Link name"
                      value={s.label ?? ""}
                      onChange={(e) => update({ label: e.target.value })}
                    />
                  )}
                  <input
                    className="w-full min-w-0 border border-stone-300 p-2 pr-9 rounded-lg focus:outline-orange-500"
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
                  {href && <a href={href} target="_blank" rel="noopener noreferrer" aria-label={"Open " + socialLinkLabel(s)} className="material-symbols-outlined absolute bottom-2 right-2 text-slate-600">open_in_new</a>}
                  </div>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input type="checkbox" role="switch" aria-label={"Show " + socialLinkLabel(s)} checked={s.is_enabled}
                      onChange={e => update({is_enabled:e.target.checked})}
                      className="h-5 w-9 cursor-pointer appearance-none rounded-full bg-slate-300 p-0.5 before:block before:size-4 before:rounded-full before:bg-white checked:bg-orange-500 checked:before:translate-x-4" />
                    Show
                  </label>
                  <div className="flex items-center">
                    <div className="sr-only focus-within:not-sr-only focus-within:absolute focus-within:z-10 focus-within:flex focus-within:gap-3 focus-within:bg-white focus-within:p-2">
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
                    </div>
                    <button
                      type="button"
                      aria-label={"Remove " + socialLinkLabel(s)}
                      onClick={() =>
                        patch({ social: b.social.filter((t) => t !== s) })
                      }
                    >
                      <span className="material-symbols-outlined p-1 text-red-600">delete</span>
                    </button>
                  </div>
                </div>
              );
            })}
            <button
              type="button"
              className="mt-4 rounded-xl bg-orange-600 px-4 py-3 font-bold text-white hover:bg-orange-700"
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
              className="m-auto w-[390px] max-w-[94vw] p-4 rounded-2xl shadow-xl backdrop:bg-black/30"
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
              <h3 className="my-3 font-bold">Select Platform</h3>
              <div className="grid gap-2 grid-cols-3 sm:grid-cols-4">
                {Object.entries(SOCIAL_PLATFORMS)
                  .filter(([k, v]) =>
                    (k + v.label).toLowerCase().includes(query.toLowerCase()),
                  )
                  .map(([platform, v]) => (
                    <button
                      type="button"
                      key={platform}
                      className="flex flex-col items-center gap-2 rounded-lg border border-stone-200 py-2 text-xs hover:bg-orange-50"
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
          </section>}
          {active === "appearance" && <details open>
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
          </details>}

          {active === "visibility" && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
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
          </section>}
          </div>
        </fieldset>
      <footer className="min-w-0 flex flex-wrap items-center justify-end gap-3 rounded-2xl border border-orange-100 bg-white p-3 shadow-sm">
        <span className="mr-auto px-2 text-sm text-slate-600" aria-live="polite">{busy ? "Saving…" : status || (dirty ? "Changes save when you continue" : "All changes saved")}</span>
        <button type="button" disabled={busy} onClick={async () => { if (await submit()) router.push("/dashboard/domains"); }} className="inline-flex min-h-11 items-center rounded-xl border border-orange-300 px-4 text-sm font-bold text-orange-800 hover:bg-orange-50 focus-visible:outline-2 focus-visible:outline-orange-600 disabled:opacity-50">Get Domain</button>
        <button type="button" disabled={busy} onClick={() => { if (active === "profile") { edit(saved); notify(""); } else void move(-1); }} className="min-h-11 rounded-xl border border-orange-300 px-5 text-sm font-bold text-slate-800 disabled:opacity-40">{active === "profile" ? "Discard" : "Previous"}</button>
        <button type="button" disabled={busy} onClick={() => void (move(1))} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-gradient-to-r from-orange-600 to-orange-500 px-5 text-sm font-bold text-white shadow-sm disabled:opacity-50">{active === "profile" ? "Save Changes →" : "Next →"}</button>
      </footer>
        </div>
      <aside
        id="preview"
        className="@min-[740px]:sticky top-4 min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-900 pb-3">
          {b.favicon && (
            <img width={18} height={18} alt="Favicon preview" src={b.favicon} />
          )}
          <strong>Live Preview – Storefront</strong>
          <div role="group" aria-label="Preview device" className="ml-auto flex rounded-xl bg-slate-100 p-1">
            {(["Mobile", "Website"] as const).map(device => (
              <button
                key={device}
                type="button"
                title={device}
                aria-label={device + " preview"}
                aria-haspopup={device === "Website" ? "dialog" : undefined}
                onClick={() => device === "Website" ? website.current?.showModal() : website.current?.close()}
                className="grid size-10 place-items-center rounded-lg text-slate-600 hover:bg-orange-50 focus-visible:outline-orange-600 first:bg-white first:text-orange-700 first:shadow-sm"
              >
                <span aria-hidden="true" className="material-symbols-outlined">{device === "Website" ? "desktop_windows" : "smartphone"}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="mx-auto h-[min(70dvh,620px)] min-h-96 max-w-[340px] overflow-hidden rounded-[36px] border-[7px] border-slate-900 bg-white shadow-lg">
          <div tabIndex={0} role="region" aria-label="Mobile storefront preview"
            className="h-full overflow-y-auto overscroll-contain rounded-[29px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-orange-600">
            {storefront}

          </div>
        </div>
        <p className="mt-2 text-center text-xs text-slate-600">
          {!b.enabled && "Brand profile is off. "}Sample products and links
        </p>
        <dialog ref={website} aria-label="Website preview"
          className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-white p-0 text-slate-900 open:flex open:flex-col backdrop:bg-slate-900/60">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-4 py-2">
            <button type="button" onClick={() => website.current?.close()}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-orange-200 px-3 font-bold text-orange-800 hover:bg-orange-50 focus-visible:outline-orange-600">
              <span aria-hidden="true" className="material-symbols-outlined">arrow_back</span>
              Back to editor
            </button>
            <strong>Website preview</strong>
          </div>
          <div className="min-h-0 flex-1 overflow-auto overscroll-contain" tabIndex={0} role="region" aria-label="Desktop storefront">
            <div className="min-w-[960px]">{storefront}</div>
          </div>
        </dialog>
      </aside>

      </form>
    </div>
  );
}
