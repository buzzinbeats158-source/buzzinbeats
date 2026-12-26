"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import Authenticator from "@/components/Authenticator";
import AuthShell from "@/components/AuthShell";
import PasswordInput from "@/components/PasswordInput";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [needsFactor, setNeedsFactor] = useState(false);
  const [ready, setReady] = useState(false);
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    let active = true;
    async function checkSession() {
      try {
        const { data, error } = await createClient().auth.getUser();
        if (!active) return;
        if (error || !data.user) { router.replace("/forgot-password"); return; }
        const assurance = await createClient().auth.mfa.getAuthenticatorAssuranceLevel();
        if (!active) return;
        if (assurance.error) throw assurance.error;
        setNeedsFactor(assurance.data.nextLevel === "aal2" && assurance.data.currentLevel !== "aal2");
        setReady(true);
      } catch {
        if (active) setError("Unable to check your session. Please reload this page and try again.");
      }
    }
    void checkSession();
    return () => { active = false; };
  }, [router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading || !ready) return;
    if (password !== confirm) {
      setError("Passwords don't match");
      return;
    }
    setLoading(true);
    setError(null);

    try {
      const supabase = createClient();
      // verifyOtp(type: "recovery") established this session on the same
      // origin. Supabase verifies authorization and password policy.
      const { error } = await supabase.auth.updateUser({ password });
      if (error) { setError(error.message); return; }
      setPassword("");
      setConfirm("");
      setFinished(true);
      // Password is already saved. A temporary sign-out failure must not
      // report the password update as failed or invite a duplicate reset.
      await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
    } catch {
      setError("Unable to complete this request. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  if (needsFactor) {
    return (
      <AuthShell heading="Verify your identity" subheading="Enter your authenticator code before changing your password.">
        <Authenticator destination="/reset-password" />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      heading={
        <>
          New <span className="text-primary">Password</span>
        </>
      }
      subheading={finished ? "Your password has been updated." : "Create a strong password for your account."}
    >
      <div className="p-8">
        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-600">
            {error}
          </div>
        )}

        {finished ? <div role="status" className="space-y-5 text-center"><p className="text-slate-600">Your password has been reset. Sign in using your new password.</p><Link href="/login" className="block rounded-xl bg-primary px-6 py-4 font-bold text-white">Back to Login</Link></div> : !ready ? <p role="status" className="text-center text-sm text-slate-500">Checking your recovery session…</p> : <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-2">
            <label className="ml-1 text-sm font-semibold text-slate-700" htmlFor="password">
              New Password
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
              autoFocus
            />
          </div>

          <div className="space-y-2">
            <label className="ml-1 text-sm font-semibold text-slate-700" htmlFor="password_confirmation">
              Confirm Password
            </label>
            <PasswordInput
              id="password_confirmation"
              name="password_confirmation"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="••••••••"
              autoComplete="new-password"
              required
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-primary to-primary-warm py-4 text-lg font-bold text-white shadow-lg shadow-primary/20 transition-all hover:shadow-primary/30 active:scale-[0.98] disabled:opacity-50"
          >
            <span>{loading ? "Saving..." : "Reset Password"}</span>
            <span className="material-symbols-outlined text-xl">update</span>
          </button>
        </form>}
      </div>
    </AuthShell>
  );
}
