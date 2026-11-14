"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Platform = "youtube" | "instagram" | "facebook";
type Media = { id: string; name: string; kind: string; size_bytes: string; status: string; created_at: string; content_type: string };
type Account = { id: string; platform: Platform; name: string; status: string };
type Job = { id: string; account_id: string; media_id: string; platform: Platform; status: string; progress: number; message: string | null; published_url: string | null; created_at: string };
type Draft = { id: string; media_id: string; thumbnail_id: string | null; title: string; description: string; visibility: string; made_for_kids: boolean; account_ids: string[]; overrides: Record<string,{title?: string; description?: string}> };
type State = { media: Media[]; accounts: Account[]; jobs: Job[]; drafts: Draft[]; limit: number; used: number; plan: string | null; connections: Record<Platform,boolean>; workerOnline: boolean };
type Replacement = { candidates: Media[]; resolve: (ids: string[] | null) => void };
const labels = { youtube: "YouTube", instagram: "Instagram", facebook: "Facebook" };
const bytes = (value: number | string) => Number(value)>=1e9 ? `${+(Number(value)/1e9).toFixed(2)} GB` : `${+(Number(value)/1e6).toFixed(1)} MB`;
const field = "w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100";
const button = "inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-bold text-white transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50";
const secondary = "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50";
function Icon({name}:{name:string}) { return <span aria-hidden="true" className="material-symbols-outlined text-xl">{name}</span>; }
async function api(path:string, body?:unknown) {
  const response = await fetch(`/api/broadcast/${path}`, body === undefined ? {cache:"no-store"} : {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Something went wrong. Please try again.");
  return result;
}
export default function BroadcastStudio({userId}:{userId:number}) {
  const [data,setData] = useState<State | null>(null);
  const [tab,setTab] = useState("Create Post");
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [busy,setBusy] = useState(false);
  const [loading,setLoading] = useState(true);
  const [upload,setUpload] = useState<{name:string;percent:number;stage:string} | null>(null);
  const [replacement,setReplacement] = useState<Replacement | null>(null);
  const [review,setReview] = useState(false);
  const [postId,setPostId] = useState("");
  const [mediaId,setMediaId] = useState("");
  const [thumbnailId,setThumbnailId] = useState("");
  const [title,setTitle] = useState("");
  const [description,setDescription] = useState("");
  const [accountIds,setAccountIds] = useState<string[]>([]);
  const [visibility,setVisibility] = useState("public");
  const [madeForKids,setMadeForKids] = useState(false);
  const [overrides,setOverrides] = useState<Record<string,{title?:string;description?:string}>>({});
  const [frameTime,setFrameTime] = useState(0);
  const video = useRef<HTMLVideoElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const cancelled = useRef(false);
  const initialized = useRef(false);
  const refresh = useCallback(async () => {
    try { const result:State=await api("state"); setData(result);
      if(!initialized.current) { initialized.current=true; if(!result.accounts.length) setTab("Connected Accounts"); }
    } catch(e) { setError((e as Error).message); } finally {setLoading(false);}
  },[]);
  useEffect(()=>{void refresh(); const poll=setInterval(()=>void refresh(),10000); return ()=>clearInterval(poll);},[refresh]);
  useEffect(()=>{
    const params=new URLSearchParams(window.location.search);
    if(params.get("connectionError")) setError(params.get("connectionError")!);
    if(params.has("connected")) setNotice("Your accounts are connected. Choose a video to create your first post.");
  },[]);
  async function action(fn:()=>Promise<void>) {
    setBusy(true);setError("");setNotice("");
    try {await fn();await refresh();} catch(e) {setError((e as Error).message);} finally {setBusy(false);}
  }
  async function uploadFile(file:File,kind="video"):Promise<string> {
    const key=`broadcast-upload:${userId}:${kind}:${file.name}:${file.size}:${file.lastModified}`;
    let id=localStorage.getItem(key);
    let partSize=16*1024*1024;
    const complete=new Set<number>();
    setUpload({name:file.name,percent:0,stage:"Checking library space"});
    if(id) {
      try { const resumed=await api(`uploads/${id}/resume`,{});partSize=resumed.partSize;resumed.parts.forEach((p:{part:number})=>complete.add(p.part)); }
      catch {id=null;localStorage.removeItem(key);}
    }
    if(!id) {
      const payload={name:file.name,size:file.size,type:file.type || (file.name.toLowerCase().endsWith('.mkv') ? 'video/x-matroska' : 'video/mp4'),kind};
      let result=await api("uploads",payload);
      if(result.needsReplacement) {
        const ids=await new Promise<string[] | null>(resolve=>setReplacement({candidates:result.candidates,resolve}));
        if(!ids) throw new Error("Upload cancelled. Your existing videos were kept.");
        result=await api("uploads",{...payload,replaceIds:ids});
        if(result.needsReplacement) throw new Error("Your storage changed. Please try the upload again to review the updated replacement list.");
      }
      id=result.id;partSize=result.partSize;localStorage.setItem(key,id!);
    }
    const count=Math.ceil(file.size/partSize);
    for(let n=1;n<=count;n++) {
      if(cancelled.current) throw new Error("Upload paused. Select the same file again to resume within 24 hours.");
      if(!complete.has(n)) {
        let sent=false;
        for(let attempt=0;attempt<3 && !sent;attempt++) {
          const {url}=await api(`uploads/${id}/parts`,{part:n});
          try {const response=await fetch(url,{method:"PUT",body:file.slice((n-1)*partSize,Math.min(n*partSize,file.size))});if(!response.ok) throw new Error();sent=true;}
          catch {if(attempt===2) throw new Error("Upload interrupted. Select the same file to resume. If this persists, contact support to check storage access.");}
        }
      }
      setUpload({name:file.name,percent:Math.round(n/count*100),stage:"Uploading to your private library"});
    }
    await api(`uploads/${id}/complete`,{});localStorage.removeItem(key);
    return id!;
  }
  async function handleFiles(selected:FileList | File[]) {
    const list=Array.from(selected);cancelled.current=false;
    await action(async()=>{try {
      for(const file of list) {const id=await uploadFile(file);if(list.length===1) {setMediaId(id);setPostId("");setTitle(file.name.replace(/\.[^.]+$/,""));setTab("Create Post");}}
      setNotice(`${list.length} ${list.length===1 ? "video is" : "videos are"} ready in your library.`);
    } finally {setUpload(null);}});
  }
  async function save(publish=false) {
    const id=postId || crypto.randomUUID();setPostId(id);
    await api("posts",{id,mediaId,thumbnailId,title,description,accountIds,overrides,visibility,madeForKids,publish});
    setNotice(publish ? "Your posts are queued. You can leave this page; publishing continues in the background." : "Draft saved. You can return to it from your library.");
    if(publish) {setReview(false);setPostId("");setMediaId("");setTitle("");setDescription("");setThumbnailId("");setTab("Publishing History");}
  }
  function editDraft(draft:Draft) {
    setPostId(draft.id);setMediaId(draft.media_id);setThumbnailId(draft.thumbnail_id || "");setTitle(draft.title);setDescription(draft.description);
    setAccountIds(draft.account_ids);setVisibility(draft.visibility);setMadeForKids(draft.made_for_kids);setOverrides(draft.overrides);setTab("Create Post");
  }
  async function captureFrame() {
    const element=video.current;
    if(!element || element.readyState<2) throw new Error("Wait for the video preview to load.");
    const canvas=document.createElement("canvas");
    const scale=Math.min(1,1280/element.videoWidth);
    canvas.width=Math.round(element.videoWidth*scale);canvas.height=Math.round(element.videoHeight*scale);
    canvas.getContext("2d")!.drawImage(element,0,0,canvas.width,canvas.height);
    const blob=await new Promise<Blob | null>(resolve=>canvas.toBlob(resolve,"image/jpeg",0.85));
    if(!blob) throw new Error("Could not extract a frame. Try uploading a thumbnail.");
    try {setThumbnailId(await uploadFile(new File([blob],"video-cover.jpg",{type:"image/jpeg"}),"thumbnail"));}
    finally {setUpload(null);}
  }
  const selected=data?.media.find(m=>m.id===mediaId);
  const targets=data?.accounts.filter(a=>accountIds.includes(a.id)) || [];
  const readyVideos=data?.media.filter(m=>m.kind==='video' && m.status==='ready') || [];
  const usage=data?.limit ? Math.min(100,data.used/data.limit*100) : 0;
  return <div className="mx-auto max-w-7xl pb-12">
    <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
      <div><div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[.18em] text-primary"><Icon name="sensors"/>Your content, everywhere</div>
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Broadcast</h1><p className="mt-2 text-sm text-slate-500">One library. Your channels. A simpler way to publish.</p></div>
      <button className={button} disabled={busy || !data?.limit} onClick={()=>files.current?.click()}><Icon name="upload"/>Upload videos</button>
    </div>
    <input ref={files} type="file" accept="video/mp4,video/quicktime,video/webm,video/x-matroska,video/x-msvideo,.mkv" multiple className="hidden" onChange={e=>{if(e.target.files?.length) void handleFiles(e.target.files);e.target.value="";}}/>
    {error && <div role="alert" className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"><span>{error}</span><button aria-label="Dismiss error" onClick={()=>setError("")}><Icon name="close"/></button></div>}
    {notice && <p role="status" className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</p>}
    {data && <div className="mb-6 rounded-2xl border border-orange-100 bg-white p-5 shadow-sm"><div className="flex flex-wrap items-center justify-between gap-3 text-sm"><span className="flex items-center gap-2 font-bold text-slate-700"><Icon name="cloud"/>Media Library <span className="rounded-full bg-orange-50 px-3 py-1 text-xs capitalize text-primary">{data.plan || "No active plan"}</span></span><span className="text-slate-500"><strong className="text-slate-800">{bytes(data.used)}</strong> of {bytes(data.limit)} used <a href="/pricing" className="ml-3 font-semibold text-primary">Upgrade</a></span></div><div role="progressbar" aria-label="Storage used" aria-valuenow={Math.round(usage)} aria-valuemin={0} aria-valuemax={100} className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${usage>=100 ? 'bg-red-500' : 'bg-primary'}`} style={{width:`${usage}%`}}/></div><p className="mt-2 text-xs text-slate-400">Originals and saved thumbnails count toward your plan. Drafts and active posts are protected from automatic replacement.</p>{data.used>data.limit && <p className="mt-2 text-sm text-amber-700">Your library exceeds your current plan. Existing files are safe. Free space or upgrade before uploading.</p>}</div>}
    {upload && <div role="status" className="mb-6 rounded-2xl bg-slate-900 p-5 text-white"><div className="flex justify-between gap-4"><div><p className="text-sm font-bold">{upload.name}</p><p className="mt-1 text-xs text-slate-300">{upload.stage} · {upload.percent}%</p></div><button className="text-xs underline" onClick={()=>{cancelled.current=true;}}>Pause after this part</button></div><div className="mt-3 h-1.5 rounded-full bg-slate-700"><div className="h-full rounded-full bg-orange-400" style={{width:`${upload.percent}%`}}/></div></div>}
    <nav aria-label="Broadcast sections" className="mb-7 flex flex-wrap gap-2 border-b border-slate-200 pb-3">{["Create Post","Media Library","Connected Accounts","Publishing History"].map(name=><button key={name} onClick={()=>setTab(name)} className={`rounded-xl px-4 py-2.5 text-sm font-bold transition ${tab===name ? 'bg-primary text-white shadow-sm' : 'text-slate-500 hover:bg-white'}`}>{name}{name==='Connected Accounts' && data ? ` (${data.accounts.length})` : ''}</button>)}</nav>
    {loading ? <div className="rounded-2xl bg-white p-12 text-center text-slate-500">Loading your Broadcast workspace…</div> : !data ? <button className={secondary} onClick={()=>void refresh()}>Try loading again</button> : <>
    {!data.workerOnline && <p className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">Publishing is temporarily offline. You can manage your library and save drafts. Posting becomes available when processing is online.</p>}
    {tab==='Create Post' && <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-6"><section className="rounded-2xl border border-orange-100 bg-white p-6 shadow-sm"><h2 className="mb-5 flex items-center gap-3 text-lg font-bold"><span className="flex size-7 items-center justify-center rounded-full bg-orange-50 text-sm text-primary">1</span>Choose your video</h2>
        <select aria-label="Library video" className={field} value={mediaId} onChange={e=>{setMediaId(e.target.value);setPostId("");const item=data.media.find(m=>m.id===e.target.value);if(item && !title) setTitle(item.name.replace(/\.[^.]+$/,""));}}><option value="">Select a video from your library</option>{readyVideos.map(m=><option key={m.id} value={m.id}>{m.name} · {bytes(m.size_bytes)}</option>)}</select>
        {!readyVideos.length && <div onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(!busy && data.limit) void handleFiles(e.dataTransfer.files);}} className="mt-4 rounded-2xl border-2 border-dashed border-orange-200 bg-orange-50/40 px-6 py-10 text-center"><Icon name="video_library"/><p className="mt-3 font-semibold text-slate-700">Drop your videos here</p><p className="mt-1 text-sm text-slate-500">Upload once, then publish to your selected channels.</p><button disabled={busy || !data.limit} className={`${secondary} mt-4`} onClick={()=>files.current?.click()}>Browse files</button></div>}
        {selected && <div className="mt-4 overflow-hidden rounded-xl bg-slate-950"><video ref={video} crossOrigin="anonymous" controls preload="metadata" src={`/api/broadcast/media/${mediaId}/preview`} className="max-h-80 w-full" onTimeUpdate={e=>setFrameTime(e.currentTarget.currentTime)}/></div>}
      </section>
      <section className="rounded-2xl border border-orange-100 bg-white p-6 shadow-sm"><h2 className="mb-5 flex items-center gap-3 text-lg font-bold"><span className="flex size-7 items-center justify-center rounded-full bg-orange-50 text-sm text-primary">2</span>Make it yours</h2>
        <label className="mb-2 block text-sm font-semibold text-slate-700" htmlFor="broadcast-title">Title</label><input id="broadcast-title" className={field} value={title} maxLength={500} onChange={e=>setTitle(e.target.value)} placeholder="Give your video a title"/>
        <label className="mb-2 mt-5 block text-sm font-semibold text-slate-700" htmlFor="broadcast-description">Description / caption</label><textarea id="broadcast-description" className={field} rows={6} value={description} maxLength={65000} onChange={e=>setDescription(e.target.value)} placeholder="Tell your audience about this video…"/>
        <div className="mt-5"><p className="mb-2 text-sm font-semibold text-slate-700">Thumbnail / Reel cover</p><div className="flex flex-wrap items-center gap-3"><label className={`${secondary} cursor-pointer`}>Upload image<input className="hidden" type="file" accept="image/jpeg,image/png" disabled={busy} onChange={e=>{const file=e.target.files?.[0];if(file) void action(async()=>{try {setThumbnailId(await uploadFile(file,'thumbnail'));} finally {setUpload(null);}});e.target.value="";}}/></label><button disabled={!selected || busy} className={secondary} onClick={()=>void action(captureFrame)}>Use frame at {Math.floor(frameTime)}s</button>{thumbnailId && <button onClick={()=>setThumbnailId("")} className="text-xs text-slate-500 underline">Remove cover</button>}</div>{thumbnailId ? <img alt="Selected cover" src={`/api/broadcast/media/${thumbnailId}/preview`} className="mt-3 max-h-40 rounded-lg"/> : <p className="mt-2 text-xs text-slate-400">Pause the preview to pick a frame, or upload a JPEG/PNG up to 2 MB. A frame is generated automatically if no cover is selected.</p>}</div>
      </section></div>
      <aside className="space-y-6"><section className="rounded-2xl border border-orange-100 bg-white p-6 shadow-sm"><h2 className="mb-2 flex items-center gap-3 text-lg font-bold"><span className="flex size-7 items-center justify-center rounded-full bg-orange-50 text-sm text-primary">3</span>Where to publish</h2><p className="mb-5 text-xs text-slate-500">Choose the exact accounts for this video.</p>
        {!data.accounts.length && <button className={secondary} onClick={()=>setTab('Connected Accounts')}>Connect your first account</button>}
        <div className="space-y-3">{data.accounts.map(a=><div key={a.id}><label className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 ${accountIds.includes(a.id) ? 'border-orange-300 bg-orange-50' : 'border-slate-200'}`}><input type="checkbox" className="accent-orange-500" disabled={a.status!=='connected'} checked={accountIds.includes(a.id)} onChange={e=>setAccountIds(ids=>e.target.checked ? [...ids,a.id] : ids.filter(id=>id!==a.id))}/><div className="min-w-0"><p className="truncate text-sm font-bold text-slate-800">{a.name}</p><p className="text-xs text-slate-500">{labels[a.platform]}{a.status==='reconnect' ? ' · Reconnect required' : ''}</p></div></label>{accountIds.includes(a.id) && <details className="mt-2 text-xs text-slate-500"><summary className="cursor-pointer">Customize for {labels[a.platform]}</summary><label className="mt-2 block">Title<input className={`${field} mt-1`} placeholder={title || 'Use shared title'} value={overrides[a.id]?.title ?? ''} onChange={e=>setOverrides(old=>({...old,[a.id]:{...old[a.id],title:e.target.value || undefined}}))}/></label><label className="mt-2 block">Description / caption<textarea className={`${field} mt-1`} rows={3} placeholder="Use shared description" value={overrides[a.id]?.description ?? ''} onChange={e=>setOverrides(old=>({...old,[a.id]:{...old[a.id],description:e.target.value || undefined}}))}/></label></details>}</div>)}</div>
        <label className="mb-2 mt-5 block text-xs font-bold text-slate-600" htmlFor="broadcast-visibility">Visibility</label><select id="broadcast-visibility" className={field} value={visibility} onChange={e=>setVisibility(e.target.value)}><option value="public">Public</option><option value="unlisted">Unlisted (YouTube only)</option><option value="private">Private (YouTube only)</option></select>
        {targets.some(a=>a.platform==='youtube') && <label className="mt-4 flex items-start gap-2 text-xs text-slate-600"><input type="checkbox" className="mt-0.5 accent-orange-500" checked={madeForKids} onChange={e=>setMadeForKids(e.target.checked)}/>This video is made for kids (YouTube audience setting)</label>}
        <div className="mt-6 space-y-3 border-t border-slate-100 pt-5"><button className={`${button} w-full`} disabled={busy || !selected || !title.trim() || !targets.length || !data.workerOnline} onClick={()=>setReview(true)}><Icon name="send"/>Review & publish</button><button className={`${secondary} w-full`} disabled={busy || !selected} onClick={()=>void action(()=>save())}>Save draft</button></div>
      </section><div className="rounded-2xl bg-orange-50 p-5 text-xs leading-relaxed text-orange-900"><p className="mb-1 font-bold">Instagram, handled.</p>High-bitrate videos are automatically optimized for Instagram. Your original stays in the library.</div></aside>
    </div>}
    {tab==='Media Library' && <div><div className="mb-5 flex items-center justify-between"><h2 className="text-xl font-bold text-slate-900">Your media <span className="text-sm font-normal text-slate-400">({data.media.length})</span></h2><p className="text-xs text-slate-500">Private to your account</p></div>{!data.media.length ? <Empty icon="video_library" title="Your library starts here" text="Upload a video to create your first broadcast."/> : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{data.media.map(m=><article key={m.id} className="overflow-hidden rounded-2xl border border-orange-100 bg-white shadow-sm"><div className="flex h-32 items-center justify-center bg-gradient-to-br from-orange-50 to-slate-100 text-orange-400"><span className="material-symbols-outlined text-5xl">{m.kind==='video' ? 'smart_display' : 'image'}</span></div><div className="p-5"><p className="truncate font-bold text-slate-800" title={m.name}>{m.name}</p><p className="mt-1 text-xs text-slate-500">{bytes(m.size_bytes)} · {m.status==='ready' ? new Date(m.created_at).toLocaleDateString() : 'Upload incomplete'}</p><div className="mt-4 flex flex-wrap gap-2">{m.status==='ready' && m.kind==='video' && <button className={secondary} disabled={busy} onClick={()=>{setMediaId(m.id);setPostId('');setTitle(m.name.replace(/\.[^.]+$/,''));setTab('Create Post');}}>Create post</button>}{m.status==='uploading' && <button className={secondary} disabled={busy} onClick={()=>files.current?.click()}>Select same file to resume</button>}<button aria-label={`Delete ${m.name}`} className="ml-auto p-2 text-slate-400 hover:text-red-600 disabled:opacity-50" disabled={busy} onClick={()=>{if(window.confirm(`Delete “${m.name}” from your library? Published social posts will remain available. Drafts using this file will need another upload.`)) void action(async()=>{await api(`media/${m.id}/delete`,{});if(mediaId===m.id)setMediaId('');});}}><Icon name="delete"/></button></div></div></article>)}</div>}
      {!!data.drafts.length && <section className="mt-8"><h2 className="mb-4 text-xl font-bold">Saved drafts</h2><div className="space-y-3">{data.drafts.map(d=><button key={d.id} onClick={()=>editDraft(d)} className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-white p-4 text-left"><span className="font-semibold text-slate-700">{d.title || 'Untitled draft'}</span><Icon name="edit"/></button>)}</div></section>}
    </div>}
    {tab==='Connected Accounts' && <div><div className="mb-7"><h2 className="text-xl font-bold text-slate-900">Connect your channels</h2><p className="mt-2 text-sm text-slate-500">Authorize your accounts securely, then choose where each video goes.</p></div><div className="grid gap-5 lg:grid-cols-3">{(['instagram','facebook','youtube'] as Platform[]).map(platform=><section key={platform} className="rounded-2xl border border-orange-100 bg-white p-6 shadow-sm"><div className={`mb-5 flex size-12 items-center justify-center rounded-xl font-black text-white ${platform==='instagram' ? 'bg-gradient-to-tr from-orange-400 to-pink-600' : platform==='facebook' ? 'bg-blue-600' : 'bg-red-600'}`}>{platform==='instagram' ? 'IG' : platform==='facebook' ? 'f' : '▶'}</div><h3 className="text-lg font-bold text-slate-900">{labels[platform]}</h3><p className="mb-5 mt-2 min-h-10 text-xs leading-relaxed text-slate-500">{platform==='instagram' ? 'Professional accounts linked to a Facebook Page. Publish videos as Reels.' : platform==='facebook' ? 'Connect the Facebook Pages you manage.' : 'Connect your YouTube channel with secure Google sign-in.'}</p>{data.connections[platform] ? <a href={`/api/broadcast/oauth/${platform}`} className={secondary}>Connect {labels[platform]}</a> : <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-500">Connection setup pending. The administrator must configure this platform before accounts can connect.</div>}</section>)}</div><section className="mt-8"><h2 className="mb-4 text-lg font-bold">Connected destinations</h2>{!data.accounts.length ? <Empty icon="link" title="No accounts connected yet" text="Start with any platform above. You can connect more than one account."/> : <div className="space-y-3">{data.accounts.map(a=><div key={a.id} className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-white p-4"><div className="flex-1"><p className="font-bold text-slate-800">{a.name}</p><p className="mt-1 text-xs text-slate-500">{labels[a.platform]} · {a.status==='connected' ? 'Connected' : 'Reconnect required'}</p></div>{a.status==='reconnect' && <a className={secondary} href={`/api/broadcast/oauth/${a.platform}`}>Reconnect</a>}<button className="text-xs font-semibold text-slate-500 underline" disabled={busy} onClick={()=>{if(window.confirm(`Disconnect ${a.name}? Existing social posts will remain available.`))void action(async()=>{await api(`accounts/${a.id}/disconnect`,{});setAccountIds(ids=>ids.filter(id=>id!==a.id));});}}>Disconnect</button></div>)}</div>}</section></div>}
    {tab==='Publishing History' && <div><h2 className="mb-5 text-xl font-bold">Your publishing activity</h2>{!data.jobs.length ? <Empty icon="send" title="Ready when you are" text="Your publishing progress and links will appear here after you submit a post."/> : <div className="space-y-4">{data.jobs.map(j=><article key={j.id} className="rounded-2xl border border-orange-100 bg-white p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-bold text-slate-800">{data.media.find(m=>m.id===j.media_id)?.name || 'Library video'}</p><p className="mt-1 text-xs text-slate-500">{labels[j.platform]} · {data.accounts.find(a=>a.id===j.account_id)?.name || 'Connected destination'} · {new Date(j.created_at).toLocaleString()}</p></div><span className={`rounded-full px-3 py-1 text-xs font-bold capitalize ${j.status==='published' ? 'bg-emerald-50 text-emerald-700' : ['failed','needs_attention'].includes(j.status) ? 'bg-red-50 text-red-700' : 'bg-orange-50 text-primary'}`}>{j.status.replaceAll('_',' ')}</span></div>{!['published','failed','needs_attention'].includes(j.status) && <div className="mt-4 h-1.5 rounded-full bg-slate-100"><div className="h-full rounded-full bg-primary" style={{width:`${j.progress}%`}}/></div>}{j.message && <p className="mt-3 text-sm text-slate-600">{j.message}</p>}<div className="mt-3 flex gap-3">{j.published_url && <a href={j.published_url} target="_blank" rel="noopener noreferrer" className="text-sm font-bold text-primary">View post ↗</a>}{j.status==='failed' && <button className={secondary} disabled={busy || !data.workerOnline} onClick={()=>void action(async()=>{await api(`jobs/${j.id}/retry`,{});})}>Retry this destination</button>}</div></article>)}</div>}</div>}
    </>}
    {replacement && <Modal title="Make room for your new upload" onClose={()=>{replacement.resolve(null);setReplacement(null);}}><p className="text-sm leading-relaxed text-slate-600">Your library does not have enough space. Continuing will permanently remove these older published videos from your R2 library. Their social posts and publishing history remain available.</p><ul className="my-5 space-y-2">{replacement.candidates.map(m=><li key={m.id} className="flex justify-between gap-3 rounded-lg bg-slate-50 p-3 text-sm"><span className="truncate">{m.name}</span><span className="shrink-0 text-slate-500">{bytes(m.size_bytes)}</span></li>)}</ul><p className="mb-5 text-xs text-slate-500">Drafts and active posts are protected. You can also cancel and upgrade your plan.</p><div className="flex flex-wrap justify-end gap-3"><button className={secondary} onClick={()=>{replacement.resolve(null);setReplacement(null);}}>Keep my videos</button><button className={button} onClick={()=>{replacement.resolve(replacement.candidates.map(m=>m.id));setReplacement(null);}}>Replace older videos & upload</button></div></Modal>}
    {review && <Modal title="Review your broadcast" onClose={()=>setReview(false)}><p className="mb-5 text-sm text-slate-500">This will publish the selected video to the accounts below.</p><p className="rounded-xl bg-slate-50 p-4 text-sm font-bold">{selected?.name}</p>{targets.map(a=><div key={a.id} className="mt-4 border-b border-slate-100 pb-4"><p className="text-xs font-bold text-primary">{labels[a.platform]} · {a.name}</p><p className="mt-2 break-words font-semibold">{overrides[a.id]?.title ?? title}</p><p className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words text-sm text-slate-500">{overrides[a.id]?.description ?? description}</p></div>)}<p className="my-5 text-xs text-slate-500">Visibility: {visibility}. Cover: {thumbnailId ? 'Your selected thumbnail' : 'Automatically generated frame'}. {targets.some(a=>a.platform==='youtube') ? `YouTube audience: ${madeForKids ? 'Made for kids' : 'Not made for kids'}.` : ''} Instagram optimization runs automatically when needed.</p><div className="flex justify-end gap-3"><button className={secondary} disabled={busy} onClick={()=>setReview(false)}>Back to editing</button><button className={button} disabled={busy} onClick={()=>void action(()=>save(true))}>{busy ? 'Submitting…' : `Publish to ${targets.length} ${targets.length===1 ? 'account' : 'accounts'}`}</button></div></Modal>}
  </div>;
}
function Empty({icon,title,text}:{icon:string;title:string;text:string}) {return <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-6 py-14 text-center"><div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl bg-orange-50 text-primary"><Icon name={icon}/></div><h3 className="font-bold text-slate-800">{title}</h3><p className="mt-2 text-sm text-slate-500">{text}</p></div>;}
function Modal({title,children,onClose}:{title:string;children:React.ReactNode;onClose:()=>void}) {
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const d=ref.current;d?.showModal();return()=>d?.close();},[]);
  return <dialog ref={ref} onCancel={e=>{e.preventDefault();onClose();}} className="m-auto max-h-[85vh] w-[min(600px,92vw)] overflow-auto rounded-2xl bg-white p-6 shadow-2xl backdrop:bg-slate-900/50"><div className="mb-5 flex items-center justify-between gap-3"><h2 className="text-xl font-bold text-slate-900">{title}</h2><button aria-label="Close dialog" onClick={onClose}><Icon name="close"/></button></div>{children}</dialog>;
}
