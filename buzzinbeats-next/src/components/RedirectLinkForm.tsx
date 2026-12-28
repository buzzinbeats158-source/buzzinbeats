"use client";
import {suggestLink} from "@/lib/listing-url";

import { useState } from "react";
import { publicStorageUrl } from "@/lib/storage";
import ImageCropField from "@/components/ImageCropField";
import RichTextEditor from "@/components/RichTextEditor";

type RedirectLink = {
  sourceId?: number;
  id: number;
  title: string;
  description: string | null;
  destination_url: string;
  button_text: string;
  open_in_new_tab: boolean;
  image_path: string | null;
  icon_name?: string | null;
};

export default function RedirectLinkForm({
  pageId,
  compact = false,
  editing,
  onCancelEdit,
  createAction,
  updateAction,
}: {
  pageId: number;
  compact?: boolean;
  editing: RedirectLink | null;
  onCancelEdit: () => void;
  createAction: (formData: FormData) => Promise<void>;
  updateAction: (formData: FormData) => Promise<void>;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [resetCount, setResetCount] = useState(0);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setSubmitting(true);
    setSaveError("");
    const formData = new FormData(form);
    if (compact) {
      const image = formData.get("image");
      const uploaded = image instanceof File && image.size > 0;
      formData.set("visual_type", uploaded || (editing?.image_path && !formData.has("remove_image")) ? "image" : "icon");
      if (editing?.sourceId) formData.set("source_id", String(editing.sourceId));
    }
    const destination = String(formData.get("destination_url") ?? "").trim();
    const normalized = /^[a-z][a-z\d+.-]*:\/\//i.test(destination) ? destination : `https://${destination}`;
    try {
      const parsed = new URL(normalized);
      if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error();
      formData.set("destination_url", parsed.href);
    } catch {
      setSaveError("Enter a valid website address, such as amazon.in.");
      setSubmitting(false);
      return;
    }
    formData.set("page_id", String(pageId));
    try {
      if (editing?.id) {
        formData.set("id", String(editing.id));
        await updateAction(formData);
        onCancelEdit();
      } else {
        await createAction(formData);
        if (editing) onCancelEdit();
        form.reset();
        setResetCount((n) => n + 1);
      }
    } catch {
      setSaveError("Could not save the redirect link. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const optionalCopy = <>
    <RichTextEditor name="description" defaultValue={editing?.description ?? ""} placeholder="Short description (optional)" />
    <label className="grid gap-1 text-sm">
      Button text (optional)
      <input name="button_text" defaultValue={editing?.button_text ?? ""} placeholder="Visit"
        className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
    </label>
  </>;

  return (
    <form
      key={editing?.id ?? `new-${resetCount}`}
      onSubmit={handleSubmit}
      className={compact ? "flex min-w-0 flex-col gap-3" : "flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"}
    >
      <p className="mb-1 text-xs text-slate-500">Send visitors to another website or landing page.</p>
      <input
        aria-label="Link title"
        onFocus={(event) => {
          const input = event.currentTarget;
          if (input.value && input.value === input.dataset.suggestion) input.select();
        }}
        onInput={(event) => {
          delete event.currentTarget.dataset.suggestion;
        }}
        name="title"
        defaultValue={editing?.title ?? ""}
        placeholder="Title"
        required
        className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
      />
      <input
        aria-label="Destination URL"
        name="destination_url"
        defaultValue={editing?.destination_url ?? ""}
        onChange={(event) => {
          const input = event.currentTarget;
          const title = input.form?.elements.namedItem("title") as HTMLInputElement | null;
          if (!title || (title.value && title.value !== title.dataset.suggestion)) return;
          let suggestion="";
          if(input.value.trim()) {
            try {
              const value = input.value.trim();
              suggestion=suggestLink(/^[a-z][a-z\d+.-]*:\/\//i.test(value) ? value : `https://${value}`);
            } catch {suggestion="";}
          }
          title.value = suggestion;
          title.dataset.suggestion = suggestion;
        }}
        placeholder="Destination URL (for example, amazon.in/product)"
        required
        type="text"
        inputMode="url"
        className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
      />
      {compact && (
        <ImageCropField
          name="image"
          label="Thumbnail (optional)"
          aspectRatio={1280 / 800}
          existingImageUrl={editing?.image_path ? publicStorageUrl(editing.image_path) : null}
        />
      )}
      {compact && editing?.image_path && <label className="flex items-center gap-2">
        <input type="checkbox" name="remove_image" /> Remove thumbnail
      </label>}
      {compact && optionalCopy}
      <details className="space-y-2">
        <summary className="cursor-pointer text-sm font-bold text-primary">Additional Details</summary>
        {!compact && optionalCopy}
        <label className="flex items-center gap-2 text-xs font-bold text-slate-500">
          <input type="checkbox" name="open_in_new_tab" defaultChecked={editing?.open_in_new_tab ?? true} /> Open in new tab
        </label>

        {!compact && <label className="text-sm">Visual style
          <select name="visual_type" defaultValue={editing?.image_path ? "image" : "icon"} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="icon">Use an icon</option>
            <option value="image">Use an image</option>
          </select>
        </label>}
        <label className="text-sm">Icon (optional)
          <select name="icon_name" defaultValue={editing?.icon_name ?? "open_in_new"} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="open_in_new">Default link</option>
            <option value="language">Website</option>
            <option value="shopping_bag">Shopping</option>
            <option value="play_circle">Video</option>
            <option value="article">Article</option>
            <option value="download">Download</option>
            <option value="map">Location</option>
          </select>
        </label>
        {!compact && (
        <ImageCropField
          name="image"
          label="Image (when using image style)"
          aspectRatio={1280 / 800}
          existingImageUrl={editing?.image_path ? publicStorageUrl(editing.image_path) : null}
        />
        )}
      </details>
      {saveError && (
        <p role="alert" className="text-sm text-red-600">
          {saveError}
        </p>
      )}
      <div className="mt-1 flex items-center gap-3">
        <button
          type="submit"
          disabled={submitting}
          className="self-start rounded-lg bg-primary px-4 py-2 text-sm font-bold text-white hover:bg-primary/90 disabled:opacity-60"
        >
          {submitting ? "Saving..." : editing?.id ? "Save Changes" : "Add Link"}
        </button>
        {editing && (
          <button type="button" onClick={onCancelEdit} className="text-sm font-medium text-primary hover:text-primary/80">
            Cancel Edit
          </button>
        )}
      </div>
    </form>
  );
}
