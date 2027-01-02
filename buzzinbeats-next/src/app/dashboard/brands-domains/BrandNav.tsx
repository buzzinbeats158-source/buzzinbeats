"use client";
import { useRouter } from "next/navigation";
export const brandSections = [
  { id: "profile", label: "Profile", icon: "person" },
  { id: "contact", label: "Contacts", icon: "call" },
  { id: "social", label: "Social", icon: "share" },
  { id: "appearance", label: "Appearance", icon: "palette" },
  { id: "visibility", label: "Visibility", icon: "visibility" },
  { id: "pages", label: "Connected Pages", icon: "link" },
] as const;

export default function BrandNav({ select, active }: {
  select?: (id: string) => void;
  active: string;
}) {
  const router = useRouter();
  return (
    <nav aria-label="Brand settings" className="grid grid-cols-3 gap-1 rounded-xl border border-orange-100 bg-white p-1 @min-[800px]:grid-cols-[repeat(5,1fr)_1.6fr]">
      {brandSections.map(({ id, label, icon }) => (
        <button type="button" key={id} onClick={() => select ? select(id) : router.push("?tab=" + id)}
          aria-current={active === id ? "step" : undefined}
          className={"inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-1 text-sm font-bold focus-visible:outline-2 focus-visible:outline-orange-600 " +
            (active === id ? "bg-gradient-to-r from-orange-600 to-orange-500 text-white" : "text-slate-600 hover:bg-orange-50")}>
          <span aria-hidden="true" className="material-symbols-outlined hidden text-[19px] @min-[440px]:inline">{icon}</span>{label}
        </button>
      ))}
    </nav>
  );
}
