import {
  SOCIAL_PLATFORMS,
  type SocialLinkRow,
} from "./public-page/social-platforms";
import { publicStorageUrl } from "./storage";

export const elements = {
  logo: "Brand logo",
  cover: "Cover image",
  name: "Brand name",
  category: "Category",
  tagline: "Tagline",
  bio: "Bio",
  social: "Social links",
  contact: "Contact buttons",
  address: "Business address",
  hours: "Business hours",
};
export type Key = keyof typeof elements;
export const keys = Object.keys(elements) as Key[];
export const groups: Record<number, Key[]> = {
  10: ["logo", "name", "category", "tagline"],
  11: ["cover"],
  12: ["bio"],
  7: ["social"],
  13: ["contact"],
  14: ["address", "hours"],
};
export const styles: Record<number, string[]> = {
  10: ["Centered", "Left", "Overlap", "Horizontal", "Minimal", "Hero"],
  7: ["Circular", "Rounded", "Minimal", "Buttons", "Cards", "Grid"],
  13: ["Icons", "Horizontal", "Vertical", "Card"],
};
export type Pref = { imageSource?: "profile" | "brand" } & Partial<Record<Key, boolean>> & {
  footerName?: boolean;
  share?: boolean;
  ids?: number[];
  contactIds?: string[];
  layouts?: Record<number, string>;
};
export type Link = SocialLinkRow & { is_enabled?: boolean };
export type Brand = Partial<
  Record<
    | Exclude<Key, "social" | "contact">
    | "email"
    | "phone"
    | "whatsapp"
    | "website"
    | "maps"
    | "primary"
    | "secondary"
    | "font"
    | "shape"
    | "favicon"
    | "photo"
    | "services"
    | "username",
    string
  >
