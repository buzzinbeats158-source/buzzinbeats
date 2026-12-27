"use client";
import {useState} from "react";
import {useRouter} from "next/navigation";
import {suggestLink} from "@/lib/listing-url";

export default function LinkPaste({add,prepare}:{add:(form:FormData)=>Promise<void>;prepare:()=>Promise<boolean>}){
 const [input,setInput]=useState("");
 const [busy,setBusy]=useState(false);
 const [status,setStatus]=useState("");
 const router=useRouter();
 return <details>
   <summary className="cursor-pointer font-semibold">Add multiple external links</summary>
   <p className="mt-2 text-xs leading-5 text-slate-500">Add one destination per line. Each line becomes an external link on this page. Add a title after the URL, separated by a space, or we’ll suggest one.</p>
   <label className="sr-only">Links to add to this page
    <textarea className="w-full rounded-lg border p-2" maxLength={12000} value={input} disabled={busy}
      onChange={event=>setInput(event.target.value)} placeholder="https://example.org My website"/>
   </label>
   <button disabled={!input.trim()||busy} onClick={async ()=>{
     if (busy || !await prepare())return;
     const lines=input.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
     let count=0;
     setBusy(true);
     try {
       const items=lines.map(line=>{
         const [url,...words]=line.split(/\s+/);
         const normalized = /^[a-z][a-z\d+.-]*:\/\//i.test(url) ? url : `https://${url}`;
         const suggestion=suggestLink(normalized);
         return {url:normalized,title:(words.join(" ")||suggestion).slice(0,50)};
       });
       for (const item of items) {
         const form=new FormData();
         form.set("title",item.title);
         form.set("destination_url",item.url);
         await add(form);
         count++;
       }
       setStatus("Added "+count+" links. Review before publishing.");
     }catch{setStatus("Added "+count+". Check your remaining URLs and allowance.");}
     finally{
       setInput(lines.slice(count).join("\n"));
       setBusy(false);
       if(count)router.refresh();
     }
   }}>{busy?"Adding…":"Add links to page"}</button>
   <p role="status">{status}</p>
 </details>;
}
