"use client";

import { Children, useState, type ReactNode } from "react";

export default function MarketplaceTabs({ stores, children }: { stores: string[]; children: ReactNode }) {
  const [index, select] = useState(0);
  const active = Math.min(index, stores.length - 1);
  return <>
    <div className="flex flex-wrap gap-1" role="group" aria-label="Marketplace">
      {stores.map((store, i) => (
        <button key={i} type="button" aria-pressed={active === i} onClick={() => select(i)}
          className="border px-2 py-1 text-xs aria-pressed:border-current aria-pressed:font-bold">
          {store}
        </button>
      ))}
    </div>
    {Children.toArray(children)[active]}
  </>;
}
