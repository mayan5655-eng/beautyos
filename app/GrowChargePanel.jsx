'use client';

// app/GrowChargePanel.jsx
//
// In the cashier, after a treatment: "charge by card through Grow". It renders NOTHING unless the business has
// Grow connected and switched on (and the platform is configured), so a cosmetician who never opted in sees no
// change in her cashier.
//
// Pressing it asks Grow for a payment page on HER account and shows the link; nobody is charged until the client
// pays on that page. Nothing is sent from here: she opens or shares the link herself. When the callback marks the
// payment paid the receipt is created for her automatically, so this panel tells her NOT to also press the normal
// "record payment" button for the same visit.

import { useEffect, useRef, useState } from 'react';
import { METHOD_LABEL_HE, methodProblem } from '@/lib/grow/methods';
import { tr, trv, getActiveLang } from "@/lib/i18n/tr";
import { chargeLinkMessage } from "@/lib/clientTexts";

// The client's number as a wa.me link (Israeli 05x becomes 9725x), with the payment link already typed in. She presses send herself.
const waHref = (phone, name, amount, url) => {
  const d = String(phone || '').replace(/\D/g, '');
  if (d.length < 9) return null;
  const intl = d.startsWith('0') ? '972' + d.slice(1) : d;
  // To her client, in the business's language (her app runs in it; lib/clientTexts.ts). Hebrew is the text it always was.
  const msg = chargeLinkMessage({ lang: getActiveLang(), clientName: name, amount, url });
  return `https://wa.me/${intl}?text=${encodeURIComponent(msg)}`;
};

const money = (n) => `₪${Math.round(Number(n) || 0).toLocaleString('en-US')}`;

