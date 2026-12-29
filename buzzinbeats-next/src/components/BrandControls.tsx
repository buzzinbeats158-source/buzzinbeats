import {
  actions,
  configured,
  keys,
  elements,
  styles,
  groups,
  type Brand,
} from "@/lib/brand";
import type { Design } from "@/lib/builder";
import {
  socialLinkLabel,
  socialLinkIcon,
} from "@/lib/public-page/social-platforms";
export function Visibility({ checked, onChange, disabled = false }: {
  checked: boolean;
  onChange: (visible: boolean) => void;
  disabled?: boolean;
}) {
  return <span className="relative ml-auto inline-flex size-9 shrink-0 items-center justify-center">
    <input className="peer absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-default"
      type="checkbox" checked={checked} disabled={disabled}
      onChange={event => onChange(event.target.checked)} />
    <span aria-hidden="true" className="material-symbols-outlined pointer-events-none rounded text-slate-500 peer-checked:text-primary peer-focus-visible:ring-2">
      {checked ? "visibility" : "visibility_off"}
    </span>
  </span>;
}

export function BrandControls({
  brand,
  profileAllowed,
  design,
  kind,
  update,
  manage,
}: {
  brand: Brand;
  profileAllowed: boolean;
  design: Design;
  kind?: number;
  update: (p: Partial<Design>) => void;
  manage: () => void;
}) {
  const p = design.brand ?? {};
  const block = design.blocks.find((x) => x.kind === kind);

  const savedIds = design.blocks.find((x) => x.kind === 7)?.socialIds;
  const ids =
    p.ids ?? (savedIds?.length ? savedIds : brand.social.map((x) => x.id));
  return (
    <div className="grid gap-3 p-3 text-sm">
      {block?.hidden && (
        <button
          type="button"
          onClick={() =>
            update({
              blocks: design.blocks.map((x) =>
                x === block ? { ...x, hidden: false } : x,
              ),
            })
          }
        >
          Show hidden block
        </button>
      )}
      {!brand.enabled && <p>Public Branding is disabled.</p>}
      {(!kind || kind === 10) && (
        <label className="grid gap-1">
          Page image
          <select className="rounded border p-2"
            value={p.logo === false ? "none" : p.imageSource ?? ((brand.logo && brand.logo !== brand.photo) || !brand.photo ? "brand" : "profile")}
            onChange={event => update({ brand: { ...p, logo: event.target.value !== "none",
              imageSource: event.target.value === "profile" ? "profile" : "brand" } })}>
            <option value="brand" disabled={!brand.logo || brand.logo === brand.photo}>Brand logo</option>
            <option value="profile" disabled={!brand.photo}>Profile image</option>
            <option value="none">None</option>
          </select>
          {!brand.logo && !brand.photo && <small>{profileAllowed ? "No public image available" : "Unavailable on this plan"}</small>}
        </label>
      )}
      {(kind ? groups[kind] : keys).filter(k => k !== "logo").map((k) => (
        <label key={k} className="flex justify-between items-center gap-2">
          {elements[k]}
          <Visibility disabled={!configured(brand,k)} checked={configured(brand,k) && p[k] !== false}
            onChange={visible => update({ brand: { ...p, [k]: visible } })} />
          {!configured(brand,k) && (
            <small className="text-slate-500">
              {!brand.enabled ? "Branding disabled" : brand.hidden.includes(k) ? "Hidden globally"
                : !profileAllowed && ["logo", "cover", "name", "category", "tagline", "bio"].includes(k)
                  ? "Unavailable on this plan" : "Not configured"}
            </small>
          )}
        </label>
      ))}
      {(!kind || kind === 7) && (
        <>
          {brand.social.map((x) => (
            <label key={x.id} className="flex gap-2">
              <span className="material-symbols-outlined">
                {socialLinkIcon(x)}
              </span>
              {socialLinkLabel(x)}
              <Visibility

                checked={ids.includes(x.id)}
                onChange={(e) =>
                  update({
                    brand: {
                      ...p,
                      ids: e
                        ? [...ids, x.id]
                        : ids.filter((id) => id !== x.id),
                    },
                  })
                }
              />
            </label>
          ))}
          <button
            type="button"
            className="text-primary underline"
            onClick={manage}
          >
            Manage Social Profiles
          </button>
        </>
      )}
      {(!kind || kind === 13) && <>
        {(!kind || kind !== 13) && <h3 className="mt-2 font-bold">Contact buttons</h3>}
        {actions(brand).map(([label, href, glyph]) => {
          const contactId = String(label);
          const contactIds = p.contactIds ?? actions(brand).map(([name]) => String(name));
          return <label key={contactId} className="flex items-center gap-2">
            <span className="material-symbols-outlined">{glyph}</span>
            <span>{label}</span>
            <Visibility checked={contactIds.includes(contactId)}
              onChange={(event) => update({ brand: { ...p, contactIds: event
                ? [...contactIds, contactId] : contactIds.filter((id) => id !== contactId) } })}/>
            <span className="sr-only">{String(href)}</span>
          </label>;
        })}
      </>}
      {kind && Object.entries(styles).map(
        ([id, list]) =>
          (!kind || kind === Number(id)) && (
            <label key={id}>
              {+id === 10 ? "Profile header" : elements[groups[+id][0]]} layout
              <select
                className="w-full rounded border p-2"
                value={p.layouts?.[+id] ?? list[0]}
                onChange={(e) =>
                  update({
                    brand: {
                      ...p,
                      layouts: { ...p.layouts, [id]: e.target.value },
                    },
                  })
                }
              >
                {list.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          ),
      )}
      <button type="button" className="text-primary underline" onClick={manage}>
        Set up / Manage Branding
      </button>
    </div>
  );
}
