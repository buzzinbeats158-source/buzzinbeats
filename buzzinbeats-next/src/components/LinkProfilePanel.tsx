import Image from "next/image";
import { useId, useState, type ReactNode } from "react";
import {
  actions,
  contactOptions,
  configured,
  elements,
  groups,
  type Brand,
  type Key,
  type Pref,
} from "@/lib/brand";
import type { Design } from "@/lib/builder";
import { templatePreferences } from "@/lib/templates";
import {
  socialLinkIcon,
  socialLinkLabel,
} from "@/lib/public-page/social-platforms";
import SocialIcon from "./SocialIcon";

function Toggle({
  label,
  checked,
  onChange,
  disabled = false,
}: {
  label: string;
  checked: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="lp-toggle"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  );
}
function Section({
  title,
  icon,
  summary,
  master,
  children,
  initial = false,
}: {
  title: string;
  icon: string;
  summary?: string;
  master?: ReactNode;
  children: ReactNode;
  initial?: boolean;
}) {
  const [open, setOpen] = useState(initial);
  const id = useId();
  return (
    <section className="lp-section">
      <div className="flex items-center">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          className="flex flex-1 min-w-0 items-center gap-2 py-3 text-left"
          onClick={() => setOpen(!open)}
        >
          <span aria-hidden className="material-symbols-outlined">
            {icon}
          </span>
          <span className="font-semibold">
            {title}
            {summary && (
              <small className="block font-normal text-slate-500">
                {summary}
              </small>
            )}
          </span>
          <span aria-hidden className="material-symbols-outlined ml-auto">
            {open ? "expand_less" : "expand_more"}
          </span>
        </button>
        {master}
      </div>
      <div hidden={!open} id={id}>
        <div className="grid gap-1 pb-3">{children}</div>
      </div>
    </section>
  );
}
function manage(label: string) {
  return (
    <a
      className="inline-flex min-h-10 items-center text-xs font-semibold text-orange-800 underline"
      href="/dashboard/brands-domains"
      target="_blank"
      rel="noopener"
    >
      {label} ↗
    </a>
  );
}
export default function LinkProfilePanel({
  design,
  brand,
  saved,
  change,
  children,
}: {
  design: Design;
  brand: Brand;
  saved: Partial<Brand>;
  change: (patch: Partial<Design>) => void;
  children: ReactNode;
}) {
  const p = templatePreferences(design);
  p.footerName ??= p.name !== false;
  function update(patch: Pref) {
    // A hidden legacy block can govern several fields. Retain the other effective preferences.
    const blocks = design.blocks.map((b) =>
      b.hidden && groups[b.kind]?.some((k) => patch[k] === true)
        ? { ...b, hidden: false }
        : b,
    );
    change({ brand: { ...p, ...patch }, blocks });
  }
  const ids = p.ids ?? brand.social.map((x) => x.id);
  const contacts = actions(brand);
  const selected = p.contactIds ?? contacts.map(([name]) => String(name));
  const count = contacts.filter(([name]) =>
    selected.includes(String(name)),
  ).length;
  function row(
    label: string,
    on: boolean,
    set: (value: boolean) => void,
    icon?: ReactNode,
    disabled = false,
  ) {
    return (
      <div key={label} className="flex items-center gap-2">
        {icon && (
          <span aria-hidden className="material-symbols-outlined">
            {icon}
          </span>
        )}
        <span>{label}</span>
        {disabled && <small className="text-slate-500">Unavailable</small>}
        <Toggle
          label={label}
          checked={on && !disabled}
          disabled={disabled}
          onChange={set}
        />
      </div>
    );
  }
  function field(k: Key) {
    return row(
      k === "logo"
        ? "Profile image"
        : k === "category"
          ? "Business category"
          : elements[k],
      p[k] !== false,
      (on) => update({ [k]: on }),
      null,
      !(configured(brand, k) || (k === "logo" && brand.photo)),
    );
  }
  const source =
    p.imageSource ??
    (brand.photo && (!brand.logo || brand.logo === brand.photo)
      ? "profile"
      : "brand");
  const image = saved.logo || brand.photo;
  const visible = design.branding && p.contact !== false ? count : 0;
  return (
    <div className="qe-fields lp-panel">
      <Section title="Page Information" icon="description" initial>
        {children}
      </Section>
      <Section
        title="Profile & Branding"
        icon="account_circle"
        summary={saved.name}
      >
        <div className="flex items-center gap-3">
          {image && (
            <Image unoptimized width={40} height={40}
              alt=""
              className="size-10 rounded-full object-cover"
              src={image}
            />
          )}
          <div>
            <strong>{saved.name}</strong>
            <p className="text-xs">{saved.category}</p>
            {manage("Manage Branding")}
          </div>
        </div>
        {!brand.enabled && <p>Public Branding is disabled in your account.</p>}
        {row("Show account branding", design.branding, (branding) =>
          change({ branding }),
        )}
        {field("logo")}
        <label>
          Page image
          <select
            value={p.logo === false ? "none" : source}
            onChange={(e) =>
              update(
                e.target.value === "none"
                  ? { logo: false }
                  : {
                      logo: true,
                      imageSource: e.target.value as Pref["imageSource"],
                    },
              )
            }
          >
            <option value="brand" disabled={!brand.logo}>
              Brand logo
            </option>
            <option value="profile" disabled={!brand.photo}>
              Profile image
            </option>
            <option value="none">None</option>
          </select>
        </label>
        {field("cover")}
        {field("name")}
        {field("category")}
        {field("tagline")}
        {field("bio")}
      </Section>
      <Section
        title="Social Links"
        icon="share"
        summary={
          brand.social.length +
          " social profile" +
          (brand.social.length === 1 ? "" : "s")
        }
        master={
          <Toggle
            label="Social links"
            checked={p.social !== false}
            onChange={(social) => update({ social })}
          />
        }
      >
        {brand.social.map((x) => (
          <div key={x.id}>
            {row(
              socialLinkLabel(x),
              ids.includes(x.id),
              (on) =>
                update({
                  ids: on ? [...ids, x.id] : ids.filter((id) => id !== x.id),
                }),
              <SocialIcon platform={x.platform} fallback={socialLinkIcon(x)} />,
            )}
          </div>
        ))}
        {manage("Manage Social Profiles")}
      </Section>
      <Section
        title="Contact Buttons"
        icon="contact_phone"
        summary={visible + " method" + (visible === 1 ? "" : "s") + " visible"}
        master={
          <Toggle
            label="Contact buttons"
            checked={p.contact !== false}
            onChange={(contact) => update({ contact })}
          />
        }
      >
        {contactOptions(brand).map(([label, , glyph]) => {
          const name = String(label);
          return row(
            name,
            selected.includes(name),
            (on) =>
              update({
                contactIds: on
                  ? [...selected, name]
                  : selected.filter((id) => id !== name),
              }),
            glyph,
            !contacts.some(([key]) => name === key),
          );
        })}
        {manage("Manage Contact Details")}
      </Section>
      <Section title="Business Information" icon="business">
        {field("address")}
        {field("hours")}
      </Section>
      <Section title="Footer Settings" icon="bottom_panel_open">
        {row(
          "Creator name",
          p.footerName ?? p.name !== false,
          (footerName) => update({ footerName }),
          null,
          !brand.name,
        )}
        {row("Share this page", p.share !== false, (share) =>
          update({ share }),
        )}
      </Section>
    </div>
  );
}
