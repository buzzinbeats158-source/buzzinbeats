export const brandSections = [
  { id: "profile", label: "Profile", icon: "person" },
  { id: "contact", label: "Contacts", icon: "call" },
  { id: "social", label: "Social", icon: "share" },
  { id: "appearance", label: "Appearance", icon: "palette" },
  { id: "visibility", label: "Visibility", icon: "visibility" },
] as const;

export default function BrandNav({ select, active }: {
  select: (id: string) => void;
  active: string;
}) {
  return (
    <nav aria-label="Brand settings" className="grid grid-cols-3 gap-1 rounded-xl border border-orange-100 bg-white p-1 @min-[860px]:grid-cols-5">
      {brandSections.map(({ id, label, icon }) => (
        <button type="button" key={id} onClick={() => select(id)}
          aria-current={active === id ? "step" : undefined}
          className={"inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-1 text-sm font-bold focus-visible:outline-2 focus-visible:outline-orange-600 " +
            (active === id ? "bg-gradient-to-r from-orange-600 to-orange-500 text-white" : "text-slate-600 hover:bg-orange-50")}>
          <span aria-hidden="true" className="material-symbols-outlined hidden text-[19px] @min-[440px]:inline">{icon}</span>{label}
        </button>
      ))}
    </nav>
  );
}