// loyalty: { reward, stampsUsed } when the loyalty card's reward is applied to this visit, else null. It travels WITH the charge, so the
// server consumes the reward when the link is paid (lib/grow/service.ts); onPaid is no longer what keeps the reward from being reused.
// membership: { membershipId, service } when a client membership credit took a treatment off this amount (app/MembershipTill.jsx). It
// travels WITH the charge: the server holds the credit while the link is payable and uses it when Grow says paid, however late.
// onWaiting(true|false): while a link waits for the client (owner decision 11, 2026-12-15) the till's "רשמי תשלום" is off, so the
// same treatment is never recorded twice. Back to false when the payment arrives, after ~4 minutes with no answer, or on close.
// onLinkOpen(true|false): a link for this visit exists and is not known paid (waiting OR stale). After the ~4 minutes the button is on
// again (decision 11 keeps it), so the till asks before recording by hand while this is true (audit 2026-12-15, finding 6).
// creditUsed / depositUsed: the client's credit and the booking deposit taken off this amount. They travel WITH the charge
// (audit 2026-12-15, fix-money-server): the server checks and stores them, and uses them when the link is paid. Its answer's
// serverConsumes ({ credit, deposit }) goes to onPaid(receiptId, serverConsumes), so the till does not mark them a second time.
export default function GrowChargePanel({ amount, description, client, appointmentId, loyalty = null, membership = null, packageId = null, creditUsed = 0, depositUsed = 0, pc, pcTint, toast, onPaid, onWaiting, onLinkOpen }) {
  const [ready, setReady] = useState(false);
  const [mock, setMock] = useState(false);
  const [qr, setQr] = useState('');
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState(null); // { url, paymentId }
  const [state, setState] = useState('idle'); // idle | waiting | stale (no answer after ~4 minutes) | paid
  // How the client pays: one chip per method this deployment has a Grow page code for (lib/grow/methods.ts). One method, no chips.
  const [methods, setMethods] = useState(['card']);
  const [method, setMethod] = useState('card');
  const timer = useRef(null);
  const serverConsumesRef = useRef(null);

  useEffect(() => {
    let alive = true;
    fetch('/api/grow/status').then((r) => r.json()).then((j) => {
      if (alive && j?.success && j.platform?.configured && j.account?.connected && j.account.enabled) { setReady(true); setMock(j.mode === 'mock'); if (Array.isArray(j.methods) && j.methods.length) { setMethods(j.methods); setMethod(j.methods[0]); } }
    }).catch(() => {});
    return () => { alive = false; if (timer.current) clearInterval(timer.current); };
  }, []);

  const waiting = state === 'waiting' && !!link;
  useEffect(() => { onWaiting?.(waiting); }, [waiting]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onWaiting?.(false), []); // eslint-disable-line react-hooks/exhaustive-deps
  const linkOpen = !!link && (state === 'waiting' || state === 'stale');
  useEffect(() => { onLinkOpen?.(linkOpen); }, [linkOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onLinkOpen?.(false), []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ready) return null;

  const poll = (paymentId) => {
    let tries = 0;
    if (timer.current) clearInterval(timer.current);
    timer.current = setInterval(async () => {
      tries += 1;
      if (tries > 60) { clearInterval(timer.current); setState('stale'); return; }
      try {
        const j = await (await fetch('/api/grow/status')).json();
        const p = (j?.payments || []).find((x) => x.id === paymentId);
        if (p && p.status === 'paid' && p.receipt_id) {
          clearInterval(timer.current);
          setState('paid');
          toast?.('התשלום התקבל ואישור התשלום נרשם בקופה');
          onPaid?.(p.receipt_id, serverConsumesRef.current);
        }
      } catch { /* try again on the next tick */ }
    }, 4000);
  };

  const charge = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await fetch('/api/grow/charge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount, description, clientName: client?.name || '', phone: client?.phone || '', clientId: client?.id ?? null, appointmentId: appointmentId ?? null, method, loyalty: loyalty || null, membership: membership || null, package: packageId ? { packageId } : null,
          credit: Number(creditUsed) > 0 ? Number(creditUsed) : null, deposit: Number(depositUsed) > 0 ? { used: Number(depositUsed) } : null }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) { toast?.(j?.error ? trv(j.error) : tr('לא הצלחנו לפתוח דף תשלום'), 'error'); return; }
      serverConsumesRef.current = j.serverConsumes && typeof j.serverConsumes === 'object' ? { credit: !!j.serverConsumes.credit, deposit: !!j.serverConsumes.deposit, package: !!j.serverConsumes.package } : null;
      setLink({ url: j.url, paymentId: j.paymentId });
      // Card details never touch Kalmea: the QR only encodes Grow's own payment page address.
      import('qrcode').then((m) => m.toDataURL(j.url, { margin: 1, width: 180 })).then(setQr).catch(() => setQr(''));
      setState('waiting');
      poll(j.paymentId);
    } catch {
      toast?.('אין חיבור. דף התשלום לא נפתח, נסי שוב', 'error');
    } finally { setBusy(false); }
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(link.url); toast?.('הקישור הועתק'); } catch { toast?.('ההעתקה נחסמה, סמני והעתיקי ידנית', 'error'); }
  };

  return (
    <div data-testid="grow-charge" style={{ background: pcTint, borderRadius: 'var(--r-sm)', padding: '10px 12px', marginBottom: 10 }}>
      {mock && <p style={{ fontSize: 'var(--t-xs)', fontWeight: 700, color: 'var(--ink)', marginBottom: 6 }}>{tr("מצב בדיקה: לא נגבה כסף אמיתי")}</p>}
      {state === 'idle' && methods.length > 1 && (
        <div role="radiogroup" aria-label={tr("איך הלקוחה משלמת")} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
          {methods.map((m) => (
            <button key={m} type="button" role="radio" aria-checked={method === m} onClick={() => setMethod(m)}
              style={{ padding: '7px 12px', minHeight: 40, borderRadius: 'var(--r-full)', border: `1px solid ${method === m ? pc : 'var(--line-2)'}`, background: method === m ? 'var(--surface)' : 'transparent', color: 'var(--ink)', fontWeight: method === m ? 700 : 500, fontSize: 'var(--t-sm)', cursor: 'pointer', fontFamily: 'inherit' }}>
              {METHOD_LABEL_HE[m] || m}
            </button>
          ))}
        </div>
      )}
      {state === 'idle' && methodProblem(method, Number(amount) || 0) && (
        <p style={{ fontSize: 'var(--t-xs)', color: 'var(--danger)', marginBottom: 6 }}>{methodProblem(method, Number(amount) || 0)}</p>
      )}
      {state === 'idle' && (
        <button type="button" onClick={charge} disabled={busy || !(amount > 0)} className="primary-btn" style={{ width: '100%', padding: '10px 0', background: 'var(--surface)', color: pc, border: `1px solid ${pc}`, fontSize: 'var(--t-sm)', fontWeight: 700 }}>
          {busy ? tr("פותחת דף תשלום…") : method === 'wallet' ? tr("בקשת תשלום {0} (כרטיס, ביט, Apple Pay, Google Pay)", [money(amount)]) : method === 'card' ? tr("חיוב בכרטיס אשראי {0}", [money(amount)]) : method === 'bit' ? tr("דף תשלום בביט {0}", [money(amount)]) : tr("דף תשלום ב-{0} {1}", [METHOD_LABEL_HE[method], money(amount)])}
        </button>
      )}
      {state === 'stale' && link && (
        <div data-testid="grow-charge-stale">
          <p style={{ fontSize: 'var(--t-sm)', color: 'var(--ink)', fontWeight: 600, marginBottom: 6 }}>{tr("עוד לא קיבלנו אישור על התשלום. אם הלקוחה כבר שילמה, האישור יירשם בקופה ברגע שיגיע.")}</p>
          <button type="button" onClick={() => { setState('waiting'); poll(link.paymentId); }} style={{ padding: '8px 12px', background: 'var(--surface)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-sm)', fontSize: 'var(--t-sm)', cursor: 'pointer', fontFamily: 'inherit', fontWeight: 700 }}>{tr("לבדוק שוב")}</button>
        </div>
      )}
      {state === 'waiting' && link && (
        <div>
          <p style={{ fontSize: 'var(--t-sm)', color: 'var(--ink)', fontWeight: 600, marginBottom: 6 }}>{tr("דף התשלום מוכן. הלקוחה משלמת בו, ואת לא צריכה לעשות עוד כלום.")}</p>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <a href={link.url} target="_blank" rel="noreferrer" className="primary-btn" style={{ padding: '8px 12px', background: pc, color: 'var(--pc-contrast)', borderRadius: 'var(--r-sm)', textDecoration: 'none', fontSize: 'var(--t-sm)', fontWeight: 700 }}>{tr("פתיחת דף התשלום")}</a>
            {waHref(client?.phone, client?.name, amount, link.url) && <a href={waHref(client?.phone, client?.name, amount, link.url)} target="_blank" rel="noreferrer" style={{ padding: '8px 12px', background: 'var(--surface)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-sm)', fontSize: 'var(--t-sm)', color: 'var(--ink)', textDecoration: 'none', fontWeight: 700 }}>{tr("שליחה בוואטסאפ")}</a>}
            <button type="button" onClick={copy} style={{ padding: '8px 12px', background: 'var(--surface)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-sm)', fontSize: 'var(--t-sm)', cursor: 'pointer', fontFamily: 'inherit' }}>{tr("העתקת קישור")}</button>
          </div>
          {qr && <img src={qr} alt={tr("קוד QR לדף התשלום")} width={140} height={140} style={{ display: 'block', margin: '10px auto 0', borderRadius: 'var(--r-sm)', background: '#fff' }} />}
          <p style={{ fontSize: 'var(--t-xs)', color: 'var(--ink-3)', marginTop: 6, lineHeight: 1.6 }}>
            {tr("ברגע שהתשלום מתקבל, אישור התשלום נרשם בקופה אוטומטית. אל תלחצי \"רשמי תשלום\" על אותו טיפול, כדי לא לרשום פעמיים.")}
          </p>
        </div>
      )}
      {state === 'paid' && <p style={{ fontSize: 'var(--t-sm)', color: 'var(--success)', fontWeight: 700 }}>{tr("התשלום התקבל ✓ אישור התשלום נרשם בקופה. המסמך החוקי יגיע מ-Grow בנפרד.")}</p>}
    </div>
  );
}
