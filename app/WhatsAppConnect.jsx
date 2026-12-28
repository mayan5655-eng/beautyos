'use client';

// app/WhatsAppConnect.jsx
//
// Settings > advanced: connect the business's own WhatsApp number (a GreenAPI instance) so the WhatsApp bot can answer the
// clients who write to it, and link her phone to it without leaving Kalmea. Server side: app/api/settings/whatsapp/route.ts
// and lib/greenApi/connect.ts.
//
// Two ways in:
//  - partner mode (GREENAPI_PARTNER_TOKEN set on the server, GET says partner:true): one button, Kalmea opens the instance.
//  - otherwise: she pastes idInstance and token from her own GreenAPI account.
// Either way, once the instance exists and is not yet linked, she links it here: a pairing code she types in WhatsApp on her
// phone (the easy path, no second screen needed), or a QR for when she is on a computer. We poll until GreenAPI says linked.
//
// Rendered only where deployFlags.botConnect is on (pilot list, webhook secret set): nothing here is shown to a business that
// cannot use it (2026-11-09 owner rule). The token field is write-only: it is sent once and never shown back.
import { useEffect, useRef, useState } from 'react';
import { tr, uiDir } from '@/lib/i18n/tr';
import { CardSkeleton, CardLoadError } from './CardLoadState';

const field = {
  width: '100%', border: '1px solid var(--line-2)', borderRadius: 'var(--r-sm)', padding: '10px 12px', fontSize: 'var(--t-sm)',
  fontFamily: 'inherit', outline: 'none', background: 'var(--surface-2)', direction: 'ltr', textAlign: 'left', marginBottom: 8,
};
const label = { fontSize: 'var(--t-xs)', color: 'var(--ink-3)', fontWeight: 600, marginBottom: 4, display: 'block' };
const note = { fontSize: 'var(--t-sm)', color: 'var(--ink-3)', marginBottom: 10, lineHeight: 1.6 };

function stateLine(state) {
  if (state === 'authorized') return { text: tr('הווטסאפ מחובר ומוכן'), good: true };
  if (state === 'notAuthorized') return { text: tr('הווטסאפ עוד לא מקושר. אפשר לקשר אותו כאן בקוד'), good: false };
  if (state === 'unreachable' || state === 'bad_credentials' || !state) return { text: tr('לא הצלחנו לבדוק את מצב המופע כרגע'), good: false };
  return { text: tr('מצב המופע ב-Green API: {0}', [state]), good: false };
}

/** "ABCD1234" reads in WhatsApp as "ABCD-1234": show it the same way. */
const prettyCode = (c) => (c && c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : c || '');

async function call(method, body) {
  const r = await fetch('/api/settings/whatsapp', {
    method, cache: 'no-store',
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  });
  const j = await r.json().catch(() => null);
  return { ok: r.ok && !!j && !!j.success, j };
}

