import crypto from 'node:crypto';

export const MB = 1_000_000;
export const DEFAULT_STORAGE_MB = { starter: 500, growth: 1000, premium: 1000, pro: 5000 };
export const ACTIVE_JOBS = ['queued', 'preparing', 'uploading', 'processing', 'publishing'];
export function formatBytes(bytes) {
  const n = Number(bytes);
  return n >= 1e9 ? `${+(n / 1e9).toFixed(2)} GB` : `${+(n / 1e6).toFixed(1)} MB`;
}
export function replacementCandidates(media, jobs, required) {
  const selected = [];
  let freed = 0;
  for (const item of [...media].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())) {
    const related = jobs.filter(j => j.media_id === item.id);
    if (item.status !== 'ready' || !related.length || related.some(j => j.status !== 'published')) continue;
    selected.push(item);
    freed += Number(item.size_bytes);
    if (freed >= required) break;
  }
  return { candidates: selected, enough: freed >= required };
}
export function encrypt(value, secret) {
  const key = Buffer.from(secret || '', 'base64');
  if (key.length !== 32) throw new Error('Broadcast account encryption is not configured.');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64');
}
export function decrypt(value, secret) {
  const data = Buffer.from(value, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', Buffer.from(secret || '', 'base64'), data.subarray(0, 12));
  decipher.setAuthTag(data.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString());
}
export function validatePost(post, platform) {
  if (!post.title?.trim()) throw new Error('Add a title before publishing.');
  if (platform === 'youtube' && post.title.length > 100) throw new Error('YouTube titles must be 100 characters or fewer.');
  if (platform === 'youtube' && post.description.length > 5000) throw new Error('YouTube descriptions must be 5,000 characters or fewer.');
  if (platform === 'instagram' && `${post.title}\n\n${post.description}`.length > 2200) throw new Error('Instagram captions must be 2,200 characters or fewer.');
  if (platform !== 'youtube' && post.visibility !== 'public') throw new Error('Facebook and Instagram posts must use Public visibility.');
}
export function needsInstagramConversion(probe) {
  const v = probe.streams?.find(s => s.codec_type === 'video');
  const a = probe.streams?.find(s => s.codec_type === 'audio');
  const rate = v?.avg_frame_rate?.split('/').map(Number);
  const fps = rate?.[1] ? rate[0] / rate[1] : 0;
  return !v || v.codec_name !== 'h264' || v.pix_fmt !== 'yuv420p' || v.width > 1920 || fps < 23 || fps > 60 ||
    Number(v.bit_rate || probe.format?.bit_rate || 0) > 20_000_000 || Number(probe.format?.size || 0) > 950_000_000 ||
    !String(probe.format?.format_name).includes('mp4') || (a && (a.codec_name !== 'aac' || Number(a.sample_rate) !== 48000 || Number(a.bit_rate) > 128000));
}
export function instagramFFmpegArgs(file, output, duration) {
  const bitrate = Math.min(8_000_000, Math.floor(850_000_000 * 8 / duration) - 128000);
  return ['-y','-protocol_whitelist','file','-format_whitelist','mov,matroska,webm,avi','-i',file,'-map','0:v:0','-map','0:a:0?',
    '-vf',"scale=w='min(1080,iw)':h=-2:force_divisible_by=2,fps=30,setsar=1",'-c:v','libx264','-preset','medium','-pix_fmt','yuv420p',
    '-b:v',String(bitrate),'-maxrate',String(bitrate),'-bufsize',String(bitrate*2),'-c:a','aac','-b:a','128k','-ar','48000','-ac','2','-movflags','+faststart',output];
}
