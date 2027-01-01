"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { visible, type Flags } from "@/lib/features";

const profile = [
  ["/profile/account", "account_circle", "Personal Information"],
  ["/profile/branding", "palette", "Brand Management"],
];

const settings = [
  ["/profile/subscription", "credit_card", "Subscription & Billing"],
  ["/profile/security", "shield", "Security"],
  ["/profile/integrations", "extension", "Integrations"],
  ["/dashboard/store", "shopping_bag", "Button branding"],
  ["/profile/notifications", "notifications", "Notifications"],
  ["/dashboard/settings", "delete", "Recently Deleted"],
];

export function inSettings(path: string) {
  return settings.some(([href]) => path === href);
}

export function SectionLinks({ flags, group }: { flags: Flags; group: "tabs" | "settings" | "profile" }) {
  const path = usePathname();
  const tabs = group === "tabs";
  const showSettings = tabs ? inSettings(path) : group === "settings";
  if (tabs && path === "/profile/domains") return null;
  return (showSettings ? settings : profile)
    .filter(([href]) => visible(flags, href))
    .map(([href, icon, label]) => (
      <Link key={href} href={href} aria-current={path === href ? "page" : undefined}
        className={`flex items-center gap-2 rounded-xl px-3 py-3 text-sm font-bold text-slate-600 hover:bg-orange-50 hover:text-primary aria-[current=page]:text-primary ${tabs ? "whitespace-nowrap" : ""}`}>
        {!tabs && <span className="material-symbols-outlined text-xl">{icon}</span>}
        {label}
      </Link>
    ));
}

export default function ProfileActions({ flags }: { flags: Flags }) {
  return (
    <>
      <div className="flex flex-col px-2">
        <SectionLinks flags={flags} group="profile" />
        {visible(flags, "/support") && <Link className="flex items-center gap-2 rounded-xl px-3 py-3 text-sm font-bold text-slate-600 hover:text-primary" href="/support">
          <span className="material-symbols-outlined text-xl">help</span>
          Support
        </Link>}
      </div>
      <div className="mt-2 border-t border-orange-50 px-2 pt-2">
        <form action="/logout" method="post">
          <button
            type="submit"
            className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm font-bold text-red-500 transition-all hover:bg-red-50"
          >
            <span className="material-symbols-outlined text-xl">logout</span>
            Logout
          </button>
        </form>
      </div>
    </>
  );
}