export default function WhatsAppConnect({ pc, phone = '', onChange }) {
  const [status, setStatus] = useState(null); // { connected, partner?, idInstance?, state? }
  const [manual, setManual] = useState(false);
  const [idInstance, setIdInstance] = useState('');
  const [apiToken, setApiToken] = useState('');
  const [apiUrl, setApiUrl] = useState('');
  const [linkPhone, setLinkPhone] = useState(phone);
  const [code, setCode] = useState('');
  const [qr, setQr] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const qrTimer = useRef(null);

  const linking = !!(code || qr);
  const linked = status && status.connected && status.state === 'authorized';

  const loadStatus = (alive = { current: true }) => call('GET').catch(() => ({ ok: false, j: null }))
    .then(({ ok, j }) => { if (alive.current) setStatus(ok && j.enabled ? j : { connected: false, failed: !ok }); });
  useEffect(() => {
    const alive = { current: true };
    loadStatus(alive);
    return () => { alive.current = false; };
  }, []);

  // While a code or QR is on screen, ask every 4 seconds whether she has linked; stop as soon as she has.
  useEffect(() => {
    if (!linking || linked) return undefined;
    const t = setInterval(async () => {
      const { ok, j } = await call('GET').catch(() => ({ ok: false }));
      if (ok && j.connected && j.state === 'authorized') {
        setStatus((s) => ({ ...s, ...j, fresh: true }));
        setCode(''); setQr('');
      }
    }, 4000);
    return () => clearInterval(t);
  }, [linking, linked]);

  // GreenAPI refreshes its QR every 20 seconds.
  useEffect(() => () => clearInterval(qrTimer.current), []);

  function fail(j, fallback) { setError(j && j.error ? tr(j.error) : fallback); }

  function connected(j) {
    setApiToken('');
    setStatus((s) => ({ ...s, connected: true, idInstance: j.idInstance, state: j.state || 'notAuthorized', fresh: true }));
    onChange && onChange(j.idInstance);
  }

  async function run(fn) {
    setBusy(true); setError('');
    try { await fn(); } catch { setError(tr('משהו השתבש. כדאי לנסות שוב')); } finally { setBusy(false); }
  }

  const createInstance = () => run(async () => {
    const { ok, j } = await call('POST', { action: 'create' });
    if (!ok) return fail(j, tr('החיבור נכשל. כדאי לנסות שוב'));
    if (j.existing) { const g = await call('GET'); if (g.ok) setStatus(g.j); return; }
    connected(j);
  });

  const connectManual = () => run(async () => {
    if (!idInstance.trim() || !apiToken.trim()) { setError(tr('צריך למלא מספר מופע וטוקן')); return; }
    const { ok, j } = await call('POST', { action: 'connect', idInstance: idInstance.trim(), apiToken: apiToken.trim(), apiUrl: apiUrl.trim() });
    if (!ok) return fail(j, tr('החיבור נכשל. כדאי לנסות שוב'));
    connected(j);
  });

  const getCode = () => run(async () => {
    clearInterval(qrTimer.current); setQr('');
    const { ok, j } = await call('POST', { action: 'code', phone: linkPhone });
    if (!ok) return fail(j, tr('לא הצלחנו לקבל קוד כרגע. כדאי לנסות שוב בעוד דקה'));
    if (j.already) { setStatus((s) => ({ ...s, state: 'authorized', fresh: true })); return; }
    setCode(j.code);
  });

  async function loadQr() {
    const { ok, j } = await call('POST', { action: 'qr' }).catch(() => ({ ok: false }));
    if (ok && j.already) { clearInterval(qrTimer.current); setQr(''); setStatus((s) => ({ ...s, state: 'authorized', fresh: true })); return; }
    if (ok && j.png) { setQr(j.png); return; }
    clearInterval(qrTimer.current); setQr('');
    fail(j, tr('לא הצלחנו להציג קוד QR כרגע. כדאי לנסות שוב'));
  }
  const showQr = () => run(async () => {
    setCode('');
    await loadQr();
    clearInterval(qrTimer.current);
    qrTimer.current = setInterval(loadQr, 20000);
  });

  const disconnect = () => {
    if (!window.confirm(tr('לנתק את המספר? הבוט יפסיק לענות ללקוחות שכותבות אליו.'))) return;
    run(async () => {
      const { ok, j } = await call('DELETE');
      if (!ok) return fail(j, tr('הניתוק נכשל. כדאי לנסות שוב'));
      clearInterval(qrTimer.current); setCode(''); setQr('');
      setStatus((s) => ({ ...s, connected: false, idInstance: null, state: null, fresh: false }));
      onChange && onChange(null);
    });
  };

  // Mounted only where the connect screen is on (deployFlags.botConnect): a skeleton while the status loads, a retry if it failed.
  if (!status) return <CardSkeleton bare lines={3} testid="wa-connect-loading" />;
  if (status.failed) return <CardLoadError bare onRetry={() => { setStatus(null); loadStatus(); }} testid="wa-connect-error" />;
  const btn = { padding: '10px 18px', borderRadius: 'var(--r-sm)', border: 'none', fontSize: 'var(--t-sm)', fontWeight: 600, fontFamily: 'inherit', cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1 };
  const primary = { ...btn, background: pc, color: '#fff' };
  const secondary = { ...btn, background: 'var(--surface-2)', color: 'var(--ink-2)', border: '1px solid var(--line-2)' };
  const linkBtn = { background: 'none', border: 'none', padding: 0, color: 'var(--ink-2)', textDecoration: 'underline', fontSize: 'var(--t-sm)', fontFamily: 'inherit', cursor: 'pointer' };

  const manualForm = (
    <div>
      <p style={note}>{tr('כדי שהבוט יענה ללקוחות שכותבות לך, מחברים את מספר הווטסאפ של העסק דרך Green API. פותחים שם מופע ומעתיקים לכאן את מספר המופע ואת הטוקן. את הקישור לטלפון עושים אחר כך כאן, בקוד.')}</p>
      <label style={label} htmlFor="wa-id">{tr('מספר מופע (idInstance)')}</label>
      <input id="wa-id" inputMode="numeric" autoComplete="off" value={idInstance} onChange={(e) => setIdInstance(e.target.value)} style={field} />
      <label style={label} htmlFor="wa-token">{tr('טוקן (apiTokenInstance)')}</label>
      <input id="wa-token" type="password" autoComplete="off" value={apiToken} onChange={(e) => setApiToken(e.target.value)} style={field} />
      <label style={label} htmlFor="wa-url">{tr('כתובת השרת (apiUrl), אפשר להשאיר ריק')}</label>
      <input id="wa-url" autoComplete="off" placeholder="https://api.green-api.com" value={apiUrl} onChange={(e) => setApiUrl(e.target.value)} style={field} />
      <button type="button" disabled={busy} onClick={connectManual} style={primary}>{busy ? tr('בודקים את הפרטים') : tr('חיבור')}</button>
    </div>
  );

  const linkStep = (
    <div style={{ background: 'var(--surface-2)', border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', padding: 12, marginBottom: 10 }}>
      <p style={{ fontSize: 'var(--t-sm)', color: 'var(--ink)', fontWeight: 600, marginBottom: 6 }}>{tr('קישור הווטסאפ של העסק')}</p>
      {!code && !qr && (
        <div>
          <p style={note}>{tr('רושמים את מספר הווטסאפ של העסק ומקבלים קוד של 8 תווים. מקלידים אותו בווטסאפ בטלפון, ואין צורך במחשב.')}</p>
          <label style={label} htmlFor="wa-phone">{tr('מספר הווטסאפ של העסק')}</label>
          <input id="wa-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="0501234567" value={linkPhone} onChange={(e) => setLinkPhone(e.target.value)} style={field} />
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" disabled={busy} onClick={getCode} style={primary}>{busy ? tr('מכינים קוד, זה יכול לקחת עד חצי דקה') : tr('קבלת קוד קישור')}</button>
            <button type="button" disabled={busy} onClick={showQr} style={linkBtn}>{tr('אני ליד מחשב, להציג קוד QR')}</button>
          </div>
        </div>
      )}
      {code && (
        <div>
          <p dir="ltr" style={{ fontSize: 32, fontWeight: 700, letterSpacing: 4, textAlign: 'center', color: 'var(--ink)', margin: '8px 0 12px', fontFamily: 'ui-monospace, monospace' }}>{prettyCode(code)}</p>
          <ol style={{ ...note, paddingInlineStart: 20, margin: '0 0 10px' }}>
            <li>{tr('פותחים את הווטסאפ של העסק בטלפון')}</li>
            <li>{tr('הגדרות, ואז מכשירים מקושרים, ואז קישור מכשיר')}</li>
            <li>{tr('בוחרים "קישור עם מספר טלפון במקום זאת"')}</li>
            <li>{tr('מקלידים את הקוד שמופיע כאן')}</li>
          </ol>
          <p style={note}>{tr('הקוד תקף כשתי דקות. כשהקישור יצליח המסך יתעדכן לבד.')}</p>
          <button type="button" disabled={busy} onClick={getCode} style={linkBtn}>{tr('קוד חדש')}</button>
        </div>
      )}
      {qr && (
        <div style={{ textAlign: 'center' }}>
          <img src={`data:image/png;base64,${qr}`} alt={tr('קוד QR לקישור הווטסאפ')} width={220} height={220} style={{ display: 'block', margin: '4px auto 10px', imageRendering: 'pixelated' }} />
          <p style={note}>{tr('בווטסאפ של העסק: הגדרות, מכשירים מקושרים, קישור מכשיר, וסורקים. הקוד מתחלף כל 20 שניות.')}</p>
          <button type="button" disabled={busy} onClick={() => { clearInterval(qrTimer.current); setQr(''); }} style={linkBtn}>{tr('חזרה לקישור בקוד')}</button>
        </div>
      )}
    </div>
  );

  return (
    <div style={{ borderTop: '1px solid var(--line)', paddingTop: 12, marginTop: 4, marginBottom: 12, direction: uiDir() }}>
      <p style={{ fontSize: 'var(--t-sm)', color: 'var(--ink-2)', marginBottom: 6, fontWeight: 600 }}>{tr('חיבור מספר הווטסאפ של העסק')}</p>
      {status.connected ? (() => {
        const s = stateLine(status.state);
        return (
          <div>
            <p style={{ fontSize: 'var(--t-sm)', color: s.good ? 'var(--success)' : 'var(--ink-2)', marginBottom: 8, lineHeight: 1.5 }}>{s.text}</p>
            {!linked && linkStep}
            {linked && status.fresh && <p style={note}>{tr('עכשיו אפשר להדליק כאן את בוט הוואטסאפ ולמלא שאלות ותשובות.')}</p>}
            <button type="button" disabled={busy} onClick={disconnect} style={secondary}>{tr('ניתוק המספר')}</button>
          </div>
        );
      })() : status.partner && !manual ? (
        <div>
          <p style={note}>{tr('כדי שהבוט יענה ללקוחות שכותבות לך, מחברים את מספר הווטסאפ של העסק. לוחצים על הכפתור, ומיד אחר כך מקלידים קוד קצר בווטסאפ בטלפון.')}</p>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" disabled={busy} onClick={createInstance} style={primary}>{busy ? tr('פותחים את החיבור') : tr('חיבור הווטסאפ של העסק')}</button>
            <button type="button" onClick={() => setManual(true)} style={linkBtn}>{tr('יש לי כבר חשבון Green API')}</button>
          </div>
        </div>
      ) : manualForm}
      {error && <p role="alert" style={{ fontSize: 'var(--t-sm)', color: 'var(--danger)', marginTop: 8, lineHeight: 1.5 }}>{error}</p>}
    </div>
  );
}
