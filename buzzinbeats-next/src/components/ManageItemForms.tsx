"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { LinkItem } from "@/app/dashboard/links-products/page";
import { editItem, saveAffiliateUrls } from "@/app/dashboard/links-products/actions";
import RichTextEditor from "@/components/RichTextEditor";

const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100";

export default function ManageItemForms({ item }: { item: LinkItem }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [notice, setNotice] = useState("");
  const product = item.kind === "products";

  function saveField(field: "title" | "description" | "destination_url" | "image_path", form: FormData) {
    start(async () => {
      setNotice("");
      try {
        const result = product && field === "destination_url"
          ? await saveAffiliateUrls(item.id, item.revision, form.getAll("value").map(String))
          : await editItem(product ? "product" : "redirect", item.id, item.edit_token, field, form);
        setNotice(result.error ?? result.message ?? "Saved changes.");
        if (!result.error) router.refresh();
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "Could not save this item.");
      }
    });
  }

  const fieldForm = (label: string, field: "title" | "description" | "destination_url" | "image_path", children: React.ReactNode) => (
    <form className="space-y-3 rounded-xl border border-slate-200 p-4" action={(form) => saveField(field, form)}>
      <h3 className="font-bold text-slate-900">{label}</h3>
      {children}
      <button disabled={busy} className="rounded-lg bg-orange-700 px-4 py-2 text-sm font-bold text-white hover:bg-orange-800 disabled:opacity-50">{busy ? "Saving…" : "Save Changes"}</button>
    </form>
  );

  return <div className="space-y-4">
    {notice && <p role="status" className="rounded-lg bg-orange-50 p-3 text-sm text-orange-950">{notice}</p>}
    {fieldForm("Product or Link Title", "title", <><input className={input} name="value" defaultValue={item.metadata_conflict ? "" : item.title} required maxLength={255} />{product && item.metadata_conflict && <label className="flex items-start gap-2 text-xs text-slate-600"><input type="checkbox" name="resolve" />Replace differing titles across all placements.</label>}</>)}
    {fieldForm("Destination URLs", "destination_url", <div className="space-y-2">{(item.links.length ? item.links : [""]).map((url, index) => <label className="block text-xs font-semibold text-slate-600" key={index}>{product ? `Store URL ${index + 1}` : "Destination URL"}<input className={input + " mt-1"} type="url" name="value" defaultValue={url} required /></label>)}</div>)}
    {fieldForm("Description", "description", <><RichTextEditor name="value" defaultValue={item.description ?? ""} placeholder="Product description" />{product && item.metadata_conflict && <label className="flex items-start gap-2 text-xs text-slate-600"><input type="checkbox" name="resolve" />Replace differing descriptions across all placements.</label>}</>)}
    {fieldForm("Product Image", "image_path", <><p className="text-xs text-slate-500">Choose a new image to update this item.</p><input className={input} name="image" type="file" accept="image/jpeg,image/png,image/webp,image/gif" required />{product && item.metadata_conflict && <label className="flex items-start gap-2 text-xs text-slate-600"><input type="checkbox" name="resolve" />Replace differing images across all placements.</label>}</>)}
    <p className="text-xs text-slate-500">{product ? "Product destination and detail changes apply to its connected placements." : "Destination changes keep the existing page and QR routing address."}</p>
  </div>;
}
