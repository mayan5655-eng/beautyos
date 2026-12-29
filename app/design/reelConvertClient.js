'use client';

// app/design/reelConvertClient.js
//
// The browser half of webm -> mp4 (the why and the flow: lib/design/reelConvert.js). Uploads the recording to her own
// private folder, asks /api/marketing/reel/convert to convert it, fetches the mp4 and removes it from storage. Throws an
// Error whose `code` the panel words (ReelMp4Convert.jsx); never a message of its own.

import { supabase } from '../supabase';
import { PRIVATE_BUCKET } from '@/lib/clientImages';
import { MAX_BYTES, containerOfMime, sourcePathFor } from '@/lib/design/reelConvert';

const failWith = (code) => Object.assign(new Error(code), { code });

/**
 * @param {Blob} blob the recording (webm, or an MP4 box around VP9/Opus)
 * @param {{ tenantId: string, seconds?: number, onStage?: (s: 'upload' | 'convert' | 'fetch') => void }} o
 * @returns {Promise<Blob>} the mp4
 */
export async function convertReelToMp4(blob, { tenantId, seconds, onStage }) {
  if (!blob || blob.size > MAX_BYTES) throw failWith('too_big');
  const container = containerOfMime(blob.type);
  const id = crypto.randomUUID();
  const path = sourcePathFor(tenantId, id, container);
  onStage?.('upload');
  const up = await supabase.storage.from(PRIVATE_BUCKET).upload(path, blob, { contentType: container === 'mp4' ? 'video/mp4' : 'video/webm' });
  if (up.error) throw failWith('upload_failed');

  onStage?.('convert');
  let res, data;
  try {
    res = await fetch('/api/marketing/reel/convert', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path, seconds }) });
    data = await res.json().catch(() => null);
  } catch {
    // The request itself was lost (offline, the platform cut it): the route removes the source when it runs to the end;
    // when it never ran, this does.
    supabase.storage.from(PRIVATE_BUCKET).remove([path]).catch(() => {});
    throw failWith('network');
  }
  if (!res.ok || !data?.success || !data?.url) {
    if (!data?.code) supabase.storage.from(PRIVATE_BUCKET).remove([path]).catch(() => {});
    throw failWith(res.status === 429 ? 'rate' : res.status === 402 ? 'plan' : data?.code || 'transcode_failed');
  }

  onStage?.('fetch');
  try {
    const got = await fetch(data.url);
    if (!got.ok) throw failWith('network');
    const mp4 = await got.blob();
    return new Blob([mp4], { type: 'video/mp4' });
  } finally {
    // Her copy is the file she downloads or shares now (and the design's own export, ReelEditor). The converted file is not kept.
    supabase.storage.from(PRIVATE_BUCKET).remove([data.path]).catch(() => {});
  }
}
