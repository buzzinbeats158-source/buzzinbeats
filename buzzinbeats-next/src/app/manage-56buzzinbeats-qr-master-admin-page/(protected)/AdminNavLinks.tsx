"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const BASE = "/manage-56buzzinbeats-qr-master-admin-page";

const groups = [
  {
    label: "Dashboard",
    icon: "space_dashboard",
    href: `${BASE}/dashboard`,
  },
  {
    label: "Users",
    icon: "group",
    href: `${BASE}/users`,
  },
  {
    label: "Content Management",
    icon: "library_books",
    items: [
      { label: "Content Pages", href: `${BASE}/content-pages`, icon: "article" },
      { label: "Affiliate Products", href: `${BASE}/products`, icon: "shopping_bag" },
      { label: "Direct & Redirect Links", href: `${BASE}/redirect-links`, icon: "link" },
      { label: "Digital Products", href: `${BASE}/digital-products`, icon: "cloud_download" },
      { label: "Template Library", href: `${BASE}/templates`, icon: "dashboard_customize" },
    ],
  },
  {
    label: "Domains & Routing",
    icon: "language",
    items: [
      { label: "Custom Domains", href: `${BASE}/custom-domains`, icon: "language" },
      { label: "Redirect Rules", href: `${BASE}/redirect`, icon: "alt_route" },
    ],
  },
  {
    label: "Billing & Revenue",
    icon: "payments",
    items: [
      { label: "Payments", href: `${BASE}/payments`, icon: "receipt_long" },
      { label: "Payment Gateway", href: `${BASE}/payment-gateway`, icon: "account_balance" },
      { label: "Coupons", href: `${BASE}/coupons`, icon: "confirmation_number" },
      { label: "Plans & Pricing", href: `${BASE}/subscription-settings`, icon: "workspace_premium" },
    ],
  },
  {
    label: "System Management",
    icon: "tune",
    items: [
      { label: "System Update", href: `${BASE}/system-update`, icon: "system_update" },
      { label: "Error Logs", href: `${BASE}/error-logs`, icon: "bug_report" },
      { label: "Backup & Restore", href: `${BASE}/backup-restore`, icon: "settings_backup_restore" },
      { label: "Features", href: `${BASE}/features`, icon: "extension" },
    ],
  },
  {
    label: "Settings",
    icon: "settings",
    href: `${BASE}/system-settings`,
  },
] as const;

type Props = { children: React.ReactNode; email: string; hiddenItems?: string[] };

function subscribeToSidebarPreference(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener("bb-admin-sidebar-preference", onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener("bb-admin-sidebar-preference", onChange);
  };
}

function getSidebarPreference() {
  return window.localStorage.getItem("bb-admin-sidebar-expanded") !== "false";
}

function saveSidebarPreference(expanded: boolean) {
  window.localStorage.setItem("bb-admin-sidebar-expanded", String(expanded));
  window.dispatchEvent(new Event("bb-admin-sidebar-preference"));
}

