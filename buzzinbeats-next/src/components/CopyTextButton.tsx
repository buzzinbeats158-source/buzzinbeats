"use client";

import { useState } from "react";

export default function CopyTextButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return <button type="button" aria-label={copied ? "Destination copied" : "Copy destination"}
    onClick={async () => { try { await navigator.clipboard.writeText(value); setCopied(true); window.setTimeout(() => setCopied(false), 1800); } catch { setCopied(false); } }}
    className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:text-primary">
    <span className="material-symbols-outlined text-lg">{copied ? "check" : "content_copy"}</span>
  </button>;
}
