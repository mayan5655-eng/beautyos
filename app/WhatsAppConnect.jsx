'use client';

// app/WhatsAppConnect.jsx
//
// Settings > advanced: connect the business's own WhatsApp number (a GreenAPI instance) so the WhatsApp bot can answer the
// clients who write to it. Server side: app/api/settings/whatsapp/route.ts and lib/greenApi/connect.ts.
//
// Rendered only where deployFlags.botConnect is on (pilot list, webhook secret set): nothing here is shown to a business that
// cannot use it (2026-11-09 owner rule). The token field is write-only: it is sent once and never shown back.
import { useEffect, useState } from 'react';
import { tr } from '@/lib/i18n/tr';
import { uiDir } from '@/lib/i18n/tr';

const field = {
  width: '100%', border: '1px solid var(--line-2)', borderRadius: 'var(--r-sm)', padding: '10px 12px', fontSize: 'var(--t-sm)',
  fontFamily: 'inherit', outline: 'none', background: 'var(--surface-2)', direction: 'ltr', textAlign: 'left', marginBottom: 8,
};
const label = { fontSize: 'var(--t-xs)', color: 'var(--ink-3)', fontWeight: 600, marginBottom: 4, display: 'block' };

function stateLine(state) {
  if (state === 'authorized') return { text: tr('הווטסאפ מחובר ומוכן'), good: true };
  if (state === 'notAuthorized') return { text: tr('המופע עוד לא מחובר לטלפון. צריך לסרוק את הקוד ב-Green API מהווטסאפ של העסק'), good: false };
  if (state === 'unreachable' || state === 'bad_credentials' || !state) return { text: tr('לא הצלחנו לבדוק את מצב המופע כרגע'), good: false };
  return { text: tr('מצב המופע ב-Green API: {0}', [state]), good: false };
}

export default function WhatsAppConnect({ pc, onChange }) {
  const [status, setStatus] = useState(null); // { connected, idInstance?, state? }
  const [idInstance, setIdInstance] = useState('');
  const [apiToken, setApiToken] = useState('');
  const [apiUrl, setApiUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    fetch('/api/settings/whatsapp', { cache: 'no-store' })
      .then((r) => r.json()).catch(() => null)
      .then((j) => { if (alive) setStatus(j && j.success && j.enabled ? j : { connected: false, failed: !j || !j.success }); });
    return () => { alive = false; };
  }, []);

  async function connect() {
    setError('');
    if (!idInstance.trim() || !apiToken.trim()) { setError(tr('צריך למלא מספר מופע וטוקן')); return; }
    setBusy(true);
    try {
      const r = await fetch('/api/settings/whatsapp', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idInstance: idInstance.trim(), apiToken: apiToken.trim(), apiUrl: apiUrl.trim() }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j || !j.success) { setError(j && j.error ? tr(j.error) : tr('החיבור נכשל. כדאי לנסות שוב')); return; }
      setApiToken('');
      setStatus({ connected: true, idInstance: j.idInstance, state: j.state, fresh: true });
      onChange && onChange(j.idInstance);
    } catch {
      setError(tr('החיבור נכשל. כדאי לנסות שוב'));
    } finally { setBusy(false); }
  }

  async function disconnect() {
    if (!window.confirm(tr('לנתק את המספר? הבוט יפסיק לענות ללקוחות שכותבות אליו.'))) return;
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/settings/whatsapp', { method: 'DELETE' });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j || !j.success) { setError(j && j.error ? tr(j.error) : tr('הניתוק נכשל. כדאי לנסות שוב')); return; }
      setStatus({ connected: false });
      onChange && onChange(null);
    } catch {
      setError(tr('הניתוק נכשל. כדאי לנסות שוב'));
    } finally { setBusy(false); }
  }

  if (!status) return null;
  const btn = { padding: '10px 18px', borderRadius: 'var(--r-sm)', border: 'none', fontSize: 'var(--t-sm)', fontWeight: 600, fontFamily: 'inherit', cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1 };

  return (
    <div style={{ borderTop: '1px solid var(--line)', paddingTop: 12, marginTop: 4, marginBottom: 12, direction: uiDir() }}>
      <p style={{ fontSize: 'var(--t-sm)', color: 'var(--ink-2)', marginBottom: 6, fontWeight: 600 }}>{tr('חיבור מספר הווטסאפ של העסק')}</p>
      {status.connected ? (() => {
        const s = stateLine(status.state);
        return (
          <div>
            <p style={{ fontSize: 'var(--t-sm)', color: 'var(--ink)', marginBottom: 4 }}>{tr('מחובר. מספר מופע {0}', [status.idInstance || ''])}</p>
            <p style={{ fontSize: 'var(--t-sm)', color: s.good ? 'var(--success)' : 'var(--danger)', marginBottom: 8, lineHeight: 1.5 }}>{s.text}</p>
            {status.fresh && <p style={{ fontSize: 'var(--t-sm)', color: 'var(--ink-3)', marginBottom: 8, lineHeight: 1.5 }}>{tr('עכשיו אפשר להדליק כאן את בוט הוואטסאפ ולמלא שאלות ותשובות.')}</p>}
            <button type="button" disabled={busy} onClick={disconnect} style={{ ...btn, background: 'var(--surface-2)', color: 'var(--ink-2)', border: '1px solid var(--line-2)' }}>{tr('ניתוק המספר')}</button>
          </div>
        );
      })() : (
        <div>
          <p style={{ fontSize: 'var(--t-sm)', color: 'var(--ink-3)', marginBottom: 10, lineHeight: 1.6 }}>
            {tr('כדי שהבוט יענה ללקוחות שכותבות לך, מחברים את מספר הווטסאפ של העסק דרך Green API. פותחים שם מופע, סורקים את הקוד מהווטסאפ של העסק, ומעתיקים לכאן את מספר המופע ואת הטוקן.')}
          </p>
          <label style={label} htmlFor="wa-id">{tr('מספר מופע (idInstance)')}</label>
          <input id="wa-id" inputMode="numeric" autoComplete="off" value={idInstance} onChange={(e) => setIdInstance(e.target.value)} style={field} />
          <label style={label} htmlFor="wa-token">{tr('טוקן (apiTokenInstance)')}</label>
          <input id="wa-token" type="password" autoComplete="off" value={apiToken} onChange={(e) => setApiToken(e.target.value)} style={field} />
          <label style={label} htmlFor="wa-url">{tr('כתובת השרת (apiUrl), אפשר להשאיר ריק')}</label>
          <input id="wa-url" autoComplete="off" placeholder="https://api.green-api.com" value={apiUrl} onChange={(e) => setApiUrl(e.target.value)} style={field} />
          <button type="button" disabled={busy} onClick={connect} style={{ ...btn, background: pc, color: '#fff' }}>{busy ? tr('בודקים את הפרטים') : tr('חיבור')}</button>
        </div>
      )}
      {error && <p role="alert" style={{ fontSize: 'var(--t-sm)', color: 'var(--danger)', marginTop: 8, lineHeight: 1.5 }}>{error}</p>}
    </div>
  );
}
