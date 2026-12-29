import {templates,type Template} from "./templates"
import { LAYOUTS, type LandingLayout } from "./landing-layouts";
import { keys, styles } from "./brand";
import { arrange, type Layout } from "./page-layout";

export const kinds = [
  "Products",
  "External Links",
  "Digital Products",
  "Product Collection",
  "Heading and Text",
  "Image and Banner",
  "Video",
  "Social Links",
  "WhatsApp Button",
  "Divider and Spacer",
  "Profile Header",
  "Cover Banner",
  "About / Bio",
  "Contact Buttons",
  "Business Information",
];
export type Block = {
  id: string;
  kind: number;
  refs: string[];
  title?: string;
  text?: string;
  url?: string;
  color?: string;
  noTitle?: boolean;
  ratio?: string;
  card?: string;
  accent?: string;
  radius?: number;
  hidden?: boolean;
  hiddenRefs?: string[];
  layout?: string;
  noImage?: boolean;
  noPrice?: boolean;
  button?: string;
  gap?: number;
  socialIds?: number[];
};
export const presets = {
  Minimal: ["#ffffff", "#182231", "#ed580c", "Arial"],
  Creator: ["#fff1e8", "#78351f", "#dd461e", "Arial"],
  Boutique: ["#f6eee3", "#604833", "#926e4a", "Georgia"],
  Professional: ["#eaf0fa", "#193461", "#305faf", "system-ui"],
  Midnight: ["#191d28", "#fafaff", "#6751ca", "system-ui"],
  Vibrant: ["#faedfc", "#702678", "#993fba", "Verdana"],
};
export const layouts = [
  "Classic Grid",
  "Compact List",
  "Featured Product",
  "Image Showcase",
  "Horizontal Carousel",
  "Magazine Layout",
];
export const showcaseLayouts = [
  "Classic Card", "Compact Horizontal", "Two-Column Grid",
  "Minimal Link", "Featured Product", "Product Catalogue",
] as const;
export type ShowcaseLayout = typeof showcaseLayouts[number];
export const showcaseLinkLayouts = ["Classic Buttons", "Image Cards", "Horizontal Cards"] as const;

