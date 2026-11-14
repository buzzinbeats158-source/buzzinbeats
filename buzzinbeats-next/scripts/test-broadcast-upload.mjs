// Uses a temporary QA account and synthetic video, sends no email and never posts to social platforms.
import dotenv from 'dotenv';dotenv.config({path:'.env.local',quiet:true});
import {createClient} from '@supabase/supabase-js';
import {createServerClient} from '@supabase/ssr';
import {Client} from 'pg';
import {S3Client,DeleteObjectCommand,AbortMultipartUploadCommand} from '@aws-sdk/client-s3';
import {readFile} from 'node:fs/promises';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import ca from '../src/lib/broadcast/database-ca.mjs';
const base=process.env.BROADCAST_TEST_URL || 'http://localhost:3000';
const admin=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const db=new Client({connectionString:process.env.SUPABASE_DB_URL,ssl:{rejectUnauthorized:true,ca}});
const s3=new S3Client({region:'auto',endpoint:process.env.R2_ENDPOINT,credentials:{accessKeyId:process.env.R2_ACCESS_KEY_ID,secretAccessKey:process.env.R2_SECRET_ACCESS_KEY}});
const cookies=[];
const client=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,{cookies:{getAll:()=>cookies,setAll:values=>{for(const v of values){const old=cookies.findIndex(c=>c.name===v.name);if(old>=0)cookies.splice(old,1);cookies.push(v);}}}});
const cookie=()=>cookies.map(c=>`${c.name}=${c.value}`).join('; ');
async function api(route,body) {
  const response=await fetch(`${base}/api/broadcast/${route}`,{method:body===undefined?'GET':'POST',headers:{Cookie:cookie(),Origin:base,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  const data=await response.json();if(!response.ok)throw new Error(data.error || 'Request failed');return data;
}
let authId,userId;
await db.connect();
try {
  const email=`broadcast-qa-${crypto.randomUUID()}@example.com`,password=crypto.randomBytes(32).toString('base64url');
  const created=await admin.auth.admin.createUser({email,password,email_confirm:true});if(created.error)throw created.error;authId=created.data.user.id;
  const inserted=await db.query("insert into public.users(name,email,password,auth_user_id,bypass_subscription) values('Broadcast QA',$1,'!',$2,true) returning id",[email,authId]);userId=inserted.rows[0].id;
  const login=await client.auth.signInWithPassword({email,password});if(login.error)throw login.error;
  const initial=await api('state');assert.equal(initial.limit,5_000_000_000);assert.equal(initial.used,0);
  const source=await readFile('.next/broadcast-test-high-bitrate.mp4');
  const reserved=await api('uploads',{name:'synthetic-qa-video.mp4',size:source.length,type:'video/mp4',kind:'video'});
  const parts=await api(`uploads/${reserved.id}/parts`,{part:1});
  assert.ok(new URL(parts.url).searchParams.get('X-Amz-SignedHeaders').includes('content-length'),'Part URLs must enforce their reserved length');
  const transferred=await fetch(parts.url,{method:'PUT',body:source});assert.ok(transferred.ok,'R2 direct upload should succeed');
  const resumed=await api(`uploads/${reserved.id}/resume`,{});assert.equal(resumed.parts.length,1);
  await api(`uploads/${reserved.id}/complete`,{});
  const state=await api('state');assert.equal(state.used,source.length);assert.equal(state.media[0].status,'ready');
  const page=await fetch(`${base}/dashboard/broadcast`,{headers:{Cookie:cookie()}});assert.equal(page.status,200);assert.ok((await page.text()).includes('Your content, everywhere'));
  const saved=await api('posts',{mediaId:reserved.id,title:'QA draft',description:'Synthetic test only',accountIds:[]});assert.ok(saved.id);
  assert.equal((await api('state')).drafts.length,1);
  const preview=await fetch(`${base}/api/broadcast/media/${reserved.id}/preview`,{headers:{Cookie:cookie()},redirect:'manual'});assert.equal(preview.status,307);
  const wrongOrigin=await fetch(`${base}/api/broadcast/posts`,{method:'POST',headers:{Cookie:cookie(),Origin:'https://untrusted.example','Content-Type':'application/json'},body:'{}'});assert.equal(wrongOrigin.status,403);
  await api(`media/${reserved.id}/delete`,{});assert.equal((await api('state')).used,0);
  console.log('PASS: authenticated dashboard, 5 GB allowance, reserved upload, signed content length, direct R2 upload, resumable parts, completion, preview, draft, CSRF protection and deletion.');
} finally {
  if(userId) {
    const files=(await db.query('select object_key,upload_id from public.broadcast_media where user_id=$1',[userId])).rows;
    for(const file of files) {
      const Bucket=process.env.BROADCAST_R2_BUCKET || process.env.R2_PRIVATE_BUCKET;
      if(file.upload_id)await s3.send(new AbortMultipartUploadCommand({Bucket,Key:file.object_key,UploadId:file.upload_id})).catch(()=>{});
      await s3.send(new DeleteObjectCommand({Bucket,Key:file.object_key}));
    }
    await db.query('delete from public.users where id=$1',[userId]);
  }
  if(authId) {await client.auth.signOut();const removed=await admin.auth.admin.deleteUser(authId);if(removed.error)throw removed.error;}
  await db.end();console.log('Temporary QA account, session and R2 objects removed.');
}
