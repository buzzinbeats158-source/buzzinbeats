"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { QuickDialog } from "./QuickEditorShell";

export default function QuickSharing({ pageId, url, published, color, hasLogo, canCustomize }: {
  pageId: number;
  url: string;
  published: boolean;
  color?: string | null;
  hasLogo?: boolean;
  canCustomize: boolean;
}) {
  const router = useRouter();
  const [customize, setCustomize] = useState(false);
  const [savedColor, setSavedColor] = useState(color || "#000000");
  const [savedLogo, setSavedLogo] = useState(!!hasLogo);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [draftColor, setDraftColor] = useState(savedColor);
  const [svg, setSvg] = useState("");
  const [resetQr, setResetQr] = useState(false);
  const [pendingLogo, setPendingLogo] = useState<File>();
  const [previewLogo, setPreviewLogo] = useState("");
  useEffect(() => {
    if (!pendingLogo) return;
    const src = URL.createObjectURL(pendingLogo);
    const frame = requestAnimationFrame(() => setPreviewLogo(src));
    return () => { cancelAnimationFrame(frame); URL.revokeObjectURL(src); };
  }, [pendingLogo]);
  useEffect(() => {
    if (!customize) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/pages/qr-preview", {
          method: "POST", headers: { "Content-Type": "application/json" },
          signal: controller.signal, body: JSON.stringify({ url, color: resetQr ? "#000000" : draftColor }),
        });
        if (!response.ok) return;
        const data = await response.json();
        if (!controller.signal.aborted && typeof data.svg === "string") setSvg(data.svg);
      } catch { /* The saved QR remains available if the preview service is unreachable. */ }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [customize, draftColor, resetQr, url]);
  const qr = `/api/pages/${pageId}/qr-code`;
  return <div className="qe-fields">
    <label>Permanent page URL<input readOnly value={url} onFocus={e => e.currentTarget.select()} /></label>
    {!published && <p className="text-slate-600">Publish this page to make the address accessible to visitors.</p>}
    <button className="qe-button border border-slate-200" onClick={async () => {
      try { await navigator.clipboard.writeText(url); setMessage("Link copied."); }
      catch { setMessage("Select the page URL to copy it."); }
    }}>Copy Link</button>
    <p role="status" className="empty:hidden">{message}</p>
    <Image unoptimized width={180} height={180} src={qr + "?v=" + version} alt="Page QR code" className="mx-auto" />
    <a className="qe-primary" href={qr}>Download QR Code</a>
    <a className="qe-button border border-slate-200" href={qr + "?format=svg"}>Download SVG</a>
    {canCustomize && <button className="qe-button border border-slate-200" onClick={() => {
      setMessage("");
      setDraftColor(savedColor);
      setResetQr(false);
      setSvg("");
      setPendingLogo(undefined);
      setPreviewLogo("");
      setCustomize(true);
    }}>Customize QR Code</button>}
    {published && <div className="flex flex-wrap gap-3">
      <a href={"https://wa.me/?text=" + encodeURIComponent(url)} target="_blank" rel="noopener noreferrer">WhatsApp</a>
      <a href={"https://www.facebook.com/sharer/sharer.php?u=" + encodeURIComponent(url)} target="_blank" rel="noopener noreferrer">Facebook</a>
      <a href={url} target="_blank" rel="noopener noreferrer">View page</a>
    </div>}
    {customize && <QuickDialog title="Customize QR Code" close={() => { if (!busy) setCustomize(false); }}>
      <form className="qe-fields" onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        const form = new FormData(event.currentTarget);
        const file = form.get("qr_logo");
        const upload = file instanceof File && file.size > 0;
        if (!upload) form.delete("qr_logo");
        const reset = form.has("reset");
        if (reset) {
          form.delete("qr_logo");
          form.set("qr_color", "#000000");
        }
        setBusy(true);
        try {
          const response = await fetch(`/api/pages/${pageId}/qr-settings`, { method: "POST", body: form });
          if (!response.ok) throw new Error();
          setSavedColor(String(form.get("qr_color")));
          setSavedLogo(!reset && (upload || savedLogo));
          setVersion(v => v + 1);
          setCustomize(false);
          router.refresh();
          setMessage("QR settings saved.");
        } catch {
          setMessage("QR settings could not be saved. Check the image and retry.");
        } finally { setBusy(false); }
      }}>
        <div className="relative mx-auto w-fit">
          <Image unoptimized width={160} height={160} alt="QR customization preview"
            src={svg && (draftColor !== savedColor || resetQr || pendingLogo) ? "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg) : qr + "?v=" + version} />
          {!resetQr && pendingLogo && previewLogo && <Image unoptimized width={32} height={32} alt="" src={previewLogo}
            className="absolute left-[40%] top-[40%] size-1/5 object-contain" />}
        </div>
        <label>QR accent colour<input name="qr_color" type="color" value={draftColor} onChange={event => setDraftColor(event.target.value)} /></label>
        <label>{savedLogo ? "Replace centre logo" : "Centre logo"} (PNG, up to 2 MB)
          <input name="qr_logo" type="file" accept="image/png" onChange={event => setPendingLogo(event.target.files?.[0])} />
        </label>
        <label className="flex gap-2"><input name="reset" value="1" type="checkbox" checked={resetQr}
          onChange={event => setResetQr(event.target.checked)} /> Restore default colour and remove logo</label>
        <p role="status">{message}</p>
        <button className="qe-primary" disabled={busy}>{busy ? "Saving…" : "Apply Customization"}</button>
      </form>
    </QuickDialog>}
  </div>;
}
