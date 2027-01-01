"use client";

import { brandedHostname } from "@/lib/public-page-url";
import { useActionState, useState } from "react";

export type AssignmentBrand = { id: string; name: string };
export type AssignmentDomain = { name: string; brand_id: string | null; is_primary: boolean };

export default function BrandAssignment({ brands, domains, brandId, domain, slug }: {
  brands: AssignmentBrand[];
  domains: AssignmentDomain[];
  brandId?: string | null;
  domain?: string | null;
  slug: string;
}) {
  const [selected, setSelected] = useState(brandId ?? "");
  const [host, setHost] = useState(domain ?? "keep");
  const eligible = domains.filter(item => item.brand_id === selected);
  const preview = host === "primary" ? eligible.find(item => item.is_primary)?.name : host;
  return (
    <div className="flex flex-wrap items-end gap-3">
      <label>Assigned brand
        <select name="brand" required value={selected} className="block rounded-lg border p-2" onChange={event => {
          const id = event.target.value;
          setSelected(id);
          setHost("");
        }}>
          <option disabled value="">Choose a brand</option>
          {brands.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      <label>Preferred public domain
        <select name="brandDomain" value={host} onChange={event => setHost(event.target.value)} className="block rounded-lg border p-2">
          <option value="keep">Keep current public address</option>
          {selected && eligible.some(d=>d.is_primary) && <option value="primary">Move to brand’s primary domain</option>}
          <option value="">Standard Buzzing Beat address</option>
          {eligible.map(item => <option key={item.name} value={item.name}>{brandedHostname(item.name)}</option>)}
        </select>
      </label>
      {preview && slug && <p className="break-all">https://{brandedHostname(preview)}/{slug}</p>}
    </div>
  );
}


export function AddressAssignmentForm({ save, path, ...assignment }: Parameters<typeof BrandAssignment>[0] & {
  save: (state: string, form: FormData) => Promise<string>;
  path?: string | null;
}) {
  const [message, action, pending] = useActionState(save, "");
  return (
    <form action={action} className="space-y-2 text-sm">
      <BrandAssignment {...assignment} />
      <label>Custom branded path (optional for a specific domain)
        <input name="brandedPath" className="ml-2 rounded border p-1"
          placeholder={assignment.slug} maxLength={100} defaultValue={path && path !== assignment.slug ? path : ""} />
      </label>
      <p>Changing your sharing address keeps previously downloaded QR codes working.</p>
      <button disabled={pending} className="font-bold text-primary">Save Assignment</button>
      <p role="status">{message}</p>
    </form>
  );
}