export const linkLayouts = [
  "Classic Buttons",
  "Icon List",
  "Image Cards",
  "Tile Grid",
  "Featured Banner",
  "Minimal Links",
];
export function choices(kind: number) {
  return kind === 1 ? linkLayouts : layouts;
}
export type Design = {
  template?: Template;
  known?: string[];
  landingLayout?: LandingLayout;
  showcaseLayout?: ShowcaseLayout;
  showcaseLinks?: typeof showcaseLinkLayouts[number];
  fontSize?: number;
  buttonRadius?: number;
  imageRatio?: string;
  catalogue?: string[];
  theme?: string;
  title: string;
  description: string;
  seo: string;
  summary: string;
  background: string;
  ink: string;
  accent: string;
  font: string;
  radius: number;
  gap: number;
  width: number;
  brand?: import("./brand").Pref;
  branding: boolean;
  card: string;
  blocks: Block[];
};
export function initial(
  title: string,
  description: string | null,
  groups: { id: number; created_at?: string }[][],
  layout: Layout | null,
): Design {
  return {
    title,
    description: description || "",
    seo: "",
    summary: "",
    background: "#ffffff",
    ink: "#182231",
    accent: "#ed580c",
    font: "system-ui",
    radius: 12,
    gap: 18,
    width: 920,
    branding: true,
    card: "Plain",
    blocks: arrange(groups, layout).map(({ key, type }) => ({
      id: key,
      kind: type,
      refs: [key],
      hidden: layout?.hidden?.includes(key) ?? false,
    })),
  };
}
export function validate(d: Design) {
  if (
    (d.known !== undefined && (!Array.isArray(d.known) || d.known.some(ref => typeof ref !== "string" || !/^[012]-[0-9]+$/.test(ref)))) ||
    (d.template !== undefined && (typeof d.template !== "string" || !Object.hasOwn(templates,d.template))) ||
    (d.landingLayout !== undefined && !LAYOUTS.some(l => l.key === d.landingLayout)) ||
    (d.showcaseLayout !== undefined && !showcaseLayouts.includes(d.showcaseLayout)) ||
    (d.showcaseLinks !== undefined && !showcaseLinkLayouts.includes(d.showcaseLinks)) ||
    (d.fontSize !== undefined && (!Number.isFinite(d.fontSize) || d.fontSize < 14 || d.fontSize > 20)) ||
    (d.buttonRadius !== undefined && (!Number.isFinite(d.buttonRadius) || d.buttonRadius < 0 || d.buttonRadius > 32)) ||
    (d.imageRatio !== undefined && !["1/1", "16/9", "4/5"].includes(d.imageRatio))
  ) throw Error("Invalid appearance");
  if (d.brand !== undefined) {
    if (!d.brand || typeof d.brand !== "object" || Array.isArray(d.brand))
      throw Error("Invalid branding settings");
    for (const [key, value] of Object.entries(d.brand)) {
      if (key === "imageSource" && (value === "profile" || value === "brand")) continue;
      if (
        key === "ids" &&
        Array.isArray(value) &&
        value.every((id) => typeof id === "number" && Number.isSafeInteger(id) && id > 0)
      )
        continue;
      if (
        key === "layouts" &&
        value &&
        typeof value === "object" &&
        !Array.isArray(value) &&
        Object.entries(value).every(([id, v]) => styles[+id]?.includes(v))
      )
        continue;
      if (key === "contactIds" && Array.isArray(value) && value.every(id => typeof id === "string")) continue;
      if ((key === "footerName" || key === "share" || keys.some((k) => k === key)) && typeof value === "boolean") continue;
      throw Error("Invalid branding preference");
    }
  }
  if (
    !d.title.trim() ||
    [d.title, d.description, d.seo, d.summary, d.font, d.card].some(
      (value) => typeof value !== "string",
    ) ||
    [d.background, d.ink, d.accent].some(
      (value) => !/^#[0-9a-f]{6}$/i.test(value),
    ) ||
    [d.width, d.radius, d.gap].some(
      (value) => !Number.isFinite(value) || value < 0 || value > 1600,
    ) ||
    typeof d.branding !== "boolean" ||
    d.title.length > 50 ||
    d.description.length > 150 ||
    JSON.stringify(d).length > 250000 ||
    !Array.isArray(d.blocks) ||
    new Set(d.blocks.map((b) => b.id)).size !== d.blocks.length
  )
    throw Error("Invalid page");
  for (const b of d.blocks) {
    if (
      typeof b.id !== "string" ||
      [
        "Header",
        "Footer",
        "Add Content",
        "Theme",
        "Page Settings",
        "SEO & Sharing",
        "QR Code Settings",
      ].includes(b.id) ||
      [b.title, b.text, b.url, b.button, b.layout, b.color].some(
        (value) => value != null && typeof value !== "string",
      ) ||
      (b.accent !== undefined && !/^#[0-9a-f]{6}$/i.test(b.accent)) ||
      (b.radius !== undefined && ![0, 12, 48].includes(b.radius)) ||
      (b.ratio !== undefined && !["1/1", "16/9", "4/5"].includes(b.ratio)) ||
      (b.kind > 3 && b.refs.length > 0) ||
      (b.gap !== undefined &&
        (!Number.isFinite(b.gap) || b.gap < 0 || b.gap > 120)) ||
      !Number.isInteger(b.kind) ||
      !kinds[b.kind] ||
      !Array.isArray(b.refs) ||
      (b.hiddenRefs !== undefined && (!Array.isArray(b.hiddenRefs) || b.hiddenRefs.some(ref => typeof ref !== "string" || !/^[012]-[0-9]+$/.test(ref)))) ||
      (b.socialIds !== undefined &&
        (!Array.isArray(b.socialIds) ||
          b.socialIds.some((id) => !Number.isInteger(id) || id < 1))) ||
      b.refs.some(
        (r) =>
          typeof r !== "string" ||
          !new RegExp("^" + (b.kind === 3 ? 0 : b.kind) + "-[0-9]+$").test(r),
      )
    )
      throw Error("Invalid block");
  }
}
