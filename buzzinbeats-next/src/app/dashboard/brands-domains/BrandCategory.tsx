"use client";

import { useState } from "react";

const categories = [
  "Artist", "Beauty", "Business", "Coach", "Creator", "Designer",
  "Education", "Fashion", "Fitness", "Food", "Gaming", "Health",
  "Music", "Photography", "Restaurant", "Software", "Travel", "Writer",
];
const fieldStyle = "min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-medium text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-4 focus:ring-orange-100";

export default function BrandCategory({
  value,
  onChange,
}: {
  value?: string;
  onChange?: (category: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const category = value ?? draft;
  const [custom, setCustom] = useState(false);
  const isCustom = custom || (!!category && !categories.includes(category));
  const update = onChange ?? setDraft;

  return (
    <div className="grid min-w-0 gap-1">
      <label className="grid min-w-0 gap-1">
        {onChange ? "Category" : "Category (optional)"}
        <select
          className={fieldStyle}
          name={isCustom ? undefined : "category"}
          value={isCustom ? "custom" : category}
          onChange={(event) => {
            const choice = event.target.value;
            setCustom(choice === "custom");
            update(choice === "custom" ? "" : choice);
          }}
        >
          <option value="">Select a category</option>
          {categories.map((item) => <option key={item}>{item}</option>)}
          <option value="custom">Custom category</option>
        </select>
      </label>
      {isCustom && (
        <label className="mt-2 grid gap-1">
          Custom category
          <input
            className={fieldStyle}
            name="category"
            value={category}
            maxLength={200}
            required
            pattern=".*\S.*"
            placeholder="Enter your category"
            onChange={(event) => update(event.target.value)}
          />
        </label>
      )}
    </div>
  );
}
