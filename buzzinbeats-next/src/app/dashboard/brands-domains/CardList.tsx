"use client";

import { useState, type ReactNode } from "react";

export default function CardList({
  brands=[],detail=false, cards,
  kind,
  initialSearch = "",
  initialSort = "",
  empty,
}: {
  brands?: {id:string;name:string}[]; detail?: boolean; cards: { label: string; brand?: string; pages?: number; card: ReactNode }[];
  kind: "brands" | "domains";
  initialSearch?: string;
  initialSort?: string;
  empty: string;
}) {
  const [search, setSearch] = useState(initialSearch);
  const [sort, setSort] = useState(initialSort);
  const [brand,setBrand]=useState("");
const [list,setList]=useState(false);
const visible = cards.filter(({label,brand:id}) => (!brand || brand===id) &&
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
          {kind==="domains" && <select aria-label="Filter by brand" className="ml-auto max-w-full rounded-xl border p-2" value={brand} onChange={e=>setBrand(e.target.value)}><option value="">All Brands</option>{brands.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select>}
{(
            <select
              aria-label={"Sort "+kind}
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
            </select>)}
{kind==="domains" && [false,true].map(mode=><button type="button" className={list===mode?"rounded-xl bg-orange-600 px-4 py-2 text-white":"rounded-xl border px-4 py-2"} key={String(mode)} aria-pressed={list===mode} onClick={()=>setList(mode)}>{mode?"List":"Grid"}</button>)}
        </div>
      )}
      {visible.length ? (
        <div
          className={detail?"block":list?"space-y-4":`grid grid-cols-1 gap-4 md:grid-cols-2 ${kind === "brands" ? "xl:grid-cols-3" : "xl:grid-cols-3"}`}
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
