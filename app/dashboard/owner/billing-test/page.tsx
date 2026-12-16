// app/dashboard/owner/billing-test/page.tsx
//
// The one live test of the Kalmea subscription for 1 ₪ (owner approval 2026-12-16). Platform admins only, like every owner screen.
// It runs on a dedicated test business, never on hers (app/api/billing/live-test).
import { requireOwner } from '../loader'
import { OwnerShell, card, muted, h2 } from '../OwnerShell'
import LiveBillingTest from './LiveBillingTest'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export default async function OwnerBillingTestPage() {
  await requireOwner()
  return (
    <OwnerShell title="בדיקת מנוי ב-1 ₪">
      <div style={card}>
        <h2 style={h2}>בדיקה אמיתית של המנוי</h2>
        <p style={{ ...muted, marginBottom: 12 }}>
          הבדיקה רצה על עסק בדיקה נפרד, לא על העסק שלך. בשלב 1 נפתח עמוד שמירת הכרטיס האמיתי של Grow, ואת מקלידה שם את פרטי הכרטיס.
          ברגע שהכרטיס נשמר, המערכת מחייבת 1 ₪ בדיוק כמו שהיא מחייבת מנויה אמיתית. אחר כך חוזרים לכאן, רואים את החיוב, ומסיימים את הבדיקה.
        </p>
        <LiveBillingTest />
      </div>
    </OwnerShell>
  )
}
