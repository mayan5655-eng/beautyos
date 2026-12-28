// app/demo/page.tsx
// The public demo chooser: /demo. Picking a field redirects into
// app/demo/[field]/route.ts, which mints the real session.

import { LOGO_COMPACT } from '@/lib/brand';
import BrandImage from '@/app/BrandImage';
import { hebrewPageMeta } from '@/lib/pageMeta';

export const metadata = hebrewPageMeta('נסי את קלמיה · דמו', 'עסק אמיתי, נתונים לדוגמה. אפשר ללחוץ על הכל, ושום הודעה לא יוצאת באמת.');

// ?error=1: the session could not be minted (app/demo/[field]/route.ts); ?error=busy: too many demo openings from this address.
const ERROR_NOTE: Record<string, string> = {
  '1': 'משהו נתקע בפתיחת הדמו. אפשר לנסות שוב בעוד רגע.',
  busy: 'הדמו נפתח הרבה פעמים מהמכשיר הזה. אפשר לנסות שוב בעוד כמה דקות.',
  // ?error=signed_in: she is signed in to her own business; opening the demo would sign her out of it (map 2026-12-28 round 3).
  signed_in: 'את מחוברת עכשיו לעסק שלך, והדמו היה מוציא אותך ממנו. כדי לראות את הדמו אפשר לפתוח את הקישור בחלון גלישה פרטית.',
};

export default async function DemoChooserPage({ searchParams }: { searchParams: Promise<{ error?: string | string[] }> }) {
  const raw = (await searchParams)?.error;
  const note = ERROR_NOTE[String(Array.isArray(raw) ? raw[0] : raw ?? '')] || '';
  return (
    <div
      dir="rtl"
      style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        minHeight: '100dvh', padding: '0 24px', textAlign: 'center', gap: 18,
        fontFamily: "'Heebo','Assistant',sans-serif",
        background: 'var(--brand-cream, #FBF8F1)',
      }}
    >
      <BrandImage src={LOGO_COMPACT} alt="Kalmea" width={150} height={44} style={{ width: 150, height: 'auto' }} />
      <h1 style={{ fontSize: 30, fontWeight: 600, color: 'var(--ink, #1F3A30)', margin: 0 }}>
        רוצה לראות איך זה עובד?
      </h1>
      <p style={{ fontSize: 17, color: 'var(--brand-muted, #7D8D87)', lineHeight: 1.7, maxWidth: 420, margin: 0 }}>
        עסק אמיתי, נתונים לדוגמה. אפשר ללחוץ על הכל - שום הודעה לא יוצאת באמת.
      </p>
      {note && (
        <p role="status" style={{ fontSize: 'var(--t-md)', color: 'var(--ink, #1F3A30)', background: '#FBEDE9', borderRadius: 'var(--r-md)', padding: '10px 16px', maxWidth: 420, margin: 0 }}>
          {note}
          {String(Array.isArray(raw) ? raw[0] : raw ?? '') === 'signed_in' && (
            <>
              {' '}
              <a href="/dashboard" style={{ color: 'var(--ink, #1F3A30)', fontWeight: 700 }}>חזרה לעסק שלי</a>
            </>
          )}
        </p>
      )}
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', justifyContent: 'center', marginTop: 8 }}>
        <a
          href="/demo/cosmetics"
          style={{
            padding: '14px 28px', borderRadius: 999, background: '#8E5A7C', color: '#fff',
            textDecoration: 'none', fontWeight: 600, fontSize: 16,
          }}
        >
          קוסמטיקה
        </a>
        <a
          href="/demo/nails"
          style={{
            padding: '14px 28px', borderRadius: 999, background: '#C98BA6', color: '#fff',
            textDecoration: 'none', fontWeight: 600, fontSize: 16,
          }}
        >
          מניקור ופדיקור
        </a>
      </div>
      <a href="/signup" style={{ fontSize: 14, color: 'var(--ink-2, #6E6672)', marginTop: 20 }}>
        מוכנה להתחיל? הרשמה בחינם ←
      </a>
    </div>
  );
}