> & {
  social: Link[];
  hidden: Key[];
  enabled: boolean;
  revision?: string;
  configured?: boolean;
  legacy?: {
    name: string;
    business_title: string | null;
    bio: string | null;
    logo_enabled: boolean | null;
    logo_path: string | null;
    profile_photo_path: string | null;
    header_branding_enabled: boolean | null;
    public_branding_enabled: boolean | null;
    contact_email: string | null;
    contact_phone: string | null;
    contact_phone_code: string | null;
    contact_whatsapp: string | null;
    sections: { section_key: string }[];
  } | null;
};
const hosts: Record<string, string> = {
  instagram: "instagram.com/",
  facebook: "facebook.com/",
  youtube: "youtube.com/@",
  telegram: "t.me/",
  twitter: "x.com/",
  linkedin: "linkedin.com/in/",
  pinterest: "pinterest.com/",
  threads: "threads.net/@",
  tiktok: "tiktok.com/@",
  snapchat: "snapchat.com/add/",
  reddit: "reddit.com/user/",
  twitch: "twitch.tv/",
  spotify: "open.spotify.com/user/",
  github: "github.com/",
  medium: "medium.com/@",
  behance: "behance.net/",
  dribbble: "dribbble.com/",
  patreon: "patreon.com/",
  "ko-fi": "ko-fi.com/",
  soundcloud: "soundcloud.com/",
};
export function normalize(value: string, platform = "website") {
  let v = value.trim();
  if (platform === "whatsapp" && /^\+?[\d ()-]+$/.test(v))
    v = "wa.me/" + digits(v);
  else if (Object.hasOwn(hosts, platform) && /^@?[\w.-]+$/.test(v))
    v = hosts[platform] + v.replace(/^@/, "");
  if (!v || (/^[a-z][a-z0-9+.-]*:/i.test(v) && !/^https?:\/\//i.test(v)))
    throw Error("Enter an HTTP or HTTPS link");
  if (/[\\\s]/.test(v))
    throw Error("Remove spaces and backslashes from the URL");
  const u = new URL(/^https?:\/\//i.test(v) ? v : "https://" + v);
  if (
    !u.hostname.includes(".") ||
    u.hostname.includes("..") ||
    u.hostname.startsWith(".") ||
    u.hostname.endsWith(".") ||
    u.username ||
    u.password
  )
    throw Error("Invalid URL");
  return u.href;
}
export function digits(v: string) {
  const n = v.replace(/[^0-9]/g, "");
  if (!/^\+?[\d ()-]+$/.test(v) || n.length < 6 || n.length > 15)
    throw Error("Check phone number");
  return n;
}
type Owner = Partial<
  Record<"public_branding_enabled" | "logo_enabled", boolean | null> &
    Record<
      | "updated_at"
      | "banner_path"
      | "business_title"
      | "category"
      | "bio"
      | "logo_path"
      | "profile_photo_path"
      | "contact_email"
      | "contact_phone"
      | "contact_phone_code"
      | "contact_whatsapp",
      string | null
    >
> & { brand_settings?: Partial<Brand> | null };

export function readBrand(u: Owner, links: Link[]): Brand {
  const extra = u.brand_settings ?? {};
  return {
    ...extra,
    revision: u.updated_at ?? undefined,
    cover: publicStorageUrl(extra.cover ?? u.banner_path) ?? "",
    enabled: u.public_branding_enabled ?? false,
    hidden: Array.isArray(extra.hidden) ? extra.hidden : [],
    name: u.business_title ?? extra.name ?? "",
    category: u.category ?? extra.category ?? "",
    bio: u.bio ?? extra.bio ?? "",
    logo:
      publicStorageUrl(extra.logo ?? (u.logo_enabled ? u.logo_path : null)) ?? "",
    email: u.contact_email || "",
    phone: u.contact_phone
      ? [u.contact_phone_code, u.contact_phone].filter(Boolean).join(" ")
      : "",
    whatsapp: u.contact_whatsapp || "",
    social: links,
  };
}
export function eligible(b: Brand): Brand {
  const result: Brand = { enabled: b.enabled, hidden: b.hidden, social: [] };
  if (!b.enabled || keys.every(key => b.hidden.includes(key))) return result;
  for (const k of [
    ...keys,
    "email",
    "phone",
    "whatsapp",
    "website",
    "maps",
    "primary",
    "secondary",
    "font",
    "shape",
    "favicon",
    "username",
  ] as const) {
    if (
      k === "contact" ||
      b.hidden.includes(k as Key) ||
      (k === "username" && b.hidden.includes("name"))
    )
      continue;
    if (k === "social")
      result.social = b.social
        .filter((x) => x.is_enabled !== false && /^https?:\/\//i.test(x.url))
        .map(({ id, platform, url, label, icon }) => ({
          id,
          platform,
          url,
          label,
          icon,
        }));
    else if (!(
      b.hidden.includes("contact") &&
      ["email", "phone", "whatsapp", "website", "maps"].includes(k)
    ))
      result[k] = b[k];
  }
  return result;
}
export function contactOptions(b: Brand) {
  return [
    ["Call", b.phone && "tel:" + b.phone.replace(/[^+0-9]/g, ""), "call"],
    ["Send Email", b.email && "mailto:" + b.email, "mail"],
    [
      "WhatsApp Chat",
      b.whatsapp && "https://wa.me/" + b.whatsapp.replace(/\D/g, ""),
      "chat",
      SOCIAL_PLATFORMS.whatsapp.color,
      "whatsapp",
    ],
    ["Visit Website", b.website, "language"],
    ["Get Directions", b.maps, "map"],
  ];
}
export function actions(b: Brand) {
  return contactOptions(b).filter(([, href]) => href && /^(https?:\/\/|tel:|mailto:)/i.test(href));
}
export function configured(b: Brand, k: Key) {
  return k === "contact"
    ? actions(b).length > 0
    : k === "social"
      ? !!b.social.length
      : !!b[k];
}
export function validate(b: Brand) {
  if (
    !Array.isArray(b.social) ||
    !Array.isArray(b.hidden) ||
    typeof b.enabled !== "boolean"
  )
    throw Error("Check visibility preferences");
  if (new Set(b.social.map((x) => x.id)).size !== b.social.length)
    throw Error("Duplicate social profile");
  for (const s of b.social)
    if (
      !Number.isSafeInteger(s.id) ||
      !s.id ||
      (s.is_enabled !== undefined && typeof s.is_enabled !== "boolean") ||
      (s.label && s.label.length > 100)
    )
      throw Error("Check social profile");

  for (const color of [b.primary, b.secondary])
    if (color && !/^#[0-9a-f]{6}$/i.test(color))
      throw Error("Invalid brand colour");
  if (
    b.font &&
    !["inherit", "Arial", "Georgia", "Verdana", "monospace"].includes(b.font)
  )
    throw Error("Invalid typeface");
  for (const k of ["website", "maps"] as const)
    if (b[k]) b[k] = normalize(b[k]);
  if (b.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email))
    throw Error("Check public email");
  if (b.phone) digits(b.phone);
  if (b.whatsapp) digits(b.whatsapp);
  if (b.phone && b.phone.length > 20)
    throw Error("Enter a shorter international phone number");
  if (b.whatsapp && b.whatsapp.length > 20)
    throw Error("Enter a shorter WhatsApp number");
  const seen = new Set<string>();
  for (const s of b.social) {
    if (
      s.url.length > 500 ||
      !Object.hasOwn(SOCIAL_PLATFORMS, s.platform) ||
      !s.url.trim()
    )
      throw Error("Check social profile");
    s.url = normalize(s.url, s.platform);
    if (s.url.length > 500) throw Error("Profile URL is too long");
    const key = s.url.replace(/^https?:\/\/(www\.)?|\/$/gi, "").toLowerCase();
    if (seen.has(key)) throw Error("Duplicate social profile");
    seen.add(key);
  }
  return b;
}

export function pageBrand(
  u: Owner,
  links: Link[],
  allowed: boolean,
  username: string,
) {
  const source = readBrand(u, links);
  if (source.enabled && !source.hidden.includes("logo")) source.photo = publicStorageUrl(u.profile_photo_path) ?? undefined;
  return publicBrand(source, allowed, username);
}

export function publicBrand(source: Brand, allowed: boolean, username: string) {
  const b = eligible({ ...source, username });
  if (allowed && b.enabled && !b.hidden.includes("logo")) b.photo = source.photo;
  if (!allowed)
    for (const k of [
      "logo",
      "name",
      "category",
      "tagline",
      "cover",
      "bio",
      "username",
    ] as const)
      delete b[k];
  return b;
}

// Accounts predating brand_settings used independent landing-section switches.
export function templateBrand(brand:Brand,owner:Owner & {name:string;header_branding_enabled:boolean|null},sections:{section_key:string}[],allowed:boolean){
 const b={...brand}
 if(!b.enabled)return b
 const enabled=(key:string)=>sections.some(x=>x.section_key===key)
 const header=owner.header_branding_enabled
 if(!owner.brand_settings){
 if(!enabled("social_links"))b.social=[]
 if(!enabled("contact"))for(const key of ["phone","email","whatsapp","website","maps"] as const)delete b[key]
 if(!enabled("about")){
 delete b.bio
 if(!header){delete b.photo;delete b.logo;delete b.name;delete b.category}
 }
 }
 if(allowed&&header&&!b.hidden.includes("name"))b.name ||= owner.name
 if(allowed&&(header||enabled("about"))&&!b.hidden.includes("logo")&&!owner.brand_settings?.logo&&!b.logo)
 b.logo=b.photo
 return b
}

// Validate older account records at the Link Management boundary without
// changing stored values or exposing fields excluded by account/plan policy.
export function landingBrand(input: Brand): Brand {
  const b = {...input};
  function validLink(value: string) {
    try { return /^https?:\/\//i.test(value) && !!normalize(value); }
    catch { return false; }
  }
  b.social = b.social.filter(x => x.is_enabled !== false && !!x.url && validLink(x.url));
  for (const key of ["website","maps"] as const)
    if (b[key] && !validLink(b[key])) delete b[key];
  for (const key of ["whatsapp","phone"] as const) {
    try { if (b[key]) digits(b[key]); } catch { delete b[key]; }
  }
  if (b.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email)) delete b.email;
  for (const key of ["name","category","tagline","bio","hours","address","photo","logo","cover"] as const)
    if (!b[key]?.trim()) delete b[key];
  return b;
}
