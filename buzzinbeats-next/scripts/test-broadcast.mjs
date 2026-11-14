import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { replacementCandidates,encrypt,decrypt,validatePost,needsInstagramConversion } from '../src/lib/broadcast/core.mjs';

test('replacement frees enough storage oldest first, protecting drafts, incomplete uploads and all partially published videos',()=>{
  const item=(id,size,status='ready')=>({id,size_bytes:size,status,created_at:`2026-01-0${id}T00:00:00Z`});
  const media=[item('1',100),item('2',100),item('3',400),item('4',200),item('5',100,'uploading')];
  const jobs=[{media_id:'1',status:'published'},{media_id:'2',status:'published'},{media_id:'2',status:'failed'},{media_id:'4',status:'published'},{media_id:'5',status:'published'}];
  assert.deepEqual(replacementCandidates(media,jobs,250).candidates.map(m=>m.id),['1','4']);
  assert.equal(replacementCandidates(media,jobs,400).enough,false);
});
test('encrypted tokens are authenticated and reject a different key or modified ciphertext',()=>{
  const key=crypto.randomBytes(32).toString('base64');
  const value=encrypt({access_token:'private-test-token'},key);
  assert.ok(!value.includes('private-test-token'));
  assert.deepEqual(decrypt(value,key),{access_token:'private-test-token'});
  assert.throws(()=>decrypt(value,crypto.randomBytes(32).toString('base64')));
  const modified=Buffer.from(value,'base64');modified[modified.length-1]^=1;
  assert.throws(()=>decrypt(modified.toString('base64'),key));
});
test('metadata validation enforces platform limits and visibility without changing shared text',()=>{
  const post={title:'A video',description:'Caption',visibility:'public'};
  assert.doesNotThrow(()=>validatePost(post,'youtube'));
  assert.throws(()=>validatePost({...post,title:'x'.repeat(101)},'youtube'));
  assert.throws(()=>validatePost({...post,description:'x'.repeat(2200)},'instagram'));
  assert.throws(()=>validatePost({...post,visibility:'private'},'instagram'));
  assert.equal(post.description,'Caption');
});
test('Instagram preprocessing catches high bitrate, codecs, frame rate, dimensions, audio and size',()=>{
  const valid={format:{format_name:'mov,mp4',size:'50000000',bit_rate:'8000000'},streams:[{codec_type:'video',codec_name:'h264',width:1080,pix_fmt:'yuv420p',bit_rate:'8000000',avg_frame_rate:'30/1'},{codec_type:'audio',codec_name:'aac',sample_rate:'48000',bit_rate:'128000'}]};
  assert.equal(needsInstagramConversion(valid),false);
  for(const patch of [{bit_rate:'50000000'},{codec_name:'prores'},{width:3840},{pix_fmt:'yuv422p'},{avg_frame_rate:'120/1'}]) {
    assert.equal(needsInstagramConversion({...valid,streams:[{...valid.streams[0],...patch},valid.streams[1]]}),true);
  }
  assert.equal(needsInstagramConversion({...valid,format:{...valid.format,size:'1200000000'}}),true);
  assert.equal(needsInstagramConversion({...valid,streams:[valid.streams[0],{...valid.streams[1],codec_name:'pcm_s16le'}]}),true);
});
