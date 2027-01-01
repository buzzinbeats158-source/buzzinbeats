import Link from "next/link";

export const brandSections = [
  { id: "profile", label: "Profile", icon: "person" },
  { id: "contact", label: "Contact", icon: "call" },
  { id: "social", label: "Social", icon: "share" },
  { id: "appearance", label: "Appearance", icon: "palette" },
  { id: "visibility", label: "Visibility", icon: "visibility" },
] as const;

export const brandTabs = [...brandSections, { id: "domains", label: "Domains", icon: "language" }, { id: "pages", label: "Pages", icon: "description" }] as const;

export default function BrandNav({ base, active, select, busy }: {
  base: string;
  active: string;
  busy?: boolean;
  select?: (index: number) => void;
}) {
  return (
    <nav aria-label="Brand settings" className="col-span-full flex min-w-0 flex-nowrap gap-1 overflow-x-auto rounded-xl border-b border-slate-200 bg-white p-1">
      {brandTabs.map(({ id, label, icon }, index) => {
        const className = "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3 text-sm font-bold focus-visible:outline-offset-[-2px] " +
          (active === id ? "bg-orange-50 text-orange-700" : "text-slate-600 hover:bg-slate-50");
        const content = <><span aria-hidden="true" className="material-symbols-outlined text-[19px]">{icon}</span>{label}</>;
        return select ? (
          <button disabled={busy} key={id} type="button" className={className} aria-current={active === id ? "step" : undefined}
            onClick={() => select(index)}>{content}</button>
        ) : (
          <Link key={id} className={className} aria-current={active === id ? "page" : undefined}
            href={base + "?tab=" + id}>{content}</Link>
        );
      })}
    </nav>
  );
}
