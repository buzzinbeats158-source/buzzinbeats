"use client";

import { useState, useCallback } from "react";
import { createPortal } from "react-dom";

// Give responsive sections the same viewport and inherited styles as the public route.
export default function PreviewViewport({
  children,
}: {
  children: React.ReactNode;
}) {
  const [body, setBody] = useState<HTMLElement | null>(null);

  const prepare = useCallback((frame: HTMLIFrameElement | null) => {
    if (!frame) return;
    const target = frame.contentDocument;
    if (!target) return;
    target.documentElement.className = document.documentElement.className;
    target.documentElement.lang = document.documentElement.lang;
    target.body.className = document.body.className;
    const styles = document.querySelectorAll('style, link[rel="stylesheet"]');
    target.head.replaceChildren(
      ...Array.from(styles, (style) => style.cloneNode(true)),
    );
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
