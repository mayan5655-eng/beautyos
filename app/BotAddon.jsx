'use client';

// app/BotAddon.jsx
//
// Settings > advanced: the WhatsApp bot as a paid monthly add-on, 149 ₪ (lib/pricing.ts BOT_ADDON). She turns it on here (the first month
// is charged to the card saved for her Kalmea subscription, then once a month), sees until when it is paid, cancels or resumes.
// Server side: app/api/billing/bot/route.ts. Rendered only where deployFlags.botOffer is on (the add-on switched on, billing on, the
// connect switches on, the table in place): nothing here is shown to a business that cannot buy it (2026-11-09 owner rule).
// Once it is on, the connect screen (app/WhatsAppConnect.jsx) opens right below it (`onChange` re-reads the deploy flags).
import { useEffect, useState } from 'react';
import { tr, uiDir } from '@/lib/i18n/tr';
import { BOT_ADDON, priceHe } from '@/lib/pricing';
import { priceNoteHe, newRequestId } from '@/lib/upgradesStore';
import { dateHe } from '@/lib/botAddon';

async function call(method, body) {
  const r = await fetch('/api/billing/bot', {
    method, cache: 'no-store',
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  });
  const j = await r.json().catch(() => null);
  return { ok: r.ok && !!j && !!j.success, status: r.status, j };
}

