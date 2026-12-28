import type { Design } from "./builder";
import { groups } from "./brand";
export const templates = {
  signature: "A polished profile with horizontal product cards.",
  storefront: "A clean catalogue for larger collections.",
  spotlight: "Put one recommendation centre stage.",
  monochrome: "High contrast links and understated products.",
  editorial: "A magazine-style edit with alternating features.",
  bento: "A modular collection in soft sage.",
  luxe: "A boutique gallery in champagne and espresso.",
  vibrant: "Bold portraits and playful colourful cards.",
  compact: "A streamlined directory for busy pages.",
  horizon: "Panoramic imagery and a wide visual feed.",
};
export type Template = keyof typeof templates;
export const defaults = (Object.keys(templates) as Template[]).map(
  (id, index) => ({
    id,
    name: id[0].toUpperCase() + id.slice(1),
    description: templates[id],
    thumbnail: "",
    version: "1.0",
    order: index + 1,
    enabled: true,
    pro: false,
    primary: index === 0,
  }),
);
export type Metadata = (typeof defaults)[number];
export function selectable(item: Metadata, pro: boolean) {
  return item.enabled && (!item.pro || pro);
}

export function templatePreferences(design: Design) {
  const preferences = { ...design.brand };
  for (const block of design.blocks) {
    if (block.hidden)
      for (const key of groups[block.kind] ?? []) preferences[key] = false;
    if (block.kind === 7 && block.socialIds?.length)
      preferences.ids ??= block.socialIds;
  }
  return preferences;
}
