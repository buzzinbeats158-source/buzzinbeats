import Image from "next/image";
import Link from "next/link";
import { getAccountState } from "@/lib/data/current-user";

export default async function SiteHeader({ minimal = false }: { minimal?: boolean } = {}) {
  const account = minimal ? { status: "guest" as const } : await getAccountState();
  const authenticated = account.status !== "guest";

  return (
    <nav className="sticky top-0 z-50 border-b border-primary/10 bg-background-light/80 backdrop-blur-md">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-20 items-center justify-between">
          <Link
            href="/landing"
            className="flex items-center gap-2 transition-transform duration-300 hover:scale-105"
          >
            <Image src="/images/logo.png" alt="BuzzinBeats Logo" width={40} height={40} className="h-10 w-auto" />
            <span className="hidden sm:inline text-2xl font-black uppercase tracking-tighter text-slate-900">
              Buzzin<span className="text-primary">Beats</span>
            </span>
          </Link>
          <div className="flex items-center gap-4 lg:gap-8">
            <Link className="hidden md:block font-medium transition-colors hover:text-primary" href="/landing#features">
              Features
            </Link>
            <Link className="hidden md:block font-medium transition-colors hover:text-primary" href="/landing#how-it-works">
              How it Works
            </Link>
            {!minimal && (
              <Link className="rounded-lg px-2 py-3 font-medium transition-colors hover:text-primary md:px-0 md:py-0" href="/pricing">
                Pricing
              </Link>
            )}
            {!minimal && (
              <div className="flex items-center gap-1 text-sm sm:gap-4 sm:text-base md:border-l md:border-primary/20 md:pl-4">
                {authenticated ? (
                  <Link
                    href="/dashboard"
                    className="rounded-lg px-3 py-2.5 sm:px-6 font-semibold text-primary transition-all hover:bg-primary/5"
                  >
                    Go to Dashboard
                  </Link>
                ) : (
                  <>
                    <Link
                      href="/login"
                      className="rounded-lg px-3 py-2.5 sm:px-6 font-semibold text-primary transition-all hover:bg-primary/5"
                    >
                      Log in
                    </Link>
                    <Link
                      href="/register"
                      className="rounded-lg bg-gradient-to-r from-primary to-primary-warm px-3 py-2.5 sm:px-6 font-semibold text-white shadow-lg shadow-primary/25 transition-all hover:-translate-y-0.5 hover:shadow-primary/40"
                    >
                      Get Started
                    </Link>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
}