export default function BotAddon({ pc, onChange }) {
  const [st, setSt] = useState(null); // { view, periodEnd, card, price }
  const [confirm, setConfirm] = useState(false);
  const [rid, setRid] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ text: '', bad: false });

  useEffect(() => {
    let alive = true;
    call('GET').catch(() => ({ ok: false })).then(({ ok, j }) => { if (alive && ok && j.offer) setSt(j); });
    return () => { alive = false; };
  }, []);

  if (!st) return null;
  const price = Number(st.price) || BOT_ADDON.price;
  const end = dateHe(st.periodEnd);

  const btn = { padding: '10px 18px', borderRadius: 'var(--r-sm)', border: 'none', fontSize: 'var(--t-sm)', fontWeight: 600, fontFamily: 'inherit', cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1 };
  const primary = { ...btn, background: pc, color: '#fff' };
  const linkBtn = { background: 'none', border: 'none', padding: 0, color: 'var(--ink-2)', textDecoration: 'underline', fontSize: 'var(--t-sm)', fontFamily: 'inherit', cursor: busy ? 'default' : 'pointer' };
  const text = { fontSize: 'var(--t-sm)', color: 'var(--ink-2)', lineHeight: 1.6, marginBottom: 8 };

  function openConfirm() { setMsg({ text: '', bad: false }); setRid(newRequestId()); setConfirm(true); }

  async function buy() {
    setBusy(true); setMsg({ text: '', bad: false });
    try {
      const { ok, status, j } = await call('POST', { requestId: rid });
      if (ok) {
        setConfirm(false);
        setSt((s) => ({ ...s, view: 'active', periodEnd: j.periodEnd, releaseOn: null }));
        setMsg({ text: j.charged ? tr('הבוט הופעל. עכשיו מחברים למטה את מספר הווטסאפ של העסק') : tr('המנוי לבוט ממשיך'), bad: false });
        onChange && onChange();
        return;
      }
      // "Pending": the charge may have gone through; the same confirm (same id) can be asked again safely.
      if (status === 202) { setMsg({ text: tr((j && j.error) || 'אנחנו מחכות לאישור מחברת האשראי'), bad: false }); return; }
      setConfirm(false);
      setMsg({ text: j && j.error ? tr(j.error) : tr('החיוב לא הצליח, נסי שוב'), bad: true });
    } catch {
      setMsg({ text: tr('לא קיבלנו תשובה. אפשר ללחוץ שוב בבטחה, אותה בקשה לא תחויב פעמיים'), bad: true });
    } finally { setBusy(false); }
  }

  async function cancel() {
    if (!window.confirm(tr('לבטל את המנוי לבוט? הבוט ימשיך לענות עד {0}, ולא תחויבי יותר', [end]))) return;
    setBusy(true); setMsg({ text: '', bad: false });
    try {
      const { ok, j } = await call('DELETE');
      if (!ok) { setMsg({ text: j && j.error ? tr(j.error) : tr('הביטול לא הצליח, נסי שוב'), bad: true }); return; }
      setSt((s) => ({ ...s, view: 'canceled', periodEnd: j.periodEnd }));
    } catch {
      setMsg({ text: tr('הביטול לא הצליח, נסי שוב'), bad: true });
    } finally { setBusy(false); }
  }

  const confirmBox = confirm && (
    <div role="dialog" aria-label={tr('אישור חיוב')} style={{ background: 'var(--surface)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-sm)', padding: 12, marginTop: 8 }}>
      <p style={{ ...text, color: 'var(--ink)' }}>
        {tr('{0} יחויבו עכשיו בכרטיס שמסתיים ב-', [priceHe(price)])}<bdi dir="ltr">{st.card && st.card.last4}</bdi>{tr(', ואחר כך פעם בחודש עד שתבטלי.')}
      </p>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="button" disabled={busy} onClick={buy} style={primary}>{busy ? tr('מחייבות') : tr('אישור וחיוב')}</button>
        <button type="button" disabled={busy} onClick={() => setConfirm(false)} style={linkBtn}>{tr('לא עכשיו')}</button>
      </div>
    </div>
  );

  return (
    <div id="bot-addon" style={{ borderTop: '1px solid var(--line)', paddingTop: 12, marginTop: 4, marginBottom: 12, direction: uiDir() }}>
      <p style={{ fontSize: 'var(--t-sm)', color: 'var(--ink-2)', marginBottom: 6, fontWeight: 600 }}>{tr('בוט ווטסאפ חכם')}</p>

      {st.view === 'offer' && (
        <div>
          <p style={text}>{tr('עונה ללקוחות שלך בווטסאפ גם כשאת באמצע טיפול או אחרי שעות העבודה. מציע תורים פנויים אמיתיים מהיומן, עונה לפי השאלות והתשובות שלך, ושאלות רגישות משאיר לאישור שלך.')}</p>
          <ul style={{ ...text, paddingInlineStart: 18, margin: '0 0 10px' }}>
            <li>{tr('עונה בעברית, בערבית ובאנגלית')}</li>
            <li>{tr('שאלות ותשובות מוכנות לבחירה, ואפשר לערוך כל אחת')}</li>
            <li>{tr('מתחבר למספר הווטסאפ של העסק בקוד קצר מהטלפון')}</li>
          </ul>
          <p style={{ fontSize: 'var(--t-lg, 18px)', fontWeight: 700, color: 'var(--ink)', marginBottom: 2 }}>{tr('{0} לחודש', [priceHe(price)])}</p>
          <p style={{ fontSize: 'var(--t-xs)', color: 'var(--ink-3)', marginBottom: 10 }}>{tr(priceNoteHe())}. {tr('אפשר לבטל בכל רגע')}</p>
          {st.card
            ? (!confirm && <button type="button" disabled={busy} onClick={openConfirm} style={primary}>{tr('הפעלת הבוט')}</button>)
            : <p style={text}>{tr('כדי להפעיל את הבוט צריך כרטיס שמור במנוי שלך. אפשר להוסיף אותו במסך המנוי.')}</p>}
          {confirmBox}
        </div>
      )}

      {st.view === 'active' && (
        <div>
          <p style={{ ...text, color: 'var(--success)' }}>{tr('הבוט פעיל. החיוב הבא, {0}, יהיה ב-{1}', [priceHe(price), end])}</p>
          <button type="button" disabled={busy} onClick={cancel} style={linkBtn}>{tr('ביטול המנוי לבוט')}</button>
        </div>
      )}

      {st.view === 'canceled' && (
        <div>
          <p style={text}>{tr('המנוי לבוט בוטל. הבוט ימשיך לענות עד {0}, ולא תחויבי יותר.', [end])}</p>
          {st.releaseOn && <p style={text}>{tr('אם המנוי לא יחודש, החיבור לווטסאפ יוסר ב-{0}.', [dateHe(st.releaseOn)])}</p>}
          <button type="button" disabled={busy} onClick={buyResume} style={primary}>{tr('המשך המנוי לבוט')}</button>
        </div>
      )}

      {st.view === 'lapsed' && (
        <div>
          <p style={{ ...text, color: 'var(--danger)' }}>{tr('החיוב החודשי לבוט לא עבר, והבוט הפסיק לענות ללקוחות.')}</p>
          {st.releaseOn && <p style={text}>{tr('אם הבוט לא יופעל מחדש, החיבור לווטסאפ יוסר ב-{0}. אחר כך אפשר יהיה לחבר שוב.', [dateHe(st.releaseOn)])}</p>}
          {st.card
            ? (!confirm && <button type="button" disabled={busy} onClick={openConfirm} style={primary}>{tr('הפעלה מחדש ב-{0} לחודש', [priceHe(price)])}</button>)
            : <p style={text}>{tr('כדי להפעיל את הבוט צריך כרטיס שמור במנוי שלך. אפשר להוסיף אותו במסך המנוי.')}</p>}
          {confirmBox}
        </div>
      )}

      {msg.text && <p role={msg.bad ? 'alert' : 'status'} style={{ fontSize: 'var(--t-sm)', color: msg.bad ? 'var(--danger)' : 'var(--ink-2)', marginTop: 8, lineHeight: 1.5 }}>{msg.text}</p>}
    </div>
  );

  // Resuming a canceled month charges nothing (the month is paid); the server answers charged:false.
  // She confirms first, with the amount in front of her (audit 2026-12-15): the server may still charge when the paid month is over.
  async function buyResume() {
    if (!window.confirm(tr('להמשיך את המנוי לבוט? החיוב הבא, {0}, יהיה ב-{1}, ואחר כך פעם בחודש עד שתבטלי.', [priceHe(price), end]))) return;
    setBusy(true); setMsg({ text: '', bad: false });
    try {
      const { ok, j } = await call('POST', { requestId: newRequestId() });
      if (!ok) { setMsg({ text: j && j.error ? tr(j.error) : tr('החיוב לא הצליח, נסי שוב'), bad: true }); return; }
      setSt((s) => ({ ...s, view: 'active', periodEnd: j.periodEnd, releaseOn: null }));
      setMsg({ text: tr('המנוי לבוט ממשיך'), bad: false });
    } catch {
      setMsg({ text: tr('משהו השתבש. כדאי לנסות שוב'), bad: true });
    } finally { setBusy(false); }
  }
}
