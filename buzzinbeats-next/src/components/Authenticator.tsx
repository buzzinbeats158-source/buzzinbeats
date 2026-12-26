"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function Authenticator({ destination, allowSetup = false }: {
  destination: string;
  allowSetup?: boolean;
}) {
  const [factor, setFactor] = useState("");
  const [qr, setQr] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage("");
    const { mfa } = createClient().auth;
    try {
      if (!factor) {
        const { data, error } = await mfa.listFactors();
        if (error) throw error;
        if (data.totp.length) {
          setFactor(data.totp[0].id);
        } else if (allowSetup) {
          const result = await mfa.enroll({ factorType: "totp", issuer: "BuzzinBeats" });
          if (result.error) throw result.error;
          setFactor(result.data.id);
          setQr(result.data.totp.qr_code);
        } else {
          throw new Error("No authenticator is available.");
        }
        return;
      }
      const { error } = await mfa.challengeAndVerify({ factorId: factor, code });
      if (error) throw error;
      window.location.replace(destination);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Unable to verify. Please retry.");
      setCode("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4 p-8">
      {qr && <>
        <p>Scan this private QR code with your authenticator. Save a secure backup before continuing.</p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={qr} alt="Authenticator setup QR code" className="mx-auto w-56" />
      </>}
      {factor && <label className="block">Six-digit authenticator code
        <input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}"
          className="mt-2 w-full rounded-xl border p-3" value={code} onChange={e => setCode(e.target.value)} />
      </label>}
      {message && <p role="alert" className="text-red-600">{message}</p>}
      <button disabled={busy} className="w-full rounded-xl bg-primary p-3 font-bold text-white">
        {busy ? "Checking…" : factor ? "Verify code" : "Continue with authenticator"}
      </button>
    </form>
  );
}
