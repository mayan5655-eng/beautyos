// app/dashboard/owner/book/page.tsx
//
// "512 פרוטוקולים" sold on its own (lib/bookSale.ts): every purchase, newest first, and her manual grant (the backup: a payment that
// came another way, or a Grow payment whose account could not be linked). Platform admins only, like every owner screen.
// Shows what the buyer typed (name, email, phone) because she needs it to help a buyer; nothing about her businesses' clients.
import { requireOwner } from '../loader'
import { OwnerShell, Unavailable, card, muted, h2 } from '../OwnerShell'
import { supabaseBookRepo, bookTableMissing } from '@/lib/bookSaleServer'
import { BOOK_PRICE, BOOK_LIST_PRICE, bookSaleEnabled, type BookPurchase } from '@/lib/bookSale'
import BookGrantForm, { RowActions, LiveTestForm } from './BookGrantForm'

export const dynamic = 'force-dynamic'
export const revalidate = 0

const STATUS_HE: Record<string, string> = {
  pending: 'נפתח עמוד תשלום, עוד לא שולם',
  granted: 'פתוח לקריאה',
  needs_review: 'שולם, צריך לפתוח ידנית',
  failed: 'התשלום לא עבר',
  revoked: 'הגישה בוטלה',
}
const fmt = (iso?: string | null) => (iso ? new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '')

export default async function OwnerBookPage() {
  const { db } = await requireOwner()
  let rows: BookPurchase[] | null = null
  let missing = false
  try {
    rows = await supabaseBookRepo(db).list(150)
  } catch (e) {
    missing = bookTableMissing(e as { code?: string; message?: string })
  }
  const paid = (rows || []).filter((r) => r.source === 'grow' && (r.status === 'granted' || r.status === 'needs_review'))
  const review = (rows || []).filter((r) => r.status === 'needs_review')
  return (
    <OwnerShell title="ספר הפרוטוקולים">
      <p style={{ ...muted, marginBottom: 12 }}>
        קנייה של 512 הפרוטוקולים בנפרד: {BOOK_PRICE} ₪ (במקום {BOOK_LIST_PRICE} ₪), תשלום אחד ב-Grow על החשבון שלך. אחרי תשלום שמאושר ב-Grow
        הספר נפתח לבד. עמוד המכירה {bookSaleEnabled() ? 'פעיל: kalmea.app/protocols' : 'כבוי כרגע (BOOK_SALE_ENABLED)'}.
      </p>
      {missing && <Unavailable>צריך להריץ קודם את קובץ ה-SQL book_purchases_2026-12-16 ב-Supabase. עד אז אין רכישות ואין פתיחה ידנית.</Unavailable>}
      {!missing && rows === null && <Unavailable>לא הצלחנו לקרוא את הרכישות כרגע. אפשר לרענן בעוד רגע.</Unavailable>}
      {rows && (
        <>
          <div style={card}>
            <p style={{ ...muted, margin: 0 }}>שולמו ב-Grow: <b>{paid.length}</b> · צריך לפתוח ידנית: <b>{review.length}</b></p>
          </div>
          <div style={card}>
            <h2 style={h2}>פתיחה ידנית</h2>
            <p style={{ ...muted, marginBottom: 8 }}>
              לקונה ששילמה בדרך אחרת. נפתח לה חשבון ספר (או שהספר נוסף לחשבון Kalmea שכבר יש לה), ותקבלי קישור לשלוח לה בעצמך, שבו היא בוחרת סיסמה.
              מכאן לא נשלחת שום הודעה.
            </p>
            <BookGrantForm />
          </div>
          <div style={card}>
            <h2 style={h2}>בדיקה אמיתית ב-1 ₪</h2>
            <p style={{ ...muted, marginBottom: 8 }}>
              עמוד התשלום האמיתי של Grow, על החשבון שלך, על סך 1 ₪. את מקלידה את פרטי הכרטיס בעמוד של Grow. עמוד המכירה הציבורי נשאר כבוי.
              אחרי התשלום נפתח עמוד הבחירה בסיסמה, והרכישה מופיעה כאן למטה עם ההערה live test. את העסקה מבטלים אחר כך ב-Grow.
            </p>
            <LiveTestForm />
          </div>
          <div style={card}>
            <h2 style={h2}>כל הרכישות</h2>
            {rows.length === 0 && <p style={muted}>עוד אין רכישות.</p>}
            {rows.map((r) => (
              <div key={r.id} style={{ padding: '10px 0', borderBottom: '1px solid #F1EBF4', fontSize: 14, lineHeight: 1.6 }} data-testid="owner-book-row">
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <b style={{ overflowWrap: 'anywhere' }}>{r.full_name || '—'}</b>
                  <span style={{ color: '#5C4F63', whiteSpace: 'nowrap' }}>{fmt(r.created_at)}</span>
                </div>
                <div dir="ltr" style={{ textAlign: 'right', color: '#5C4F63', overflowWrap: 'anywhere' }}>{r.email}{r.phone ? ` · ${r.phone}` : ''}</div>
                <div>
                  {STATUS_HE[r.status] || r.status} · {r.source === 'manual' ? 'ידני' : `${Number(r.amount)} ₪ ב-Grow`}{r.asmachta ? ` · אסמכתא ${r.asmachta}` : ''}
                  {r.existing_user ? ' · חשבון Kalmea קיים' : ''}{r.converted_at ? ' · עברה לנסות את Kalmea' : ''}
                </div>
                <RowActions id={r.id} status={r.status} />
              </div>
            ))}
          </div>
        </>
      )}
    </OwnerShell>
  )
}
