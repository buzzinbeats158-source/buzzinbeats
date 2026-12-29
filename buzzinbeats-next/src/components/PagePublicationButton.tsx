"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { togglePublishAction } from "@/lib/data/pages";

export default function PagePublicationButton({ pageId, isPublished, pageTitle, onChange }: { pageId: number; isPublished: boolean; pageTitle?: string; onChange?: (value: boolean) => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function togglePublication() {
    setError(null);
    startTransition(async () => {
      try {
        await togglePublishAction(pageId, !isPublished);
        onChange?.(!isPublished);
        router.refresh();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Could not change publication. Please try again.");
      }
    });
  }

  return (
    <div>
      <button
        type="button"
        role="switch"
        aria-checked={isPublished}
        aria-label={pageTitle === undefined ? "Page publication" : `Publish ${pageTitle}`}
        onClick={togglePublication}
        disabled={pending}
        className={pageTitle !== undefined ? "flex items-center gap-2 text-sm font-semibold disabled:opacity-50" : `flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors disabled:opacity-50 ${isPublished ? "border-green-200 bg-green-50 text-green-700 hover:bg-green-100" : "border-orange-200 bg-orange-50 text-orange-700 hover:bg-orange-100"}`}
      >
        {pageTitle !== undefined ? (
          <>
            <span aria-hidden="true" className={`relative h-5 w-9 rounded-full ${isPublished ? "bg-green-600" : "bg-slate-400"}`}>
              <span className={`absolute left-0.5 top-0.5 size-4 rounded-full bg-white shadow transition-transform ${isPublished ? "translate-x-4" : ""}`} />
            </span>
            <span className={isPublished ? "text-green-700" : "text-slate-500"}>
              {pending ? "Saving…" : isPublished ? "Published" : "Draft"}
            </span>
          </>
        ) : (
          <>
            <span aria-hidden="true" className="material-symbols-outlined text-sm">
              {isPublished ? "draft" : "publish"}
            </span>
            {pending ? "Saving…" : isPublished ? "Published · Move to Draft" : "Draft · Publish Page"}
          </>
        )}
      </button>
      {error && <p role="alert" className="mt-2 text-xs text-red-600">{error}</p>}
    </div>
  );
}
