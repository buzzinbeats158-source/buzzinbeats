"use client";

import { useState } from "react";
import { importByAsin } from "@/lib/data/asin";

export default function AsinImportForm({
  pageId,
  freezeLegacy,
  done,
}: {
  pageId: number;
  freezeLegacy: () => Promise<void>;
  done: () => void;
}) {
  const [asin, setAsin] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [preview, setPreview] =
    useState<Awaited<ReturnType<typeof importByAsin>>["product"]>();
  return (
    <form
      className="grid gap-4 py-4 text-sm"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setMessage("");
        try {
          if (preview) await freezeLegacy();
          const result = await importByAsin(pageId, asin, !!preview);
          if (result.saved) {
            if (result.warning) {
              setMessage(result.warning);
              setPreview(undefined);
              setAsin("");
            } else done();
          } else {
            setMessage(result.error ?? "");
            setPreview(result.product);
          }
        } catch {
          setMessage("Check your page and product limits before retrying.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        Amazon India ASIN
        <input
          required
          disabled={busy}
          className="mt-2 block w-full rounded-xl border p-3"
          placeholder="B0CHX1W1XY"
          maxLength={10}
          pattern="[A-Za-z0-9]{10}"
          value={asin}
          onChange={(e) => {
            setAsin(e.target.value.toUpperCase());
            setPreview(undefined);
            setMessage("");
          }}
        />
      </label>
      {preview && (
        <div className="space-y-2">
          <img src={preview.image} alt="" width={110} />
          <strong>{preview.title}</strong>
          <p className="whitespace-pre-line">{preview.description}</p>
          <p className="break-all">{preview.link}</p>
          {!new URL(preview.link).searchParams.has("tag") && (
            <p>This link has no affiliate tag. You can edit it after saving.</p>
          )}
        </div>
      )}
      <button
        disabled={busy || !asin}
        className="rounded-xl bg-primary p-3 font-bold text-white disabled:opacity-50"
      >
        {busy ? "Working…" : preview ? "Confirm and add" : "Fetch product"}
      </button>
      <p role="status">{message}</p>
    </form>
  );
}
