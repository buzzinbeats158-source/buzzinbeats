"use client";

import { useState, type ReactNode } from "react";

export default function CardList({
  detail=false, cards,
  kind,
  initialSearch = "",
  initialSort = "",
  empty,
}: {
  detail?: boolean; cards: { label: string; pages?: number; card: ReactNode }[];
  kind: "brands" | "domains";
  initialSearch?: string;
  initialSort?: string;
  empty: string;
}) {
  const [search, setSearch] = useState(initialSearch);
  const [sort, setSort] = useState(initialSort);
  const visible = cards.filter(({ label }) =>
    label.toLowerCase().includes(search.trim().toLowerCase()),
  );
  if (sort === "name") visible.sort((a, b) => a.label.localeCompare(b.label));
  if (sort === "recent") visible.reverse();
  if (sort === "pages") visible.sort((a, b) => (b.pages ?? 0) - (a.pages ?? 0));

  function update(key: string, value: string) {
    const url = new URL(location.href);
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
    history.replaceState(null, "", url);
  }

  return (
    <div className="space-y-4">
      {!detail && !!cards.length && (
        <div className="flex flex-wrap gap-2">
          <input
            type="search"
            aria-label={`Search ${kind}`}
            placeholder={`Search ${kind}`}
            value={search}
            className="min-w-0 rounded-xl border px-3 py-2"
            onChange={(event) => {
              setSearch(event.target.value);
              update("q", event.target.value);
            }}
          />
          {kind === "brands" && (
            <select
              aria-label="Sort brands"
              value={sort}
              className="rounded-xl border px-3 py-2"
              onChange={(event) => {
                setSort(event.target.value);
                update("sort", event.target.value);
              }}
            >
              <option value="">Oldest first</option>
              <option value="recent">Newest first</option>
              <option value="name">Name A–Z</option>
              <option value="pages">Most connected pages</option>
            </select>
          )}
        </div>
      )}
      {visible.length ? (
        <div
          className={detail?"block":`grid grid-cols-1 gap-4 md:grid-cols-2 ${kind === "brands" ? "xl:grid-cols-3" : ""}`}
        >
          {visible.map(({ card }) => card)}
        </div>
      ) : (
        <p role="status" className="rounded-xl border p-4 text-sm">
          {cards.length ? `No matching ${kind}.` : empty}
        </p>
      )}
    </div>
  );
}