export default function AdminNavLinks({ children, email, hiddenItems = [] }: Props) {
  const pathname = usePathname() ?? "";
  const expanded = useSyncExternalStore(subscribeToSidebarPreference, getSidebarPreference, () => true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileTriggerRef = useRef<HTMLButtonElement>(null);
  const mobileCloseRef = useRef<HTMLButtonElement>(null);
  const mobileWasOpen = useRef(false);
  const activeGroup = groups.find((group) => "items" in group && group.items.some((item) => pathname === item.href || pathname.startsWith(`${item.href}/`)))?.label;
  const [openGroup, setOpenGroup] = useState<string | undefined>(activeGroup);
  const visibleGroups = groups.map((group) => "items" in group
    ? { ...group, items: group.items.filter((item) => !hiddenItems.includes(item.href.split("/").at(-1) ?? "")) }
    : group).filter((group) => !("items" in group) || group.items.length > 0);

  useEffect(() => {
    if (!mobileOpen) {
      if (mobileWasOpen.current) mobileTriggerRef.current?.focus();
      mobileWasOpen.current = false;
      return;
    }
    mobileWasOpen.current = true;
    mobileCloseRef.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [mobileOpen]);

  function toggleExpanded() {
    saveSidebarPreference(!expanded);
  }

  const sidebar = (mobile = false) => (
    <>
      <div className={`flex h-[68px] shrink-0 items-center border-b border-slate-100 ${expanded || mobile ? "px-5" : "justify-center px-2"}`}>
        <Link href={`${BASE}/dashboard`} aria-label="BuzzinBeats dashboard" onClick={() => setMobileOpen(false)} className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-base font-black text-white">B</span>
          {(expanded || mobile) && <span className="truncate text-lg font-extrabold tracking-tight text-slate-800">BuzzinBeats</span>}
        </Link>
        {mobile && <button ref={mobileCloseRef} type="button" onClick={() => setMobileOpen(false)} aria-label="Close navigation" className="ml-auto flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"><span className="material-symbols-outlined">close</span></button>}
      </div>

      <div className={`min-h-0 flex-1 overflow-y-auto py-4 ${expanded || mobile ? "px-3" : "px-2"}`}>
        <p className={`mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400 ${expanded || mobile ? "" : "sr-only"}`}>Workspace</p>
        <nav aria-label="Administrator navigation" className="space-y-1">
          {visibleGroups.map((group) => {
            const hasChildren = "items" in group;
            const active = "href" in group
              ? pathname === group.href || pathname.startsWith(`${group.href}/`)
              : group.items.some((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));
            const itemClass = `flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${active ? "bg-primary/10 text-primary" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"}`;
            if (!hasChildren) return (
              <Link key={group.label} href={group.href} aria-current={active ? "page" : undefined} onClick={() => setMobileOpen(false)} title={!expanded && !mobile ? group.label : undefined} className={`${itemClass} ${expanded || mobile ? "" : "justify-center px-2"}`}>
                <span aria-hidden="true" className="material-symbols-outlined text-[20px]">{group.icon}</span>
                {(expanded || mobile) && <span>{group.label}</span>}
              </Link>
            );
            const isOpen = openGroup === group.label;
            return (
              <div key={group.label}>
                <button type="button" aria-expanded={(expanded || mobile) && isOpen} aria-controls={`admin-nav-${group.label.toLowerCase().replaceAll(" ", "-")}`} title={!expanded && !mobile ? group.label : undefined} onClick={() => {
                  if (!expanded && !mobile) {
                    saveSidebarPreference(true);
                  }
                  setOpenGroup(isOpen ? undefined : group.label);
                }} className={`${itemClass} ${expanded || mobile ? "" : "justify-center px-2"}`}>
                  <span aria-hidden="true" className="material-symbols-outlined text-[20px]">{group.icon}</span>
                  {(expanded || mobile) && <><span className="flex-1">{group.label}</span><span aria-hidden="true" className={`material-symbols-outlined text-[18px] transition-transform ${isOpen ? "rotate-180" : ""}`}>expand_more</span></>}
                </button>
                {(expanded || mobile) && isOpen && <div id={`admin-nav-${group.label.toLowerCase().replaceAll(" ", "-")}`} className="ml-4 mt-1 space-y-0.5 border-l border-slate-200 pl-3">
                  {group.items.map((item) => {
                    const childActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
                    return <Link key={item.href} href={item.href} aria-current={childActive ? "page" : undefined} onClick={() => setMobileOpen(false)} className={`flex items-center gap-2.5 rounded-md px-2.5 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${childActive ? "bg-primary/10 font-semibold text-primary" : "text-slate-500 hover:bg-slate-50 hover:text-slate-800"}`}>
                      <span aria-hidden="true" className="material-symbols-outlined text-[17px]">{item.icon}</span>{item.label}
                    </Link>;
                  })}
                </div>}
              </div>
            );
          })}
        </nav>
      </div>

      <div className={`shrink-0 border-t border-slate-100 p-3 ${expanded || mobile ? "" : "px-2"}`}>
        <div className={`mb-2 flex items-center gap-2 px-2 text-[10px] font-semibold text-slate-400 ${expanded || mobile ? "" : "justify-center"}`}>
          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />
          {(expanded || mobile) && "Staging environment"}
        </div>
        <form action="/logout" method="post">
          <input type="hidden" name="scope" value="admin" />
          <button type="submit" title={!expanded && !mobile ? "Log out" : undefined} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[13px] font-semibold text-slate-600 transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${expanded || mobile ? "" : "justify-center px-2"}`}>
            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">logout</span>{(expanded || mobile) && <span>Log out</span>}
          </button>
        </form>
        {expanded || mobile ? <p className="mt-2 truncate px-3 text-[10px] text-slate-400">{email}</p> : null}
      </div>
    </>
  );

  return (
    <div className="min-h-screen bg-background-light">
      <aside className={`fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-slate-200/80 bg-white transition-[width] duration-200 motion-reduce:transition-none md:flex ${expanded ? "w-64" : "w-20"}`}>
        {sidebar()}
        <button type="button" onClick={toggleExpanded} aria-label={expanded ? "Collapse sidebar" : "Expand sidebar"} aria-pressed={expanded} className="absolute -right-3 top-[76px] flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-sm hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
          <span aria-hidden="true" className="material-symbols-outlined text-[16px]">{expanded ? "chevron_left" : "chevron_right"}</span>
        </button>
      </aside>

      {mobileOpen && <button type="button" aria-label="Dismiss navigation" onClick={() => setMobileOpen(false)} className="fixed inset-0 z-40 bg-slate-950/30 md:hidden" />}
      <aside id="mobile-admin-navigation" role="dialog" aria-modal="true" aria-label="Administrator navigation" aria-hidden={!mobileOpen} inert={!mobileOpen} onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        const focusable = event.currentTarget.querySelectorAll<HTMLElement>('a[href], button:not([disabled])');
        const first = focusable.item(0);
        const last = focusable.item(focusable.length - 1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }} className={`fixed inset-y-0 left-0 z-50 flex w-[min(84vw,300px)] flex-col border-r border-slate-200 bg-white shadow-xl transition-transform duration-200 motion-reduce:transition-none md:hidden ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}>
        {sidebar(true)}
      </aside>

      <main className={`min-h-screen transition-[margin] duration-200 motion-reduce:transition-none ${expanded ? "md:ml-64" : "md:ml-20"}`}>
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200/80 bg-background-light/95 px-4 backdrop-blur md:hidden">
          <button ref={mobileTriggerRef} type="button" onClick={() => setMobileOpen(true)} aria-label="Open navigation" aria-expanded={mobileOpen} aria-controls="mobile-admin-navigation" className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-700 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"><span className="material-symbols-outlined">menu</span></button>
          <span className="text-xs font-semibold text-slate-500">{email}</span>
        </header>
        <div className="mx-auto w-full max-w-[1600px] px-4 py-5 sm:px-6 md:px-8 md:py-7">{children}</div>
      </main>
    </div>
  );
}
