'use client';

// app/BotResultsCard.jsx
//
// Home: what the WhatsApp bot did for her this month (app/api/bot/stats, lib/botStats.ts). Only real counts: the replies it prepared,
// the clients they were for, the bookings made through its links (shown only when there is one), and how many still wait for her approval. Rendered by the home screen only where her bot is connected and
// on; the route answers show:false otherwise, and with no reply yet this month, so the card never appears empty.
import { useCallback, useEffect, useState } from 'react';
import { tr, uiDir } from '@/lib/i18n/tr';
import { CardSkeleton, CardLoadError } from './CardLoadState';

export default function BotResultsCard({ style, onOpenQueue }) {
  // null while loading; { hidden } when there is nothing to show this month; { failed } when the read failed.
  const [s, setS] = useState(null);
  const load = useCallback((alive = { current: true }) => {
    fetch('/api/bot/stats', { cache: 'no-store' }).then((r) => r.json()).catch(() => null)
      .then((j) => { if (alive.current) setS(j && j.success ? (j.show ? j : { hidden: true }) : { failed: true }); });
  }, []);
  useEffect(() => {
    const alive = { current: true };
    load(alive);
    return () => { alive.current = false; };
  }, [load]);
  const frame = { marginBottom: 12, maxWidth: 1180, marginInline: 'auto', width: '100%', direction: uiDir(), ...style };
  if (!s) return <CardSkeleton testid="bot-results-loading" style={frame} />;
  if (s.failed) return <CardLoadError title={tr('בוט הווטסאפ החודש')} onRetry={() => { setS(null); load(); }} testid="bot-results-error" style={frame} />;
  if (s.hidden) return null;

  const tile = { flex: 1, minWidth: 0, background: 'var(--surface-2)', borderRadius: 'var(--r-sm)', padding: '10px 12px' };
  const num = { fontFamily: "var(--font-frank),'Frank Ruhl Libre',serif", fontWeight: 900, fontSize: 28, lineHeight: 1.1, color: 'var(--ink)' };
  const lab = { fontSize: 12.5, color: 'var(--brand-muted)', marginTop: 2 };
  return (
    <div className="glass-card card-boxed" data-testid="bot-results" style={{ padding: '16px 17px', marginBottom: 12, maxWidth: 1180, marginInline: 'auto', width: '100%', direction: uiDir(), ...style }}>
      <p style={{ fontSize: 12.5, color: 'var(--brand-muted)', marginBottom: 8 }}>{tr('בוט הווטסאפ החודש')}</p>
      <div style={{ display: 'flex', gap: 10 }}>
        <div style={tile}><p style={num}>{s.replies}</p><p style={lab}>{tr('תשובות שהבוט הכין')}</p></div>
        <div style={tile}><p style={num}>{s.clients}</p><p style={lab}>{tr('לקוחות שקיבלו מענה')}</p></div>
        {s.bookings > 0 && <div style={tile} data-testid="bot-bookings"><p style={num}>{s.bookings}</p><p style={lab}>{tr('תורים שנקבעו דרך הבוט')}</p></div>}
      </div>
      {s.waiting > 0 && (
        <button type="button" onClick={onOpenQueue} style={{ marginTop: 10, background: 'none', border: 'none', padding: 0, color: 'var(--ink-2)', textDecoration: 'underline', fontSize: 13, fontFamily: 'inherit', cursor: 'pointer' }}>
          {s.waiting === 1 ? tr('תשובה אחת מחכה לאישור שלך') : tr('{0} תשובות מחכות לאישור שלך', [s.waiting])}
        </button>
      )}
    </div>
  );
}
