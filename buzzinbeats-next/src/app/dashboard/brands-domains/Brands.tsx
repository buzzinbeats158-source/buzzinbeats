"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { FiArrowRight, FiCopy, FiCheck, FiGrid, FiList, FiSearch, FiLayers, FiFileText, FiLink, FiGlobe, FiPlus, FiSettings, FiInfo } from "react-icons/fi";
import { FaCrown } from "react-icons/fa";
import type { Brand } from "@/lib/brand";
import "./brands.css";

type Entry = {
  id: string;
  brand: Brand;
  isDefault: boolean;
  counts: number[];
  address: string;
  menu: ReactNode;
};

const icons = [FiLayers, FiFileText, FiLink, FiGlobe];

function Address({url}: {url: string}) {
  const [message, setMessage] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setMessage("Copied");
    } catch {
      setMessage("Select the address to copy it manually");
    }
    setTimeout(() => setMessage(""), 2400);
  }
  return <div className="bb-address">
    <strong>Free Address <FiInfo title="Public page address" /></strong>
    <div><FiLink/><span>{url.replace(/^https?:\/\//, "") || "No published page"}</span>
      {url && <button type="button" aria-label="Copy address" onClick={copy}>{message === "Copied" ? <FiCheck/> : <FiCopy/>}</button>}
    </div>
    <span role="status">{message}</span>
  </div>;
}

export default function Brands({entries, create, initialSearch="", initialSort=""}: {
  entries: Entry[];
  create: ReactNode;
  initialSearch?: string;
  initialSort?: string;
}) {
  const [search, setSearch] = useState(initialSearch);
  const [sort, setSort] = useState(initialSort);
  const [list, setList] = useState(false);
  function update(key: string, value: string) {
    const url = new URL(location.href);
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
    history.replaceState(null, "", url);
  }
  const visible = entries.filter(({brand}) =>
    [brand.name, brand.category, brand.bio, brand.tagline].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  if (sort === "recent") visible.reverse();
  else if (sort === "name") visible.sort((a,b) => (a.brand.name || "").localeCompare(b.brand.name || ""));
  else if (sort === "pages") visible.sort((a,b) => b.counts[0]+b.counts[1]-a.counts[0]-a.counts[1]);
  else visible.sort((a,b) => Number(b.isDefault)-Number(a.isDefault));

  return <section className="bb-brands">
    <header><FiLayers/><div><h1>My Brands</h1>Manage your brand identities, pages and domains in one place.</div>{create}</header>
    <dl>{["Total Brands","Landing Pages","Direct Links","Connected Domains"].map((label,i) => {
      const Icon = icons[i];
      return <div key={label}><dt><Icon/>{label}</dt><dd>{i ? entries.reduce((sum,e)=>sum+e.counts[i-1],0) : entries.length}</dd></div>;
    })}</dl>
    <div className="bb-tools">
      <label><FiSearch/><input type="search" aria-label="Search brands" placeholder="Search brands by name, category or description..." value={search} onChange={e=>{setSearch(e.target.value);update("q",e.target.value)}}/></label>
      <select aria-label="Sort brands" value={sort} onChange={e=>{setSort(e.target.value);update("sort",e.target.value)}}>
        <option value="">⇅　Default first</option><option value="recent">Newest first</option><option value="name">Name A–Z</option><option value="pages">Most connected pages</option>
      </select>
      <div>{[FiGrid,FiList].map((Icon,i)=><button key={i} type="button" aria-label={i?"List view":"Grid view"} aria-pressed={list===!!i} onClick={()=>setList(!!i)}><Icon/></button>)}</div>
    </div>
    {!visible.length && !!entries.length && <p role="status">No matching brands.</p>}
    <div className={list?"bb-cards bb-list":"bb-cards"}>
      {visible.map(({id,brand,isDefault,counts,address,menu})=>{
        const name = brand.name || "Brand";
        const logo = brand.logo || brand.photo;
        return <article key={id} className={isDefault?"bb-default":""}>
          <div className="bb-cover">{brand.cover && <img alt="" src={brand.cover}/>}</div>
          <div className="bb-identity">
            <span>{logo ? <img alt="" src={logo}/> : name[0].toUpperCase()}</span>
            {isDefault && <small><FaCrown/> Default Brand</small>}
            {menu}
          </div>
          <h2>{name}</h2><p>{brand.category || "Category not set"}</p>
          <div className="bb-counts">{["Landing Page","Direct Links","Domains"].map((label,i)=>{
            const Icon=icons[i+1];
            return <div key={label}><Icon/><b>{counts[i]}</b>{label}{!i && counts[i]!==1 && "s"}</div>;
          })}</div>
          <Address url={address}/>
          <Link href={"/dashboard/brands-domains/"+id}><FiSettings/>Manage Brand<FiArrowRight/></Link>
        </article>;
      })}
      <aside><FiPlus/><h2>Create New Brand</h2><p>Build a separate identity<br/>for your next project.</p>{create}</aside>
    </div>
  </section>;
}
