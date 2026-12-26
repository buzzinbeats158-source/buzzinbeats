#!/usr/bin/env node
// Dedicated Node worker; never run inside a serverless request handler.
import 'dotenv/config';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local', quiet: true });
import { Pool } from 'pg';
import { S3Client, GetObjectCommand, PutObjectCommand, DeleteObjectCommand, AbortMultipartUploadCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { spawn } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { createWriteStream } from 'node:fs';
import { mkdtemp, rm, stat, open, readFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { decrypt, encrypt, needsInstagramConversion, instagramFFmpegArgs } from '../src/lib/broadcast/core.mjs';
import databaseCA from '../src/lib/broadcast/database-ca.mjs';

const db = new Pool({ connectionString: process.env.SUPABASE_DB_URL,
  ssl: { rejectUnauthorized: true, ca: process.env.BROADCAST_DB_CA || databaseCA }, max: 4 });
const s3 = new S3Client({ region: 'auto', endpoint: process.env.R2_ENDPOINT,
  credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY } });
const bucket = process.env.BROADCAST_R2_BUCKET || process.env.R2_PRIVATE_BUCKET;
const graph = `https://graph.facebook.com/${process.env.BROADCAST_META_API_VERSION || 'v26.0'}`;
const graphVideo = graph.replace('graph.facebook.com', 'graph-video.facebook.com');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let stopping = false;
let current = null;
const heartbeat = setInterval(async () => {
  try {
    await db.query('insert into broadcast_private.worker_health(id,last_seen) values(1,now()) on conflict(id) do update set last_seen=now()');
    if (current) await db.query('update public.broadcast_jobs set locked_at=now() where id=$1',[current]);
  } catch { console.error('Broadcast heartbeat failed; check database connectivity.'); }
}, 20000);
process.on('SIGTERM', () => { stopping = true; });
process.on('SIGINT', () => { stopping = true; });

class Attention extends Error {}
class ProviderError extends Error {
  constructor(message, retryable = false, reconnect = false) { super(message); this.retryable=retryable; this.reconnect=reconnect; }
}
async function request(url, options = {}) {
  let response;
  try { response = await fetch(url, { ...options, signal: AbortSignal.timeout(120000) }); }
  catch { throw new ProviderError('The platform connection was interrupted.', true); }
  return response;
}
async function data(response) {
  let result;
  try { result = await response.json(); } catch { throw new ProviderError('The platform returned an unreadable response.', response.status>=500); }
  if (!response.ok || result.error) {
    const code = result.error?.code;
    throw new ProviderError(code===190 || response.status===401 ? 'Reconnect this account to restore publishing access.' :
      'The platform rejected this request. Check permissions, media requirements, and platform limits.',
      response.status===429 || response.status>=500 || result.error?.is_transient===true, code===190 || response.status===401);
  }
  return result;
}
async function update(job, status, progress, message=null) {
  await db.query('update public.broadcast_jobs set status=$2,progress=$3,message=$4,updated_at=now(),locked_at=now() where id=$1',[job.id,status,progress,message]);
  job.status=status;
}
async function checkpoint(job, patch) {
  job.checkpoint={...job.checkpoint,...patch};
  await db.query('update public.broadcast_jobs set checkpoint=$2,updated_at=now() where id=$1',[job.id,JSON.stringify(job.checkpoint)]);
}
async function download(key, target) {
  const result=await s3.send(new GetObjectCommand({Bucket:bucket,Key:key}));
  await pipeline(result.Body,createWriteStream(target));
}
const signed = key => getSignedUrl(s3,new GetObjectCommand({Bucket:bucket,Key:key}),{expiresIn:21600});
function command(binary, args, timeout=1800000) {
  return new Promise((resolve,reject)=>{
    const child=spawn(binary,args,{windowsHide:true,stdio:['ignore','pipe','pipe']});
    let output=''; let errors='';
    const timer=setTimeout(()=>child.kill(),timeout);
    child.stdout.on('data',value=>{output+=value;});
    child.stderr.on('data',value=>{errors=(errors+value).slice(-4000);});
    child.on('error',()=>{clearTimeout(timer);reject(new Error('Video processing tools are unavailable.'));});
    child.on('close',code=>{clearTimeout(timer);code===0 ? resolve(output) : reject(new Error('Video processing failed. The file may be damaged or unsupported.'));});
  });
}
async function probe(file) { return JSON.parse(await command(process.env.FFPROBE_PATH || 'ffprobe',['-v','error','-protocol_whitelist','file','-format_whitelist','mov,matroska,webm,avi','-show_format','-show_streams','-of','json',file],60000)); }
async function token(account) {
  const credentials=decrypt(account.encrypted,process.env.BROADCAST_TOKEN_KEY);
  if (account.platform==='youtube' && (!credentials.expires_at || credentials.expires_at<Date.now()+60000)) {
    const refreshed=await data(await request('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({
      client_id:process.env.BROADCAST_GOOGLE_CLIENT_ID,client_secret:process.env.BROADCAST_GOOGLE_CLIENT_SECRET,
      refresh_token:credentials.refresh_token,grant_type:'refresh_token'})}));
    Object.assign(credentials,refreshed,{expires_at:Date.now()+refreshed.expires_in*1000});
    await db.query('update broadcast_private.credentials set encrypted=$2,updated_at=now() where account_id=$1',[account.id,encrypt(credentials,process.env.BROADCAST_TOKEN_KEY)]);
  }
  return credentials.access_token;
}
async function thumbnail(job,dir,file,info) {
  if(job.payload.thumbnail_id) {
    const row=(await db.query("select object_key from public.broadcast_media where id=$1 and user_id=$2 and kind='thumbnail' and status='ready'",[job.payload.thumbnail_id,job.user_id])).rows[0];
    if(!row) throw new Error('The selected thumbnail is no longer available.');
    const raw=path.join(dir,'thumbnail-source'); await download(row.object_key,raw);
    const output=path.join(dir,'thumbnail.jpg');
    // Inspect/decode the image rather than trusting browser MIME metadata.
    await command(process.env.FFMPEG_PATH || 'ffmpeg',['-y','-protocol_whitelist','file','-format_whitelist','jpeg_pipe,png_pipe,image2','-i',raw,'-frames:v','1','-vf','scale=1280:720:force_original_aspect_ratio=decrease','-q:v','3',output],60000);
    return output;
  }
  const output=path.join(dir,'thumbnail.jpg');
  await command(process.env.FFMPEG_PATH || 'ffmpeg',['-y','-protocol_whitelist','file','-format_whitelist','mov,matroska,webm,avi','-ss',String(Math.min(1,Number(info.format.duration)/2)),'-i',file,'-frames:v','1','-vf','scale=1280:720:force_original_aspect_ratio=decrease','-q:v','3',output],60000);
  return output;
}
async function instagram(job,account,access,file,info,cover) {
  const duration=Number(info.format.duration);
  if(duration<3 || duration>900) throw new Error('Instagram videos must be between 3 seconds and 15 minutes. Choose a shorter clip; the original was preserved.');
  let key=job.object_key;
  if(needsInstagramConversion(info)) {
    await update(job,'preparing',10,'Optimizing for Instagram');
    const optimized=path.join(path.dirname(file),'instagram.mp4');
    await command(process.env.FFMPEG_PATH || 'ffmpeg',instagramFFmpegArgs(file,optimized,duration));
    const converted=await probe(optimized);
    if(needsInstagramConversion(converted)) throw new Error('Instagram optimization did not meet the publishing requirements.');
    key=`broadcast/${job.user_id}/temporary/${job.id}/instagram.mp4`;
    const handle=await open(optimized,'r');
    try { await s3.send(new PutObjectCommand({Bucket:bucket,Key:key,Body:handle.createReadStream(),ContentLength:(await stat(optimized)).size,ContentType:'video/mp4'})); }
    finally { await handle.close(); }
  }
  if(!job.checkpoint.container) {
    const coverKey=`broadcast/${job.user_id}/temporary/${job.id}/cover.jpg`;
    await s3.send(new PutObjectCommand({Bucket:bucket,Key:coverKey,Body:await readFile(cover),ContentType:'image/jpeg'}));
    const result=await data(await request(`${graph}/${account.external_id}/media`,{method:'POST',headers:{Authorization:`Bearer ${access}`},body:new URLSearchParams({
      media_type:'REELS',video_url:await signed(key),cover_url:await signed(coverKey),caption:`${job.payload.title}\n\n${job.payload.description}`.trim(),share_to_feed:'true'})}));
    if(!result.id) throw new Error('Instagram did not return a processing ID.');
    await checkpoint(job,{container:result.id});
  }
  await update(job,'processing',70,'Instagram is processing your video');
  for(let n=0;n<180;n++) {
    const status=await data(await request(`${graph}/${job.checkpoint.container}?fields=status_code,status`,{headers:{Authorization:`Bearer ${access}`}}));
    if(status.status_code==='PUBLISHED') {
      if(job.checkpoint.external_id) return {id:job.checkpoint.external_id,url:job.checkpoint.published_url};
      throw new Attention('Instagram reports this container as published. Check the account before attempting another post.');
    }
    if(status.status_code==='FINISHED') break;
    if(['ERROR','EXPIRED'].includes(status.status_code)) { await checkpoint(job,{container:null}); throw new Error('Instagram could not process the video. Your original is safe; retry this destination.'); }
    if(n===179) throw new ProviderError('Instagram is still processing. The saved container will be checked again.',true);
    await pause(5000);
  }
  if(job.checkpoint.publish_started) throw new Attention('Instagram publishing was interrupted. Check the account to confirm whether the post is live before creating another post.');
  await checkpoint(job,{publish_started:true});
  await update(job,'publishing',95);
  let result;
  try { result=await data(await request(`${graph}/${account.external_id}/media_publish`,{method:'POST',headers:{Authorization:`Bearer ${access}`},body:new URLSearchParams({creation_id:job.checkpoint.container})})); }
  catch { throw new Attention('Instagram did not confirm publishing. Check the account before creating another post.'); }
  if(!result.id) throw new Attention('Instagram did not return the published post ID. Check the account.');
  let url=null;
  try { url=(await data(await request(`${graph}/${result.id}?fields=permalink`,{headers:{Authorization:`Bearer ${access}`}}))).permalink; } catch {}
  await checkpoint(job,{external_id:result.id,published_url:url});
  return {id:result.id,url};
}
async function youtube(job,account,access,file,cover) {
  const headers={Authorization:`Bearer ${access}`};
  const identity=await data(await request('https://www.googleapis.com/youtube/v3/channels?part=id&mine=true',{headers}));
  if(!identity.items?.some(item=>item.id===account.external_id)) throw new Error('The authorized YouTube channel does not match the selected destination. Reconnect this channel.');
  const size=(await stat(file)).size;
  if(!job.checkpoint.session) {
    const response=await request('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',{method:'POST',
      headers:{...headers,'Content-Type':'application/json','X-Upload-Content-Length':String(size),'X-Upload-Content-Type':job.content_type},
      body:JSON.stringify({snippet:{title:job.payload.title,description:job.payload.description,categoryId:'22'},status:{privacyStatus:job.payload.visibility,selfDeclaredMadeForKids:job.payload.made_for_kids}})});
    if(!response.ok) await data(response);
    const session=response.headers.get('location');
    if(!session || new URL(session).hostname!=='www.googleapis.com') throw new Error('YouTube did not return a valid upload session.');
    await checkpoint(job,{session});
  }
  const session=job.checkpoint.session;
  if(new URL(session).hostname!=='www.googleapis.com') throw new Error('Invalid YouTube upload session.');
  let offset=0; let result=null;
  // Query the session before every continuation, including crash recovery.
  const status=await request(session,{method:'PUT',headers:{...headers,'Content-Length':'0','Content-Range':`bytes */${size}`}});
  if(status.ok) result=await data(status);
  else if(status.status===308) offset=Number(status.headers.get('range')?.split('-')[1] || -1)+1;
  else if(status.status===404 || status.status===410) throw new Attention('The YouTube upload session expired. Check YouTube Studio before creating a replacement post.');
  else await data(status);
  const handle=await open(file,'r');
  try {
    while(!result && offset<size) {
      await update(job,'uploading',Math.min(90,20+Math.round(offset/size*70)),'Uploading to YouTube');
      const chunk=Buffer.alloc(Math.min(8*1024*1024,size-offset));
      const {bytesRead}=await handle.read(chunk,0,chunk.length,offset);
      const response=await request(session,{method:'PUT',headers:{...headers,'Content-Type':job.content_type,'Content-Length':String(bytesRead),'Content-Range':`bytes ${offset}-${offset+bytesRead-1}/${size}`},body:chunk.subarray(0,bytesRead)});
      if(response.status===308) offset=Number(response.headers.get('range')?.split('-')[1] || offset+bytesRead-1)+1;
      else result=await data(response);
    }
  } finally { await handle.close(); }
  if(!result?.id) throw new Attention('YouTube did not confirm the video ID. Check YouTube Studio.');
  await checkpoint(job,{external_id:result.id,published_url:`https://www.youtube.com/watch?v=${result.id}`});
  await update(job,'processing',95,'Applying thumbnail and checking YouTube processing');
  if(!job.checkpoint.thumbnail_done) {
    await data(await request(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${result.id}`,{method:'POST',headers:{...headers,'Content-Type':'image/jpeg'},body:await readFile(cover)}));
    await checkpoint(job,{thumbnail_done:true});
  }
  for(let n=0;n<120;n++) {
    const video=await data(await request(`https://www.googleapis.com/youtube/v3/videos?part=status,processingDetails&id=${result.id}`,{headers}));
    const item=video.items?.[0];
    if(item?.processingDetails?.processingStatus==='succeeded' || item?.status?.uploadStatus==='processed') return {id:result.id,url:`https://www.youtube.com/watch?v=${result.id}`};
    if(['failed','terminated'].includes(item?.processingDetails?.processingStatus) || ['failed','rejected','deleted'].includes(item?.status?.uploadStatus)) throw new Attention('YouTube received the upload but rejected processing. Review it in YouTube Studio.');
    await pause(5000);
  }
  throw new ProviderError('YouTube is still processing your saved upload. Status will be checked again.',true);
}
async function facebook(job,account,access,file,cover) {
  const headers={Authorization:`Bearer ${access}`};
  const url=`${graphVideo}/${account.external_id}/videos`;
  const size=(await stat(file)).size;
  if(!job.checkpoint.session) {
    const start=await data(await request(url,{method:'POST',headers,body:new URLSearchParams({upload_phase:'start',file_size:String(size)})}));
    if(!start.video_id || !start.upload_session_id) throw new Error('Facebook did not return an upload session.');
    await checkpoint(job,{session:start.upload_session_id,external_id:start.video_id,start:Number(start.start_offset),end:Number(start.end_offset)});
  }
  const handle=await open(file,'r');
  try {
    while(job.checkpoint.start<job.checkpoint.end) {
      const start=job.checkpoint.start,end=job.checkpoint.end;
      if(end-start>32*1024*1024) throw new Error('Facebook requested an oversized upload chunk.');
      const chunk=Buffer.alloc(end-start); await handle.read(chunk,0,chunk.length,start);
      const form=new FormData();form.set('upload_phase','transfer');form.set('upload_session_id',job.checkpoint.session);form.set('start_offset',String(start));form.set('video_file_chunk',new Blob([chunk]),'video.mp4');
      const transferred=await data(await request(url,{method:'POST',headers,body:form}));
      await checkpoint(job,{start:Number(transferred.start_offset),end:Number(transferred.end_offset)});
      await update(job,'uploading',20+Math.round(job.checkpoint.start/size*65),'Uploading to Facebook');
    }
  } finally { await handle.close(); }
  if(!job.checkpoint.finish_started) {
    // Use the supplied/generated thumbnail during finish, before publishing.
    const form=new FormData();
    for(const [k,v] of Object.entries({upload_phase:'finish',upload_session_id:job.checkpoint.session,title:job.payload.title,description:job.payload.description,published:'true'})) form.set(k,v);
    form.set('thumb',new Blob([await readFile(cover)],{type:'image/jpeg'}),'thumbnail.jpg');
    await checkpoint(job,{finish_started:true});
    await update(job,'publishing',90);
    try { const result=await data(await request(url,{method:'POST',headers,body:form})); if(!result.success) throw new Error('Not confirmed'); }
    catch { throw new Attention('Facebook did not confirm publishing. Check the Page before creating another post.'); }
  }
  await update(job,'processing',95,'Facebook is processing your video');
  for(let n=0;n<120;n++) {
    const video=await data(await request(`${graph}/${job.checkpoint.external_id}?fields=status,permalink_url,published`,{headers}));
    if(video.status?.video_status==='ready' && video.published===true) return {id:job.checkpoint.external_id,url:video.permalink_url?.startsWith('/') ? `https://www.facebook.com${video.permalink_url}` : video.permalink_url};
    if(video.status?.video_status==='error') throw new Attention('Facebook could not process the uploaded video. Review the saved video on the Page.');
    await pause(5000);
  }
  throw new ProviderError('Facebook is still processing the saved video. Its status will be checked again.',true);
}
async function run(job) {
  const dir=await mkdtemp(path.join(os.tmpdir(),'buzzin-broadcast-'));
  try {
    await update(job,'preparing',5,'Checking your video');
    const account=(await db.query("select a.*,c.encrypted from public.broadcast_accounts a join broadcast_private.credentials c on c.account_id=a.id where a.id=$1 and a.user_id=$2 and a.status='connected'",[job.account_id,job.user_id])).rows[0];
    if(!account) throw new Error('Reconnect the selected account before retrying.');
    const access=await token(account);
    const file=path.join(dir,'original'); await download(job.object_key,file);
    const info=await probe(file);
    if(!info.streams?.some(s=>s.codec_type==='video')) throw new Error('This file does not contain a readable video stream.');
    const cover=await thumbnail(job,dir,file,info);
    const result=await ({instagram,youtube,facebook}[job.platform])(job,account,access,file,info,cover);
    await db.query("update public.broadcast_jobs set status='published',progress=100,message=null,external_id=$2,published_url=$3,locked_at=null,updated_at=now() where id=$1",[job.id,result.id,result.url]);
  } catch(error) {
    if(error.reconnect) await db.query("update public.broadcast_accounts set status='reconnect' where id=$1 and user_id=$2",[job.account_id,job.user_id]);
    const ambiguous=error instanceof Attention;
    const retry=error.retryable && job.attempts<4 && !ambiguous;
    const status=ambiguous ? 'needs_attention' : retry ? 'queued' : 'failed';
    const message=error instanceof ProviderError || ambiguous || /video|thumbnail|Instagram|Facebook|YouTube|Reconnect|processing/i.test(error.message) ? error.message : 'Publishing failed. Your file is safe. Please retry this destination.';
    await db.query("update public.broadcast_jobs set status=$2,message=$3,locked_at=null,available_at=now()+($4::int * interval '1 second'),updated_at=now() where id=$1",[job.id,status,message,Math.min(300,15*2**job.attempts)]);
    console.error(`Broadcast job ${job.id}: ${status}`);
  } finally { await rm(dir,{recursive:true,force:true}); }
}
async function cleanup() {
  // Abandoned reservations are removed by this worker, including incomplete multipart uploads.
  await db.query("update public.broadcast_media set status='deleting' where status='uploading' and expires_at<now()");
  const rows=(await db.query("select * from public.broadcast_media where status='deleting' limit 20")).rows;
  for(const item of rows) {
    if(item.upload_id) await s3.send(new AbortMultipartUploadCommand({Bucket:bucket,Key:item.object_key,UploadId:item.upload_id})).catch(()=>{});
    await s3.send(new DeleteObjectCommand({Bucket:bucket,Key:item.object_key}));
    await db.query("update public.broadcast_media set status='deleted',upload_id=null where id=$1 and status='deleting'",[item.id]);
  }
  // Temporary variants are scoped to this module and bounded to one active job.
  // Only remove objects after processing has ended and a 24-hour grace period elapsed.
  const jobs=(await db.query("select id,user_id from public.broadcast_jobs where status in ('published','failed','needs_attention') and updated_at<now()-interval '24 hours' and not (checkpoint ? 'temporary_cleaned') limit 50")).rows;
  for(const job of jobs) {
    const objects=await s3.send(new ListObjectsV2Command({Bucket:bucket,Prefix:`broadcast/${job.user_id}/temporary/${job.id}/`}));
    for(const item of objects.Contents || []) await s3.send(new DeleteObjectCommand({Bucket:bucket,Key:item.Key}));
    await db.query("update public.broadcast_jobs set checkpoint=checkpoint || '{\"temporary_cleaned\":true}'::jsonb where id=$1",[job.id]);
  }
}
async function main() {
  if(process.env.BROADCAST_ENABLED==='false') throw new Error('Broadcast is disabled.');
  if(Buffer.from(process.env.BROADCAST_TOKEN_KEY || '','base64').length!==32) throw new Error('Set BROADCAST_TOKEN_KEY to a 32-byte base64 encryption key.');
  await command(process.env.FFMPEG_PATH || 'ffmpeg',['-version'],10000);
  await command(process.env.FFPROBE_PATH || 'ffprobe',['-version'],10000);
  // A single worker keeps temporary storage and transcoding resource usage bounded.
  const owner=await db.connect();
  const acquired=(await owner.query('select pg_try_advisory_lock(72420,1) as acquired')).rows[0].acquired;
  if(!acquired) { owner.release(); throw new Error('A Broadcast worker is already running.'); }
  console.log('Broadcast worker started.');
  let iteration=0;
  try {
    while(!stopping) {
      await db.query('insert into broadcast_private.worker_health(id,last_seen) values(1,now()) on conflict(id) do update set last_seen=now()');
      // Resume persisted sessions after a crash; publishing checkpoints prevent duplicate posts.
      await db.query("update public.broadcast_jobs set status='queued',message='Resuming after worker restart' where status in ('preparing','uploading','processing','publishing') and locked_at<now()-interval '3 minutes'");
      if(iteration++%12===0) await cleanup();
      // Leave scheduled work queued until the owner publishes Broadcast.
      const setting = await db.query("select value from public.system_settings where key='feature_broadcast'");
      if (setting.rows[0]?.value !== "on") { await pause(5000); continue; }
      const claimed=await db.query(`update public.broadcast_jobs set status='preparing',attempts=attempts+1,locked_at=now(),updated_at=now()
        where id=(select j.id from public.broadcast_jobs j
          join public.users u on u.id=j.user_id
          left join lateral (select plan from public.subscriptions where user_id=u.id and status='active'
            and (started_at is null or started_at<=current_date) and (expires_at is null or expires_at>=current_date)
            order by id desc limit 1) s on true
          left join public.subscription_plans p on p.slug=s.plan
          left join public.system_settings a on a.key='access_' || coalesce(p.id::text,
            case when s.plan is null and u.bypass_subscription then 'bypass' else 'unassigned' end) || '_broadcast'
          where j.status='queued' and j.available_at<=now() and coalesce(a.value,'on')='on'
          order by j.created_at for update of j skip locked limit 1)
        returning *`);
      const job=claimed.rows[0];
      if(!job) { await pause(5000); continue; }
      const media=(await db.query("select object_key,content_type from public.broadcast_media where id=$1 and user_id=$2 and status='ready'",[job.media_id,job.user_id])).rows[0];
      current=job.id;
      if(!media) await update(job,'failed',0,'The library video is no longer available.');
      else await run({...job,...media});
      current=null;
    }
  } finally { await owner.query('select pg_advisory_unlock(72420,1)'); owner.release(); }
}
if(process.argv.includes('--check')) {
  clearInterval(heartbeat);
  console.log('Broadcast worker syntax and imports are valid.');
  await db.end();
} else {
  main().catch(()=>{console.error('Broadcast worker stopped. Check configuration, FFmpeg, database, and R2 access.');process.exitCode=1;})
    .finally(async()=>{clearInterval(heartbeat);await db.end();});
}
