"use server";
import {createAdminClient} from "@/lib/supabase/admin";
import {getCurrentUser} from "./current-user";
import {requireFeature} from "./features";
import {presets,choices,validate,type Design} from "@/lib/builder";

export async function suggestDesign(pageId:number,instruction:string,design:Design) {
  await requireFeature("pages");
  const user=await getCurrentUser();
  const gateway=process.env.STUDIO_PROVIDER_URL;
  const token=process.env.STUDIO_PROVIDER_TOKEN;
  if (!user || !gateway || !token || new URL(gateway).protocol!=="https:") throw Error("AI Studio unavailable");
  if(typeof instruction!=="string" || !instruction.trim() || instruction.length>1600) throw Error("Provide a shorter design brief.");
  validate(design);
  if(design.blocks.length>100) throw Error("This page is too large for AI Studio.");
  const db=createAdminClient();
  const {data:page}=await db.from("pages").select("workspace,is_published").eq("id",pageId).eq("user_id",user.id).is("deleted_at",null).single();
  if (!page || !["store","links"].includes(page.workspace)) throw Error("This page cannot use Studio.");
  const allowed=page.workspace==="store"?[2]:[0,1,3];
  if(design.blocks.some(b=>b.kind<4 && !allowed.includes(b.kind))) throw Error("Unexpected listing type");
  const blocks=design.blocks.map((block,index)=>({index,kind:block.kind,hidden:!!block.hidden,title:block.title?.slice(0,100),layouts:block.kind<4?choices(block.kind):[]}));
  const {error}=await db.rpc("reserve_studio_usage",{p_owner:user.id,p_creation:!page.is_published,p_credits:1});
  if (error) throw Error("Could not reserve AI allowance.");
  // The configured adapter receives design metadata only. It has no publishing or commerce tools.
  const response=await fetch(gateway,{method:"POST",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000),
    headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
    body:JSON.stringify({workspace:page.workspace,instruction,blocks,title:design.title,description:design.description,
      presets:Object.keys(presets),allowedFields:["title","description","preset","branding","gap","radius","order","hidden","layouts"]})});
  if (!response.ok) throw Error("Design provider unavailable");
  if (!response.body) throw Error("No Studio response");
  const reader=response.body.getReader();
  const decoder=new TextDecoder();
  let bytes=0;
  let raw="";
  try {
    for (;;) {
      const {value,done}=await reader.read();
      if(done)break;
      bytes+=value.length;
      if(bytes>16000)throw Error("Studio response too large");
      raw+=decoder.decode(value,{stream:true});
    }
    raw+=decoder.decode();
  }finally{await reader.cancel();}
  const result=JSON.parse(raw);
  const invalid=()=>{throw Error("Invalid Studio response")};
  if(!result || typeof result!=="object" || Array.isArray(result) || Object.keys(result).some(key=>!["title","description","preset","branding","gap","radius","order","hidden","layouts"].includes(key))) invalid();
  if (Object.keys(result).length===0) invalid();
  const patch:Partial<Design>={};
  for (const key of ["title","description"] as const) if(key in result){
    if(typeof result[key]!=="string" || /[<>]/.test(result[key])) invalid();
    patch[key]=result[key];
  }
  if ("branding" in result){
    if(typeof result.branding!=="boolean") invalid();
    patch.branding=result.branding;
  }
  if ("preset" in result){
    if (typeof result.preset!=="string" || !Object.hasOwn(presets,result.preset)) invalid();
    const [background,ink,accent,font]=presets[result.preset as keyof typeof presets];
    Object.assign(patch,{background,ink,accent,font});
  }
  for (const key of ["gap","radius"] as const) if (key in result){
    if(!Number.isInteger(result[key])||result[key]<0||result[key]>64) invalid();
    patch[key]=result[key];
  }
  const indices=blocks.map(b=>b.index);
  const order:number[]=result.order??indices;
  const hidden:number[]=result.hidden??[];
  for(const values of [order,hidden]){
    if(!Array.isArray(values)||new Set(values).size!==values.length||values.some(n=>!indices.includes(n))) invalid();
  }
  if (order.length!==indices.length) invalid();
  if ("layouts" in result && (!Array.isArray(result.layouts)||result.layouts.length!==indices.length)) invalid();
  patch.blocks=order.map(i=>{
    const original=design.blocks[i];
    const layout=result.layouts?.[i];
    if(layout!=null && !blocks[i].layouts.includes(layout)) invalid();
    return {...original,...(layout?{layout}:{}),...("hidden" in result?{hidden:hidden.includes(i)}:{})};
  });
  validate({...design,...patch});
  return patch;
}
