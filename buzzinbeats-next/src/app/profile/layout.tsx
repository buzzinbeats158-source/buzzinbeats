import { getPlanUsage } from "@/lib/data/pages";
import { customerFeatures } from "@/lib/data/features";
import { visible } from "@/lib/features";
import { redirect } from "next/navigation";
import crypto from "node:crypto";
import { getCurrentUser } from "@/lib/data/current-user";
import { publicStorageUrl } from "@/lib/storage";
import DashboardSidebar from "@/components/DashboardSidebar";

const TABS = [
  { href: "/profile/domains", label: "Domains" },
  { href: "/profile/account", label: "Account Info" },
  { href: "/profile/subscription", label: "Subscription" },
  { href: "/profile/security", label: "Security" },
];

export default async function ProfileLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const [flags, usage] = await Promise.all([
    customerFeatures(),
    getPlanUsage(user.id, user.bypass_subscription ?? false),
  ]);
  const limit = Number.isFinite(usage.limit) ? usage.limit : null;
  const avatarUrl =
    publicStorageUrl(user.profile_photo_path) ??
    `https://www.gravatar.com/avatar/${crypto
      .createHash("md5")
      .update(user.email.trim().toLowerCase())
      .digest("hex")}?d=mp&s=200`;

  return (
    <div className="flex h-screen overflow-hidden bg-background-light">
      <DashboardSidebar
        flags={flags}
        planName={usage.planName}
        activeCount={usage.activeCount}
        pageLimit={limit}
        usagePct={limit ? Math.min(100, Math.round(100 * usage.activeCount / limit)) : 0}
        user={{
          name: user.name,
          email: user.email,
          avatarUrl,
          bypass_subscription: user.bypass_subscription ?? false,
        }}
      />
      <main className="flex min-w-0 flex-1 flex-col overflow-y-auto p-4 lg:p-6">
        <div className="mx-auto w-full max-w-4xl has-[#preview]:max-w-[1440px] flex-1">
          <div className="mb-8 flex gap-2 overflow-x-auto border-b border-orange-100 pb-px">
            {TABS.filter(t => visible(flags, t.href)).map((t) => (
              <a
                key={t.href}
                href={t.href}
                className="whitespace-nowrap px-4 py-3 text-sm font-bold text-slate-500 hover:text-primary"
              >
                {t.label}
              </a>
            ))}
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
