import dotenv from 'dotenv';dotenv.config({path:'.env.local',quiet:true});
import {Client} from 'pg';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import ca from '../src/lib/broadcast/database-ca.mjs';

const db=new Client({connectionString:process.env.SUPABASE_DB_URL,ssl:{rejectUnauthorized:true,ca}});
await db.connect();
try {
  await db.query('begin');
  const users=(await db.query('select id,auth_user_id from public.users where auth_user_id is not null order by id limit 2')).rows;
  assert.ok(users.length>=2,'Two existing authenticated users are required for the isolation test.');
  const mediaId=crypto.randomUUID(),accountId=crypto.randomUUID();
  await db.query("insert into public.broadcast_media(id,user_id,name,kind,content_type,size_bytes,object_key,status) values($1,$2,'isolation-test','video','video/mp4',1,$3,'ready')",[mediaId,users[0].id,`broadcast-test/${mediaId}`]);
  await db.query("insert into public.broadcast_accounts(id,user_id,platform,external_id,name) values($1,$2,'youtube',$3,'isolation-test')",[accountId,users[0].id,accountId]);
  await db.query("insert into broadcast_private.credentials(account_id,encrypted) values($1,'test-only')",[accountId]);
  await db.query('set local role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:users[0].auth_user_id,role:'authenticated'})]);
  assert.equal((await db.query('select id from public.broadcast_media where id=$1',[mediaId])).rowCount,1,'Owner must see their own media');
  await db.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:users[1].auth_user_id,role:'authenticated'})]);
  assert.equal((await db.query('select id from public.broadcast_media where id=$1',[mediaId])).rowCount,0,'Other users must not see media');
  assert.equal((await db.query('select id from public.broadcast_accounts where id=$1',[accountId])).rowCount,0,'Other users must not see connections');
  for(const sql of ['select * from broadcast_private.credentials',"update public.broadcast_media set size_bytes=0 where id='00000000-0000-0000-0000-000000000000'"]) {
    await db.query('savepoint permission_test');
    let denied=false;try{await db.query(sql);}catch(e){denied=e.code==='42501';}
    await db.query('rollback to permission_test');assert.ok(denied,'Browser role must not read secrets or change quota accounting');
  }
  await db.query('reset role');
  await db.query('savepoint foreign_key_test');
  let rejected=false;
  try {await db.query("insert into public.broadcast_posts(user_id,media_id) values($1,$2)",[users[1].id,mediaId]);} catch(e) {rejected=e.code==='23503';}
  await db.query('rollback to foreign_key_test');assert.ok(rejected,'Posts must not reference another user\'s media');
  const limits=(await db.query("select p.slug,f.broadcast_storage_mb from public.subscription_plans p join public.subscription_plan_features f on f.plan_id=p.id where p.slug in ('starter','growth','pro')")).rows;
  assert.deepEqual(Object.fromEntries(limits.map(r=>[r.slug,r.broadcast_storage_mb])),{starter:500,growth:1000,pro:5000});
  console.log('PASS: owner isolation, secret isolation, write protection, cross-user foreign keys and subscription quotas. All fixtures rolled back.');
} finally {await db.query('rollback');await db.end();}
