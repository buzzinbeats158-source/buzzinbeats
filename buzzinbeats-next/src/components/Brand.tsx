import SocialIcon from "./SocialIcon";
import {
  actions,
  configured,
  groups,
  styles,
  type Brand,
  type Pref,
} from "@/lib/brand";
import {
  socialLinkLabel,
  socialLinkIcon,
  socialLinkColor,
} from "@/lib/public-page/social-platforms";
import type { Design } from "@/lib/builder";

export function BrandPart({
  brand: b,
  prefs: p = {},
  kind,
  design,
}: {
  brand: Brand;
  prefs?: Pref;
  kind: number;
  design?: Design;
}) {
  if (p.imageSource === "profile") b = { ...b, logo: b.photo };
  const visible = groups[kind].filter(
    (k) => p[k] !== false && configured(b, k),
  );
  if (!visible.length && !layoutCover()) return null;
  function layoutCover() {
    return (
      kind === 10 &&
      (p.layouts?.[10] ?? "Overlap") === "Overlap" &&
      b.cover &&
      p.cover !== false &&
      !design?.blocks.some((x) => x.kind === 11)
    );
  }
  const layout = p.layouts?.[kind] || styles[kind]?.[0];
  const overlap = layoutCover();
  const links = b.social.filter((x) => !p.ids || p.ids.includes(x.id));
  if (kind === 7 && !links.length) return null;
  const contacts = actions(b).filter(([label, href]) =>
    (!p.contactIds || p.contactIds.includes(String(label))) &&
      (p.social === false || !links.some(link => link.platform === "whatsapp" && link.url === href))
  );
  if (kind === 13 && !contacts.length) return null;
  const vertical = ["Cards", "Vertical", "Card"].includes(layout);
  const icons = ["Circular", "Rounded", "Minimal", "Icons"].includes(layout);
  return (
    <div
      data-brand-part={kind}
      className="grid min-w-0 gap-3 break-words text-center empty:hidden"
      style={{
        fontFamily:
          design?.font && design.font !== "system-ui" ? undefined : b.font,

        gap: design?.gap,
      }}
    >
      {overlap && (
        <img
          className="w-full aspect-[5/2] object-cover rounded-b-xl"
          alt=""
          src={b.cover}
        />
      )}
      <div
        className={
          layout === "Horizontal" && kind === 10
            ? "flex items-center gap-4 text-left"
            : layout === "Left"
              ? "grid justify-items-start gap-2 text-left"
              : "grid justify-items-center gap-2"
        }
      >
        {visible.map((k) => {
          if (k === "cover")
            return (
              <img
                key={k}
                src={b.cover}
                alt=""
                className="w-full aspect-[3/1] object-cover"
              />
            );
          if (k === "logo")
            return (
              <img
                key={k}
                src={b.logo}
                alt="Logo"
                className={overlap ? "-mt-14 relative ring-4 ring-white shadow-md" : ""}
                style={{
                  width:
                    layout === "Minimal" ? 44 : layout === "Hero" ? 118 : 88,
                  aspectRatio: 1,
                  objectFit: "cover",
                  borderRadius:
                    b.shape === "Square"
                      ? 0
                      : b.shape === "Rounded"
                        ? 16
                        : "50%",
                }}
              />
            );
          if (k === "contact" || k === "social")
            return (
              <div
                key={k}
                className={
                  vertical
                    ? "grid w-full gap-2"
                    : layout === "Grid"
                      ? "grid grid-cols-2 gap-2"
                      : "flex flex-wrap justify-center gap-2"
                }
                style={
                  layout === "Card"
                    ? { padding: 16, border: "1px solid", borderRadius: 12 }
                    : undefined
                }
              >
                {(k === "contact"
                  ? contacts
                  : links.map((x) => [
                      socialLinkLabel(x),
                      x.url,
                      socialLinkIcon(x),
                      socialLinkColor(x), x.platform,
                    ])
                ).map(([label, url, icon, color, platform]) => (
                  <a
                    key={url}
                    href={url}
                    aria-label={label}
                    title={label}
                    rel="noopener noreferrer"
                    className="flex min-w-0 items-center justify-center gap-2 p-2"
                    style={{
                      flex: layout === "Buttons" ? "1 1 auto" : undefined,
                      padding:
                        layout === "Minimal"
                          ? 3
                          : layout === "Rounded"
                            ? 10
                            : 8,
                      background: layout === "Minimal" ? undefined : "#8881",
                      minWidth: icons ? 44 : undefined,
                      minHeight: icons ? 44 : undefined,
                      border: !design ? "1px solid #94a3b855" : undefined,

                      borderRadius:
                        layout === "Circular"
                          ? design ? 100 : 10
                          : layout === "Rounded"
                            ? 8
                            : layout === "Minimal"
                              ? 0
                              : (design?.radius ?? 12),
                      color:
                        design && design.accent !== "#ed580c"
                          ? design.accent
                          : color || design?.accent,
                    }}
                  >
                    <span
                      className="material-symbols-outlined"
                      style={{
                        fontSize:
                          layout === "Minimal"
                            ? 18
                            : layout === "Circular"
                              ? 26
                              : 22,
                      }}
                    >
                      <SocialIcon platform={platform} fallback={String(icon)} />
                    </span>
                    {!icons && (
                      <span className="min-w-0 break-words">{label}</span>
                    )}
                    {layout === "Card" && (
                      <small>{url?.replace(/^(tel:|mailto:)/, "")}</small>
                    )}
                  </a>
                ))}
              </div>
            );
          return (
            <div
              key={k}
              className={
                k === "name"
                  ? "font-extrabold text-3xl whitespace-pre-wrap"
                  : k === "category" ? "rounded-full bg-slate-400/15 px-4 py-1 text-sm"
                  : k === "tagline" ? "font-bold italic text-lg whitespace-pre-wrap"
                  : "whitespace-pre-wrap"
              }
              style={{

                width: layout === "Hero" ? "100%" : undefined,
                padding: layout === "Hero" && k === "name" ? 24 : undefined,
                background: layout === "Hero" ? "#8881" : undefined,
              }}
            >
              {k === "name" ? <span style={{ color: b.primary || undefined }}>{b.name}</span> : b[k]}
              {k === "name" && design && b.username && (
                <small className="block text-sm">@{b.username}</small>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function BrandStack({
  brand,
  design,
  kinds = [11, 10, 12, 7, 13, 14],
}: {
  kinds?: readonly number[];
  brand: Brand;
  design?: Design;
}) {
  return (
    <>
      {kinds.map((kind) => {
        if (
          design?.blocks.some((x) => x.kind === kind) ||
          (kind === 11 &&
            (design?.brand?.layouts?.[10] ?? "Overlap") === "Overlap" &&
            !design?.blocks.some((x) => x.kind === 10))
        )
          return null;
        return (
          <BrandPart
            key={kind}
            kind={kind}
            brand={brand}
            design={design}
            prefs={design?.brand}
          />
        );
      })}
    </>
  );
}

