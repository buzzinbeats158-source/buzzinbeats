import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import LandingPage from "./landing/page";
import { getAccountState } from "@/lib/data/current-user";
import { mainHosts } from "@/lib/premium/service";

export const metadata: Metadata = { alternates: { canonical: "/landing" } };
export const dynamic = "force-dynamic";

export default async function HomePage() {
  const hostHeader = (await headers()).get("host")?.toLowerCase().split(":")[0] ?? "";
  if (mainHosts.some(host => typeof host === "string" && host.toLowerCase() === hostHeader)) {
    const account = await getAccountState();
    if (account.status === "complete") redirect("/dashboard");
    if (account.status === "incomplete") redirect("/auth/phone");
    if (account.status === "unavailable") {
      return <section className="mx-auto max-w-2xl px-6 py-24 text-center">
        <h1 className="text-3xl font-bold">We couldn’t load your creator profile</h1>
        <p className="mt-3 text-slate-600">Your sign-in is still active. Please try again, or contact support if the issue continues.</p>
        <Link className="mt-6 inline-block rounded-xl bg-primary px-6 py-3 font-bold text-white" href="/dashboard">Try again</Link>
      </section>;
    }
  }
  return <LandingPage />;
}
