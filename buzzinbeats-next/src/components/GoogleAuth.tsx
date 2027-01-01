"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { safeReturnTo } from "@/lib/auth/return-to";

export default function GoogleAuth({ label, next }: { label: string; next?: string | null }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function start() {
    setBusy(true);
    setFailed(false);
    try {
      const settings = await fetch(process.env.NEXT_PUBLIC_SUPABASE_URL + "/auth/v1/settings", {
        headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! },
        cache: "no-store",
      });
      if (!settings.ok || !(await settings.json()).external?.google) {
        setFailed(true);
        setBusy(false);
        return;
      }
      const { error } = await createClient().auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: (() => {
            const configuredOrigin = process.env.NEXT_PUBLIC_SITE_URL;
            if (!configuredOrigin) throw new Error("Missing configured site origin");
            const callback = new URL("/auth/callback", configuredOrigin);
            const destination = safeReturnTo(next ?? new URL(window.location.href).searchParams.get("next"));
            if (destination) callback.searchParams.set("next", destination);
            return callback.toString();
          })(),
          queryParams: { prompt: "select_account" },
        },
      });
      if (error) throw error;
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" disabled={busy} onClick={start}
        className="w-full rounded-xl border border-slate-300 bg-white py-3 font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60">
        {busy ? "Connecting to Google…" : label}
      </button>
      {failed && <p role="alert" className="mt-2 text-sm text-red-600">Google is unavailable. Try email instead.</p>}
      <div className="my-4 text-center text-sm text-slate-500">or continue with email</div>
    </>
  );
}
