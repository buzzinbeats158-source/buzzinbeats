import dotenv from 'dotenv';
dotenv.config({path:'.env.local',quiet:true});
import { Client } from 'pg';
import { readFile, appendFile } from 'node:fs/promises';
import crypto from 'node:crypto';
import { S3Client, GetBucketCorsCommand, PutBucketCorsCommand } from '@aws-sdk/client-s3';
import ca from '../src/lib/broadcast/database-ca.mjs';

const db=new Client({connectionString:process.env.SUPABASE_DB_URL,ssl:{rejectUnauthorized:true,ca:process.env.BROADCAST_DB_CA || ca}});
await db.connect();
try {
  if(process.argv.includes('--apply')) {
    const exists=(await db.query("select to_regclass('public.broadcast_media') as existing")).rows[0].existing;
    if(!exists) {await db.query(await readFile('supabase/migrations/20261108072238_broadcast_library.sql','utf8'));console.log('Applied additive Broadcast schema.');}
    else console.log('Broadcast schema is already installed.');
    if(!process.env.BROADCAST_TOKEN_KEY) {
      await appendFile('.env.local',`\n# Broadcast server-side account encryption\nBROADCAST_TOKEN_KEY=${crypto.randomBytes(32).toString('base64')}\n`);
      console.log('Created local Broadcast encryption key (value not displayed).');
    }
  }
  console.log(JSON.stringify((await db.query(`select p.slug,f.broadcast_storage_mb from public.subscription_plans p join public.subscription_plan_features f on f.plan_id=p.id order by p.sort_order`)).rows));
  const security=await db.query(`select c.relname,c.relrowsecurity,
    has_table_privilege('anon',c.oid,'SELECT') as anon_read,
    has_table_privilege('authenticated',c.oid,'INSERT') as browser_insert,
    has_table_privilege('authenticated',c.oid,'UPDATE') as browser_update
    from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relname like 'broadcast_%'`);
  if(security.rows.some(r=>!r.relrowsecurity || r.anon_read || r.browser_insert || r.browser_update)) throw new Error('Broadcast security verification failed.');
  console.log(`Verified RLS and restricted browser writes on ${security.rowCount} Broadcast tables.`);
  if(process.argv.includes('--cors')) {
    const s3=new S3Client({region:'auto',endpoint:process.env.R2_ENDPOINT,credentials:{accessKeyId:process.env.R2_ACCESS_KEY_ID,secretAccessKey:process.env.R2_SECRET_ACCESS_KEY}});
    const Bucket=process.env.BROADCAST_R2_BUCKET || process.env.R2_PRIVATE_BUCKET;
    let rules=[];
    try {rules=(await s3.send(new GetBucketCorsCommand({Bucket}))).CORSRules || [];} catch(e) {if(!['NoSuchCORSConfiguration','NoSuchCORS'].includes(e.name))throw e;}
    const origins=[new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://buzzinbeats.com').origin,'http://localhost:3000'];
    const rule={ID:'buzzinbeats-broadcast',AllowedOrigins:origins,AllowedMethods:['GET','HEAD','PUT'],AllowedHeaders:['*'],ExposeHeaders:['ETag'],MaxAgeSeconds:3600};
    await s3.send(new PutBucketCorsCommand({Bucket,CORSConfiguration:{CORSRules:[...rules.filter(r=>r.ID!==rule.ID),rule]}}));
    console.log('Configured Broadcast upload and preview CORS; preserved other storage rules.');
  }
} finally {await db.end();}
