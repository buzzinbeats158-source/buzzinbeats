"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function AsinImportForm({ pageId, hasStoreId,beforeImport }: { beforeImport?:()=>Promise<void>;pageId: number; hasStoreId: boolean }) {
  const router = useRouter();
  const [raw, setRaw] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{
    preview?: { title: string; asin: string }[];
    created?: { id: number; title: string; asin: string }[];
    failedAsins?: string[];
    invalidAsins?: string[];
    error?: string;
  } | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const asins = raw
      .split(/[\s,]+/)
      .map((a) => a.match(/\/(?:dp|gp\/product)\/([a-z0-9]{10})/i)?.[1] ?? a.trim())
      .filter(Boolean)
      .slice(0, 10);

    if (asins.length === 0) return;

    const confirmed = result?.preview?.map((item) => item.asin);
    setLoading(true);
    setResult(null);
    try {
      if(confirmed?.length)await beforeImport?.()
      const res = await fetch(`/api/pages/${pageId}/products/auto-add`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ asins: confirmed?.length ? confirmed : asins, preview: !confirmed?.length }),
      });
      const data = await res.json();
      setResult(data);
      if (data.success && data.created?.length > 0) {
        setRaw("");
        router.refresh();
      }
    } catch (e) {
      setResult({ error: e instanceof Error ? e.message : "Something went wrong" });
    } finally {
      setLoading(false);
    }
  }

  if (!hasStoreId) {
    return (
      <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        Please add your Amazon Affiliate Store ID in{" "}
        <Link href="/dashboard/settings" className="font-bold underline">
          Settings
        </Link>{" "}
        before using Auto Add Product.
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mb-4 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm"
    >
      <label className="text-sm font-medium text-slate-700">Amazon URL or ASIN</label>
      <textarea
        disabled={loading}
        value={raw}
        onChange={(e) => {
          setRaw(e.target.value);
          setResult(null);
        }}
        placeholder="Paste an Amazon product URL or up to 10 ASINs"
        rows={1}
        className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary"
      />
      {result?.preview?.map((item) => (
        <p key={item.asin} className="text-sm font-bold">
          {item.title}
        </p>
      ))}
      <button
        type="submit"
        disabled={loading || !raw.trim()}
        className="self-start rounded-lg bg-primary px-5 py-2 text-sm font-bold text-white hover:bg-primary/90 disabled:opacity-60"
      >
        {loading ? "Fetching from Amazon..." : result?.preview?.length ? "Confirm and Add" : "Fetch Product"}
      </button>

      {result && (
        <div className="mt-2 flex flex-col gap-1 text-xs">
          {result.error && <p className="font-medium text-red-600">{result.error}</p>}
          {result.created && result.created.length > 0 && (
            <p className="font-medium text-green-600">
              Added {result.created.length} product{result.created.length > 1 ? "s" : ""}:{" "}
              {result.created.map((c) => c.title).join(", ")}
            </p>
          )}
          {result.failedAsins && result.failedAsins.length > 0 && (
            <p className="font-medium text-red-500">Failed: {result.failedAsins.join("; ")}</p>
          )}
          {result.invalidAsins && result.invalidAsins.length > 0 && (
            <p className="font-medium text-amber-600">
              Invalid ASINs (must be exactly 10 characters): {result.invalidAsins.join(", ")}
            </p>
          )}
        </div>
      )}
    </form>
  );
}
