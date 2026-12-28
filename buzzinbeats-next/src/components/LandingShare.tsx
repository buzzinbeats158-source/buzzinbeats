"use client";

import { useState } from "react";

export default function LandingShare({ title, url }: { title: string; url?: string | null }) {
  const [message, setMessage] = useState("");
  const [manual, setManual] = useState("");

  async function share(native: boolean) {
    if (url === null) return;
    // Only public pages omit the URL. Never copy query parameters or editor paths.
    const link = url ?? location.origin + location.pathname;
    setManual("");
    setMessage("");
    if (native && navigator.share) {
      try {
        await navigator.share({ title, url: link });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(link);
      setMessage("Link copied");
    } catch {
      setManual(link);
      setMessage("Select and copy the link below");
    }
  }

  return (
    <div className="landing-share" role="group" aria-label="Share this page">
      <button type="button" disabled={url === null} onClick={() => share(true)}>
        <span className="material-symbols-outlined" aria-hidden="true">share</span>Share
      </button>
      <button type="button" disabled={url === null} onClick={() => share(false)}>
        <span className="material-symbols-outlined" aria-hidden="true">link</span>Copy link
      </button>
      <span role="status">{url === null ? "Available after publishing" : message}</span>
      {manual && <input aria-label="Page link" readOnly value={manual} onFocus={event => event.target.select()} />}
    </div>
  );
}
