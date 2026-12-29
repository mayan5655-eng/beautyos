'use client';

// app/design/ReelMp4Convert.jsx
//
// Under a finished reel that came out as webm (or an MP4 box around VP9/Opus): converts it to an Instagram mp4 on the
// server straight away, with the wait shown, and hands the mp4 to the panel (onConverted), which then offers it for
// download and share instead of the webm. When it cannot be converted the webm stays and one honest line says so.
// The demo converts nothing (no upload, no server work) and says so in one line. Why and how: lib/design/reelConvert.js.

import { useEffect, useRef, useState } from 'react';
import Spinner from '../Spinner';
import { tr } from '@/lib/i18n/tr';
import { convertPlan } from '@/lib/design/reelConvert';
import { convertReelToMp4 } from './reelConvertClient';

const line = { fontSize: 'var(--t-xs)', color: 'var(--ink-2)', lineHeight: 1.6, margin: '8px 0 0' };

/** Her words for a code the route or the upload answered. */
function failText(code, ext) {
  if (code === 'too_long') return tr('הסרטון ארוך מדקה, ולכן לא הומר ל-MP4. הקובץ נשאר בפורמט {0}, וייתכן שאינסטגרם לא תקבל אותו.', [ext]);
  if (code === 'too_big') return tr('הסרטון גדול מדי להמרה (עד 100MB). הקובץ נשאר בפורמט {0}, וייתכן שאינסטגרם לא תקבל אותו.', [ext]);
  if (code === 'rate') return tr('היו הרבה המרות ברצף. אפשר לנסות שוב בעוד כמה דקות.');
  if (code === 'plan') return tr('החשבון בהמתנה, ולכן אי אפשר להמיר את הסרטון ל-MP4 כרגע.');
  return tr('לא הצלחנו להמיר את הסרטון ל-MP4. הקובץ נשאר בפורמט {0}, וייתכן שאינסטגרם לא תקבל אותו. אפשר לנסות שוב, או ליצור את הרילס בכרום מעודכן או בספארי.', [ext]);
}

/**
 * @param {{ video: { blob: Blob, ext: string } | null, tenantId?: string | null, demo?: boolean, readOnly?: boolean,
 *   seconds?: number, onConverted: (mp4: Blob) => void, toast?: (msg: string, kind?: string) => void }} props
 */
export default function ReelMp4Convert({ video, tenantId = null, demo = false, readOnly = false, seconds, onConverted, toast }) {
  const [state, setState] = useState({ phase: 'idle', code: null });
  const started = useRef(null); // the blob a conversion was started for (StrictMode runs effects twice)
  // The latest handler, not the one from when the conversion started: the panel saves the webm to her account meanwhile,
  // and the mp4 must replace THAT export (ReelEditor's onVideo reads the design's current export_path).
  const latest = useRef(onConverted);
  useEffect(() => { latest.current = onConverted; });
  const plan = video ? convertPlan({ ext: video.ext, bytes: video.blob?.size, tenantId, demo, readOnly }) : 'none';

  const run = async () => {
    const blob = video.blob;
    started.current = blob;
    setState({ phase: 'busy', code: null });
    try {
      const mp4 = await convertReelToMp4(blob, { tenantId, seconds });
      if (started.current !== blob) return; // a new render replaced this one meanwhile
      setState({ phase: 'idle', code: null });
      latest.current(mp4);
      toast?.(tr('הסרטון מוכן ב-MP4 לאינסטגרם'));
    } catch (e) {
      if (started.current !== blob) return;
      setState({ phase: 'failed', code: e?.code || 'transcode_failed' });
    }
  };

  useEffect(() => {
    if (plan !== 'convert' || started.current === video?.blob) return;
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, video?.blob]);

  if (plan === 'none') return null;
  if (plan === 'demo') return <p style={line} data-testid="reel-mp4-demo">{tr('בדמו הסרטון נשאר בפורמט של הדפדפן. בחשבון שלך הוא מומר אוטומטית ל-MP4 לאינסטגרם.')}</p>;
  if (plan === 'unavailable') return <p style={line}>{tr('הדפדפן הזה שומר את הסרטון בפורמט שאינסטגרם לא מקבלת. כדי לקבל קובץ שאפשר להעלות, הכיני את הרילס בכרום מעודכן או בספארי.')}</p>;
  if (plan === 'too_big') return <p style={line}>{failText('too_big', video.ext)}</p>;
  if (state.phase === 'busy' || state.phase === 'idle') {
    return <p style={line} data-testid="reel-mp4-converting"><Spinner inline label={tr('ממירה ל-MP4 לאינסטגרם…')} /></p>;
  }
  return (
    <p style={line} data-testid="reel-mp4-failed">
      {failText(state.code, video.ext)}{' '}
      {state.code !== 'too_long' && state.code !== 'too_big' && state.code !== 'plan' && (
        <button type="button" onClick={run} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--pc-deep)', fontWeight: 700, textDecoration: 'underline', cursor: 'pointer', fontFamily: 'inherit', fontSize: 'inherit' }}>{tr('לנסות שוב')}</button>
      )}
    </p>
  );
}
