"use client";

import Link from "next/link";
import Script from "next/script";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import GoogleAuth from "@/components/GoogleAuth";
import AuthShell from "@/components/AuthShell";
import PasswordInput from "@/components/PasswordInput";
import { safeReturnTo } from "@/lib/auth/return-to";

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [phoneCode, setPhoneCode] = useState("+91");
  const [otp, setOtp] = useState("");
  const [attempt, setAttempt] = useState(0);
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [checkEmail, setCheckEmail] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const captchaToken = new FormData(e.currentTarget as HTMLFormElement).get("cf-turnstile-response");
    if (siteKey && !captchaToken) {
      setError("Please complete the security check.");
      return;
    }
    setLoading(true);
    try {
      if (process.env.NEXT_PUBLIC_BB_STAGING === "yes") throw Error("Use a seeded staging account.");
      const { data, error } = await createClient().auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: { name: name.trim(), phone, phone_code: phoneCode },
          captchaToken: captchaToken?.toString(),
        },
      });
      if (error) throw error;
      if (data.session) {
        await createClient().auth.signOut({ scope: "local" });
        throw new Error("Email confirmation is disabled. Please contact support.");
      }
      setPassword("");
      setCheckEmail(true);
    } catch (err) {
      setAttempt(value => value + 1);
      setError(err instanceof Error ? err.message : "Could not send the code. Try again.");
    } finally {
      setLoading(false);
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/register-profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), otp }),
      });
      if (!response.ok) throw new Error((await response.json()).message);
      const next = new URL(window.location.href).searchParams.get("next");
      router.replace(safeReturnTo(next) ?? "/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed. Try again.");
    } finally {
      setLoading(false);
    }
  }

  if (checkEmail) {
    return (
      <AuthShell heading="Verify your email" subheading={`Enter the code sent to ${email}.`}>
        <form onSubmit={verify} className="space-y-5 p-8">
          <label htmlFor="otp" className="font-semibold">Email verification code</label>
          <input id="otp" required inputMode="numeric" autoComplete="one-time-code"
            pattern="[0-9]{6,10}" value={otp} onChange={e => setOtp(e.target.value.trim())}
            className="w-full rounded-xl border border-slate-200 p-3 text-center text-xl tracking-widest" />
          {error && <p role="alert" className="text-red-600">{error}</p>}
          <button disabled={loading} className="w-full rounded-xl bg-primary p-3 font-bold text-white">
            {loading ? "Verifying…" : "Verify email and continue"}
          </button>
          <button type="button" disabled={loading} className="text-primary"
            onClick={() => { setCheckEmail(false); setError(null); setOtp(""); }}>
            Change email or request another code
          </button>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      heading={
        <>
          Create <span className="text-primary">Account</span>
        </>
      }
      subheading="Start your journey with BuzzinBeats today."
    >
      <div className="p-8">
        {error && (
          <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-600">
            {error}
          </div>
        )}

        <GoogleAuth label="Sign up with Google" />
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-2">
            <label className="ml-1 text-sm font-semibold text-slate-700" htmlFor="name">
              Full Name
            </label>
            <div className="group relative">
              <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-xl text-slate-400 transition-colors group-focus-within:text-primary">
                badge
              </span>
              <input
                id="name" maxLength={255} pattern=".*\S.*"
                type="text"
                required
                autoFocus
                placeholder="John Doe"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-11 pr-4 placeholder:text-slate-400 outline-none transition-all focus:border-primary focus:ring-2 focus:ring-primary/20"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="ml-1 text-sm font-semibold text-slate-700" htmlFor="email">
              Email Address
            </label>
            <div className="group relative">
              <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-xl text-slate-400 transition-colors group-focus-within:text-primary">
                mail
              </span>
              <input
                id="email"
                type="email"
                required
                placeholder="name@domain.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-11 pr-4 placeholder:text-slate-400 outline-none transition-all focus:border-primary focus:ring-2 focus:ring-primary/20"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="phone" className="ml-1 text-sm font-semibold text-slate-700">Phone number</label>
            <div className="flex gap-2">
              <select aria-label="Country code" value={phoneCode} onChange={e => setPhoneCode(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-2">
                {["+91", "+1", "+44", "+971", "+61", "+65"].map(code => <option key={code}>{code}</option>)}
              </select>
              <input id="phone" type="tel" autoComplete="tel-national" required pattern="[0-9]{7,12}"
                title="Enter 7 to 12 digits without the country code" placeholder="Phone number"
                value={phone} onChange={e => setPhone(e.target.value.replace(/[ ()-]/g, ""))}
                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 p-3" />
            </div>
            <p className="text-xs text-slate-500">For payments. We’ll send the code only to your email.</p>
          </div>

          <div className="space-y-2">
            <label className="ml-1 text-sm font-semibold text-slate-700" htmlFor="password">
              Create a strong password
            </label>
            <PasswordInput
              id="password"
              name="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete="new-password"
              required
              minLength={8}
            />
          </div>

          {siteKey && (
            <div key={attempt}>
              <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
                onReady={() => {
                  const widget = document.getElementById("signup-captcha");
                  const turnstile = (window as Window & { turnstile?: { render: (node: HTMLElement, options: object) => void } }).turnstile;
                  if (widget && turnstile && !widget.childElementCount) {
                    turnstile.render(widget, { sitekey: siteKey, size: "flexible" });
                  }
                }}
                onError={() => setError("Security check could not load. Reload the page to retry.")}
              />
              <div id="signup-captcha" />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-primary to-primary-warm py-4 text-lg font-bold text-white shadow-lg shadow-primary/20 transition-all hover:shadow-primary/30 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span>{loading ? "Sending code…" : "Send email code"}</span>
            <span className="material-symbols-outlined text-xl">arrow_forward</span>
          </button>
        </form>
      </div>

      <div className="border-t border-slate-100 bg-slate-50/50 p-6 text-center">
        <p className="text-sm text-slate-600">
          Already have an account?{" "}
          <Link className="font-bold text-primary transition-colors hover:text-primary-warm" href="/login">
            Login here
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
