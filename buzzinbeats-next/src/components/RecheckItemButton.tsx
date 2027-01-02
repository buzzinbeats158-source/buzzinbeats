"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { checkRedirect } from "@/app/dashboard/links-products/actions";
import { recheck } from "@/lib/data/master-links";

export default function RecheckItemButton({ kind, id }: { kind: "products" | "direct" | "external"; id: number }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [message, setMessage] = useState("");
  return <span className="flex items-center gap-2"><button type="button" disabled={busy} onClick={() => start(async () => {
    try {
      const queued = kind === "products" ? await recheck(id) : await checkRedirect(id);
      setMessage(queued ? "Check queued." : "No check was queued.");
      router.refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not queue a link check."); }
  })} className="inline-flex items-center gap-1 rounded-lg border border-orange-300 px-3 py-2 text-xs font-bold text-orange-800 hover:bg-orange-50 disabled:opacity-50"><span className="material-symbols-outlined text-base">refresh</span>{busy ? "Checking…" : "Recheck Link"}</button>{message && <span role="status" className="text-xs text-slate-500">{message}</span>}</span>;
}
