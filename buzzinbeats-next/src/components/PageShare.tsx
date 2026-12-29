"use client";
import { useRef, useState } from "react";
import { FiShare2 } from "react-icons/fi";

export default function PageShare({
  title,
  url,
}: {
  title: string;
  url: string | null;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [message, setMessage] = useState("");
  async function share() {
    if (!url) return;
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }
    setMessage("");
    dialog.current?.showModal();
  }
  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setMessage("Link copied");
    } catch {
      dialog.current?.querySelector("input")?.select();
      setMessage("Select and copy the link above");
    }
  }
  const encoded = encodeURIComponent(url ?? "");
  return (
    <>
      <button
        type="button"
        className="lp-share"
        disabled={!url}
        onClick={share}
      >
        <FiShare2 aria-hidden />
        Share this page
      </button>
      {url && (
        <dialog ref={dialog} aria-label="Share this page" className="lp-dialog">
          <strong>Share this page</strong>
          <input
            aria-label="Published page URL"
            readOnly
            value={url}
            onFocus={(e) => e.target.select()}
          />
          <button type="button" onClick={copy}>
            Copy Link
          </button>
          <span role="status">{message}</span>
          <nav>
            <a
              href={
                "https://wa.me/?text=" + encodeURIComponent(title + " " + url)
              }
            >
              WhatsApp
            </a>
            <a href={"https://www.facebook.com/sharer/sharer.php?u=" + encoded}>
              Facebook
            </a>
            <a
              href={
                "mailto:?subject=" +
                encodeURIComponent(title) +
                "&body=" +
                encoded
              }
            >
              Email
            </a>
          </nav>
          <button type="button" onClick={() => dialog.current?.close()}>
            Close
          </button>
        </dialog>
      )}
    </>
  );
}
