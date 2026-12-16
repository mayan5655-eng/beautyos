'use client'
// app/dashboard/owner/book/BookGrantForm.tsx
//
// Her manual grant of "512 פרוטוקולים" (/api/book-sale/grant): by email, or for a paid row that could not be linked; and taking access
// back. The answer is a welcome link she copies and sends the buyer herself. Nothing is sent from here.
import { useState } from 'react'
import CopyButton from '../signups/CopyButton'

const input = { width: '100%', minHeight: 44, border: '1px solid #D9CFDD', borderRadius: 10, padding: '0 10px', fontSize: 15, fontFamily: 'inherit', boxSizing: 'border-box' as const, marginBottom: 8 }
const btn = { minHeight: 44, padding: '0 16px', borderRadius: 999, border: 'none', background: '#183024', color: '#fff', fontWeight: 700, fontSize: 15, fontFamily: 'inherit', cursor: 'pointer' }
const ERR: Record<string, string> = { email: 'האימייל לא נראה תקין.', account: 'לא הצלחנו לפתוח חשבון לאימייל הזה.', store: 'לא נשמר. נסי שוב.', 'not-found': 'הרכישה לא נמצאה.' }

function Result({ url, existing }: { url: string; existing: boolean }) {
  return (
    <div style={{ background: '#E8F1EA', borderRadius: 10, padding: '10px 12px', marginTop: 8, fontSize: 14, lineHeight: 1.6 }}>
      <p style={{ margin: '0 0 6px' }}>{existing ? 'הספר נוסף לחשבון Kalmea שכבר קיים: היא נכנסת עם הסיסמה שלה. הקישור מוביל לכניסה.' : 'נפתח לה חשבון ספר. בקישור היא בוחרת סיסמה ומתחילה לקרוא.'}</p>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <code dir="ltr" style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere', fontSize: 12 }}>{url}</code>
        <CopyButton text={url} label="העתקת הקישור" />
      </div>
    </div>
  )
}

async function post(body: Record<string, unknown>) {
  const r = await fetch('/api/book-sale/grant', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return r.json().catch(() => ({ ok: false, reason: 'store' }))
}

export default function BookGrantForm() {
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [lang, setLang] = useState('he')
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState<{ url: string; existing: boolean } | null>(null)
  const [err, setErr] = useState('')
  async function go(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setRes(null); setBusy(true)
    const j = await post({ email, fullName: name, phone, lang })
    setBusy(false)
    if (j.ok) setRes({ url: j.welcomeUrl, existing: !!j.existing })
    else setErr(ERR[j.reason] || 'לא נשמר. נסי שוב.')
  }
  return (
    <form onSubmit={go}>
      <input style={input} dir="ltr" type="email" placeholder="אימייל של הקונה" value={email} onChange={(e) => setEmail(e.target.value)} required aria-label="אימייל של הקונה" />
      <input style={input} placeholder="שם (לא חובה)" value={name} onChange={(e) => setName(e.target.value)} aria-label="שם" />
      <input style={input} dir="ltr" type="tel" placeholder="טלפון (לא חובה)" value={phone} onChange={(e) => setPhone(e.target.value)} aria-label="טלפון" />
      <select style={input} value={lang} onChange={(e) => setLang(e.target.value)} aria-label="שפת הקונה">
        <option value="he">עברית</option><option value="ar">ערבית</option><option value="en">אנגלית</option>
      </select>
      <button type="submit" style={{ ...btn, opacity: busy ? 0.7 : 1 }} disabled={busy}>לפתוח את הספר</button>
      {err && <p role="alert" style={{ color: '#8A3B2E', fontSize: 14, margin: '8px 0 0' }}>{err}</p>}
      {res && <Result {...res} />}
    </form>
  )
}

export function RowActions({ id, status }: { id: string; status: string }) {
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState<{ url: string; existing: boolean } | null>(null)
  const [msg, setMsg] = useState('')
  if (status !== 'needs_review' && status !== 'granted') return null
  async function grant() {
    setBusy(true); setMsg('')
    const j = await post({ purchaseId: id })
    setBusy(false)
    if (j.ok) setRes({ url: j.welcomeUrl, existing: !!j.existing }); else setMsg(ERR[j.reason] || 'לא נשמר.')
  }
  async function revoke() {
    if (!window.confirm('לבטל את הגישה לספר לרכישה הזו?')) return
    setBusy(true)
    const j = await post({ purchaseId: id, revoke: true })
    setBusy(false)
    setMsg(j.ok ? 'הגישה בוטלה. רענני את העמוד.' : 'לא בוטל.')
  }
  const small = { background: 'none', border: '1px solid #D9CFDD', borderRadius: 999, padding: '4px 12px', fontSize: 13, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer', color: '#183024', marginTop: 6, marginInlineEnd: 6 }
  return (
    <div>
      <button type="button" style={small} onClick={grant} disabled={busy}>{status === 'needs_review' ? 'לפתוח ולקבל קישור' : 'קישור חדש לבחירת סיסמה'}</button>
      {status === 'granted' && <button type="button" style={small} onClick={revoke} disabled={busy}>ביטול גישה</button>}
      {msg && <p style={{ fontSize: 13, margin: '4px 0 0' }}>{msg}</p>}
      {res && <Result {...res} />}
    </div>
  )
}

// Her live test of the checkout (/api/book-sale/test): the real Grow page on her account for 1 ₪, the public sale page stays off.
// Best with an email that has no Kalmea account yet, so the whole new-buyer path is tested (choose a password, the book opens).
export function LiveTestForm() {
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function go(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true)
    const r = await fetch('/api/book-sale/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, fullName: name, phone, lang: 'he' }) })
    const j = await r.json().catch(() => ({ ok: false }))
    setBusy(false)
    if (j.ok && j.url) { window.location.href = j.url; return }
    setErr(j.reason === 'email' ? 'האימייל לא נראה תקין.' : j.reason === 'name' ? 'צריך שם ושם משפחה.' : j.reason === 'phone' ? 'צריך מספר נייד ישראלי.' : 'לא הצלחנו לפתוח את עמוד התשלום. נסי שוב.')
  }
  return (
    <form onSubmit={go} data-testid="book-live-test">
      <input style={input} dir="ltr" type="email" placeholder="אימייל לבדיקה (רצוי חדש)" value={email} onChange={(e) => setEmail(e.target.value)} required aria-label="אימייל לבדיקה" />
      <input style={input} placeholder="שם ושם משפחה" value={name} onChange={(e) => setName(e.target.value)} required aria-label="שם ושם משפחה" />
      <input style={input} dir="ltr" type="tel" placeholder="נייד" value={phone} onChange={(e) => setPhone(e.target.value)} required aria-label="נייד" />
      <button type="submit" style={{ ...btn, opacity: busy ? 0.7 : 1 }} disabled={busy}>לעמוד התשלום ב-Grow (1 ₪)</button>
      {err && <p role="alert" style={{ color: '#8A3B2E', fontSize: 14, margin: '8px 0 0' }}>{err}</p>}
    </form>
  )
}
