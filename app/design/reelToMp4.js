// app/design/reelToMp4.js
//
// The browser half of the server MP4 conversion (stage 6, lib/reelMp4.ts, app/api/reels/mp4). A reel that came out as
// WebM (the MediaRecorder fallback) goes to her private folder, the server returns an Instagram/WhatsApp-ready MP4, and
// that MP4 replaces the WebM in the download and the share sheet. An MP4 passes through untouched.
// If anything fails the WebM is kept and the caller is told (converted: false), so she still has her reel.
import { supabase } from '../supabase';
import { PRIVATE_BUCKET } from '@/lib/clientImages';

export async function ensureMp4(blob, ext, onStatus) {
  if (ext === 'mp4' || !blob) return { blob, ext, converted: false };
  try {
    onStatus?.('ממירה ל-MP4 לאינסטגרם ולוואטסאפ');
    const { data: tenantId } = await supabase.rpc('get_user_tenant_id');
    if (typeof tenantId !== 'string') throw new Error('no tenant');
    const id = crypto.randomUUID();
    const path = `${tenantId}/reels-tmp/${id}.webm`;
    const up = await supabase.storage.from(PRIVATE_BUCKET).upload(path, blob, { contentType: 'video/webm' });
    if (up.error) throw new Error(up.error.message);
    const res = await fetch('/api/reels/mp4', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path }) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok || !out.success || !out.url) {
      await supabase.storage.from(PRIVATE_BUCKET).remove([path]).catch(() => {});
      return { blob, ext, converted: false, error: out.error || '' };
    }
    const mp4 = await fetch(out.url).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))));
    return { blob: new Blob([mp4], { type: 'video/mp4' }), ext: 'mp4', converted: true, path: out.path };
  } catch (e) {
    return { blob, ext, converted: false, error: '' };
  }
}
