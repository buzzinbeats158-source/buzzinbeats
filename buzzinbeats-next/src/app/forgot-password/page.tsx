"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import AuthShell from "@/components/AuthShell";

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown(value => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  async function sendCode(event?: React.FormEvent) {
    event?.preventDefault();
    if (busy || cooldown > 0) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (process.env.NEXT_PUBLIC_BB_STAGING === "yes") throw Error("Recovery email is disabled in staging.");
      const supabase = createClient();
      // The recovery email contains {{ .Token }}. verifyOtp creates a
      // recovery session on this browser's origin without opening a link.
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) {
        setError(error.status === 429 ? "Too many requests. Please wait a little before requesting another code." : error.message);
        return;
      }
      setEmail(value => value.trim());
      setCode("");
      setStep("code");
      setCooldown(60);
      setNotice("If an account exists for this email, we have sent a password reset code. Check your inbox and spam folder.");
    } catch {
      setError("Unable to send your code. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (process.env.NEXT_PUBLIC_BB_STAGING === "yes") throw Error("Recovery email is disabled in staging.");
      const supabase = createClient();
      const { data, error } = await supabase.auth.verifyOtp({ email, token: code.trim(), type: "recovery" });
      if (error || !data.session) {
        setError(error?.status === 429 ? "Too many attempts. Please wait before trying again." : "This code is invalid or has expired. Check the latest email or request a new code.");
        return;
      }
      setCode("");
      router.replace("/reset-password");
      router.refresh();
    } catch {
      setError("Unable to verify your code. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      heading={step === "email" ? <>Forgot <span className="text-primary">Password?</span></> : <>Check Your <span className="text-primary">Email</span></>}
      subheading={step === "email" ? "We'll email you a verification code to reset your password." : "Enter your password reset code to continue."}
    >
      <div className="p-8">
        {error && <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
        {notice && <p role="status" className="mb-5 rounded-xl border border-orange-100 bg-orange-50 p-4 text-sm leading-relaxed text-slate-600">{notice}</p>}
        {step === "email" ? (
          <form onSubmit={sendCode} className="space-y-5">
            <div className="space-y-2">
              <label className="ml-1 text-sm font-semibold text-slate-700" htmlFor="email">Email Address</label>
              <div className="group relative">
                <span aria-hidden="true" className="material-symbols-outlined pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xl text-slate-400">mail</span>
                <input id="email" type="email" autoComplete="email" required autoFocus disabled={busy} placeholder="name@domain.com" value={email} onChange={e => setEmail(e.target.value)} className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-11 pr-4 outline-none transition-all focus:border-primary focus:ring-2 focus:ring-primary/20" />
              </div>
            </div>
            <button type="submit" disabled={busy || cooldown > 0} className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-primary to-primary-warm py-4 text-lg font-bold text-white shadow-lg shadow-primary/20 disabled:opacity-50">
              {busy ? "Sending…" : cooldown > 0 ? `Send again in ${cooldown}s` : "Send Reset Code"}
              <span aria-hidden="true" className="material-symbols-outlined text-xl">send</span>
            </button>
          </form>
        ) : (
          <form onSubmit={verifyCode} className="space-y-5">
            <div className="rounded-xl bg-slate-50 p-4 text-center">
              <p className="break-all text-sm font-semibold text-slate-800">{email}</p>
              <button type="button" disabled={busy} onClick={() => { setStep("email"); setCode(""); setError(""); setNotice(""); }} className="mt-2 text-xs font-bold text-primary">Use a different email</button>
            </div>
            <div className="space-y-2">
              <label htmlFor="recovery-code" className="ml-1 text-sm font-semibold text-slate-700">Verification code</label>
              <input id="recovery-code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,10}" minLength={6} maxLength={10} required autoFocus disabled={busy} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ""))} placeholder="Enter your code" aria-describedby="recovery-code-help" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-4 text-center text-2xl font-semibold tracking-[.25em] outline-none focus:border-primary focus:ring-2 focus:ring-primary/20" />
              <p id="recovery-code-help" className="text-xs leading-relaxed text-slate-500">Use the code from your latest reset email. Keep this page open; you do not need to click an email link.</p>
            </div>
            <button type="submit" disabled={busy || code.length < 6} className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-primary to-primary-warm py-4 text-lg font-bold text-white shadow-lg shadow-primary/20 disabled:opacity-50">{busy ? "Verifying…" : "Verify Code"}<span aria-hidden="true" className="material-symbols-outlined text-xl">verified_user</span></button>
            <div className="text-center"><button type="button" onClick={() => void sendCode()} disabled={busy || cooldown > 0} className="text-sm font-bold text-primary disabled:text-slate-400">{cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}</button></div>
          </form>
        )}
      </div>
      <div className="border-t border-slate-100 bg-slate-50/50 p-6 text-center"><a href="/login" className="inline-flex min-h-11 items-center justify-center gap-1 px-2 text-sm font-bold text-slate-600 hover:text-primary"><span aria-hidden="true" className="material-symbols-outlined text-lg">arrow_back</span>Back to Login</a></div>
    </AuthShell>
  );
}
