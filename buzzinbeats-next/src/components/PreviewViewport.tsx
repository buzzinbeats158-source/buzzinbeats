"use client";

import { useState, useCallback, useRef } from "react";
import { createPortal } from "react-dom";

// Give responsive sections the same viewport and inherited styles as the public route.
export default function PreviewViewport({
  children,
}: {
  children: React.ReactNode;
}) {
  const [body, setBody] = useState<HTMLElement | null>(null);
  const stylesObserver = useRef<MutationObserver | null>(null);

  const prepare = useCallback((frame: HTMLIFrameElement | null) => {
    stylesObserver.current?.disconnect();
    stylesObserver.current = null;
    if (!frame) return;
    const target = frame.contentDocument;
    if (!target) return;
    target.documentElement.className = document.documentElement.className;
    target.documentElement.lang = document.documentElement.lang;
    target.body.className = document.body.className;
    const syncStyles = () => {
      const styles = document.querySelectorAll('style, link[rel="stylesheet"]');
      const base = target.createElement("base");
      base.href = document.baseURI;
      target.head.replaceChildren(base, ...Array.from(styles, (style) => style.cloneNode(true)));
    };
    syncStyles();
    stylesObserver.current = new MutationObserver(syncStyles);
    stylesObserver.current.observe(document.head, { childList: true, subtree: true, attributes: true, characterData: true });
    setBody(target.body);
  }, []);

  return (
    <>
      <iframe
        title="Page preview"
        className="block h-full w-full border-0"
        ref={prepare}
      />
      {body && createPortal(children, body)}
    </>
  );
}
