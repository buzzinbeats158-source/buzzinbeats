"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import "./quick-editor.css";

export const quickSections = {
  profile: ["person", "Profile & Branding", "Profile"],
  content: ["view_list", "Content", "Content"],
  templates: ["dashboard", "Templates", "Templates"],
  settings: ["settings", "Page Settings", "Settings"],
  share: ["qr_code_2", "QR & Sharing", "Share"],
} as const;

export type QuickSection = keyof typeof quickSections;

export function QuickIcon({ name }: { name: string }) {
  return <span className="material-symbols-outlined qe-glyph" aria-hidden="true">{name}</span>;
}

export function QuickDialog({ title, close, children }: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    const viewport = window.visualViewport;
    function position() {
      if (!element || !viewport) return;
      element.style.setProperty("--qe-viewport", viewport.height + "px");
      element.style.setProperty("--qe-keyboard", Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) + "px");
    }
    position();
    viewport?.addEventListener("resize", position);
    viewport?.addEventListener("scroll", position);
    return () => {
      viewport?.removeEventListener("resize", position);
      viewport?.removeEventListener("scroll", position);
      element.close();
    };
  }, []);
  return <dialog ref={dialog} aria-label={title} className="qe-dialog" onCancel={(event) => {
    event.preventDefault();
    event.stopPropagation();
    close();
  }}>
    <header><h2>{title}</h2><button type="button" className="qe-icon" aria-label="Close" onClick={close}><QuickIcon name="close" /></button></header>
    <div className="qe-dialog-body">{children}</div>
  </dialog>;
}

const mobileQuery = "(max-width: 960px)";
function subscribeToViewport(callback: () => void) {
  const query = matchMedia(mobileQuery);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}
function isMobileViewport() {
  return matchMedia(mobileQuery).matches;
}
function desktopOnServer() {
  return false;
}

export default function QuickEditorShell({ toolbar, section, navigate, mobileOpen, close, preview, canvas, panel, count, editorForm, editorFormTitle, closeEditorForm }: {
  toolbar: ReactNode;
  section: QuickSection;
  navigate: (section: QuickSection) => void;
  mobileOpen: boolean;
  close: () => void;
  preview: boolean;
  canvas: ReactNode;
  panel: ReactNode;

  count: number;
  editorForm?: ReactNode;
  editorFormTitle?: string;
  closeEditorForm: () => void;
}) {
  const mobile = useSyncExternalStore(subscribeToViewport, isMobileViewport, desktopOnServer);
  const [width, setWidth] = useState(100 / 3);
  const resize = (percent: number) => setWidth(Math.max(25, Math.min(55, percent)));
  function navigation(mobile: boolean) {
    return (Object.keys(quickSections) as QuickSection[]).map((id) => {
      const [icon, name, shortName] = quickSections[id];
      return <button key={id} type="button" aria-pressed={section === id && (!mobile || mobileOpen)} onClick={() => navigate(id)}>
        <QuickIcon name={icon} /><span>{mobile ? shortName : name}</span>
        {id === "content" && count > 0 && !mobile && <small>{count}</small>}
      </button>;
    });
  }

  return <div className="qe" data-preview={preview}>
    <header className="qe-toolbar">{toolbar}</header>
    <div className="qe-workspace" style={{ "--panel-width": width + "vw" } as React.CSSProperties}>
      {!preview && <nav className="qe-sidebar" aria-label="Editor sections">
        <div>{navigation(false)}</div>

      </nav>}
      <section className="qe-canvas" aria-label="Live landing page preview">{canvas}</section>
      {!preview && !mobile && <button className="qe-divider" aria-label="Resize editor panel"
        title="Drag or use left and right arrow keys to resize"
        onPointerDown={event => event.currentTarget.setPointerCapture(event.pointerId)}
        onPointerMove={event => {
          if (event.currentTarget.hasPointerCapture(event.pointerId))
            resize(100 * (1 - event.clientX / window.innerWidth));
        }}
        onKeyDown={event => {
          if (event.key === "ArrowLeft") resize(width + 2);
          if (event.key === "ArrowRight") resize(width - 2);
        }}>↔</button>}
      {!preview && !mobile && <aside className="qe-inspector" aria-label={editorFormTitle ?? quickSections[section][1]}>
        {editorForm ? <>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="!mb-0">{editorFormTitle}</h2>
            <button type="button" className="qe-icon" aria-label="Close" onClick={closeEditorForm}><QuickIcon name="close" /></button>
          </div>
          {editorForm}
        </> : <><h2>{quickSections[section][1]}</h2>{panel}</>}
      </aside>}
    </div>
    {!preview && <nav className="qe-bottom" aria-label="Mobile editor sections">{navigation(true)}</nav>}
    {!preview && mobile && mobileOpen && <QuickDialog title={quickSections[section][1]} close={close}>
      {panel}
      <button type="button" className="qe-primary mt-4 w-full" onClick={close}>Done</button>
    </QuickDialog>}
    {!preview && mobile && editorForm && <QuickDialog title={editorFormTitle ?? "Edit content"} close={closeEditorForm}>
      {editorForm}
    </QuickDialog>}
  </div>;
}
