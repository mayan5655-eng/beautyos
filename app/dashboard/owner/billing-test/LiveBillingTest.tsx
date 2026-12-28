'use client'

// The 1 ₪ live test of the Kalmea subscription (app/api/billing/live-test). Three steps on one card: open Grow's card page for the test
// business, see what happened (the card and the charge), and end the test so nothing is ever charged again.
import { useEffect, useState } from 'react'

const input = { width: '100%', minHeight: 44, border: '1px solid #D9CFDD', borderRadius: 10, padding: '0 10px', fontSize: 15, fontFamily: 'inherit', boxSizing: 'border-box' as const, marginBottom: 8 }
const btn = { minHeight: 44, padding: '0 16px', borderRadius: 999, border: 'none', background: '#183024', color: '#fff', fontWeight: 700, fontSize: 15, fontFamily: 'inherit', cursor: 'pointer' }
const ghost = { ...btn, background: '#fff', color: '#183024', border: '1px solid #183024' }
const ERR: Record<string, string> = {
  phone: 'צריך מספר נייד ישראלי (05…).', name: 'צריך שם ושם משפחה.', 'not-live': 'החיוב האמיתי לא פעיל בשרת.',
  tenant: 'לא הצלחנו להכין את עסק הבדיקה.', grow: 'Grow לא פתחה את עמוד הכרטיס. נסי שוב בעוד רגע.',
  running: 'יש כבר בדיקה פתוחה. מסיימים אותה למטה, ואז אפשר להתחיל שוב.', done: 'הבדיקה כבר בוצעה והחיוב עבר. בדיקה נוספת צריכה אישור חדש.',
}
type Pay = { amount: number; status: string; provider_payment_id: string | null; error: string | null; created_at: string }
type Sub = { status: string; price: number; card_last4: string | null; next_charge_at: string | null; canceled_at: string | null }
const PAY_HE: Record<string, string> = { succeeded: 'עבר', failed: 'לא עבר', pending: 'ממתין לתשובה', unknown: 'לא ידוע, נבדק שוב' }
const SUB_HE: Record<string, string> = { active: 'פעיל (החיוב הבא בעוד חודש, אם לא מסיימים)', canceled: 'הסתיים, לא יהיו עוד חיובים', past_due: 'חיוב נכשל', trialing: 'בניסיון' }

export default function LiveBillingTest() {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [st, setSt] = useState<{ sub: Sub | null; payments: Pay[] } | null>(null)

  async function call(action: string, extra: Record<string, unknown> = {}) {
    const r = await fetch('/api/billing/live-test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...extra }) })
    return r.json().catch(() => ({ ok: false }))
  }
  async function refresh() { const j = await call('status'); if (j.ok) setSt({ sub: j.sub, payments: j.payments || [] }) }
  useEffect(() => { refresh() }, [])

  async function start(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true)
    const j = await call('start', { fullName: name, phone })
    setBusy(false)
    if (j.ok && j.url) { window.location.href = j.url; return }
    setErr(ERR[j.reason] || 'לא הצלחנו לפתוח את עמוד הכרטיס. נסי שוב.')
  }
  async function stop() {
    setErr(''); setBusy(true)
    const j = await call('stop')
    setBusy(false)
    if (!j.ok) setErr('לא הצלחנו לסיים. נסי שוב.')
    refresh()
  }

  const fmt = (iso: string) => new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
  return (
    <div data-testid="billing-live-test">
      <form onSubmit={start}>
        <input style={input} placeholder="שם ושם משפחה (כמו על הכרטיס)" value={name} onChange={(e) => setName(e.target.value)} required aria-label="שם ושם משפחה" />
        <input style={input} dir="ltr" type="tel" placeholder="נייד" value={phone} onChange={(e) => setPhone(e.target.value)} required aria-label="נייד" />
        <button type="submit" style={{ ...btn, opacity: busy ? 0.7 : 1 }} disabled={busy}>שלב 1: לעמוד שמירת הכרטיס ב-Grow (חיוב 1 ₪)</button>
      </form>
      {err && <p role="alert" style={{ color: '#8A3B2E', fontSize: 14, margin: '8px 0 0' }}>{err}</p>}

      <div style={{ marginTop: 16, fontSize: 14, lineHeight: 1.7 }}>
        <b>שלב 2: מה קרה</b>{' '}
        <button type="button" onClick={refresh} style={{ ...ghost, minHeight: 32, padding: '0 12px', fontSize: 13 }}>רענון</button>
        {!st?.sub && <p style={{ margin: '6px 0 0', color: '#5C4F63' }}>עוד לא נשמר כרטיס בעסק הבדיקה.</p>}
        {st?.sub && <p style={{ margin: '6px 0 0' }}>מנוי הבדיקה: {SUB_HE[st.sub.status] || st.sub.status}{st.sub.card_last4 ? `, כרטיס שמסתיים ב-${st.sub.card_last4}` : ''}</p>}
        {st?.payments.map((p, i) => (
          <p key={i} style={{ margin: '4px 0 0' }} data-testid="billing-live-test-pay">
            {fmt(p.created_at)} · {p.amount} ₪ · {PAY_HE[p.status] || p.status}{p.provider_payment_id ? ` · מספר עסקה ב-Grow: ${p.provider_payment_id}` : ''}{p.error ? ` · ${p.error}` : ''}
          </p>
        ))}
      </div>

      <div style={{ marginTop: 16 }}>
        <b style={{ fontSize: 14 }}>שלב 3: לסיים את הבדיקה</b>
        <p style={{ fontSize: 14, color: '#5C4F63', margin: '4px 0 8px', lineHeight: 1.7 }}>מבטל את מנוי הבדיקה ומוחק ממנו את הכרטיס השמור, כך ששום חיוב לא יקרה שוב. את ה-1 ₪ עצמו מבטלים ב-Grow.</p>
        <button type="button" onClick={stop} style={{ ...ghost, opacity: busy ? 0.7 : 1 }} disabled={busy || !st?.sub || st.sub.status === 'canceled'}>לסיים את הבדיקה</button>
      </div>
    </div>
  )
}
