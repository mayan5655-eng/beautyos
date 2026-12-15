'use client';

// app/TrackingPixelsCard.jsx
//
// Settings > הדף שלי (page): her own ad pixels (Meta, TikTok, Google). They load only on HER public page and booking page (app/TenantPixels.tsx),
// never inside the dashboard. Saved with the rest of her settings; the server checks the same shapes (lib/pixels/ids.ts) and refuses anything else.

import { checkPixelId } from '@/lib/pixels/ids';
import { tr } from '@/lib/i18n/tr';

const FIELDS = [
  { k: 'meta_pixel_id', l: 'מזהה פיקסל של מטא (פייסבוק ואינסטגרם)', ph: '123456789012345' },
  { k: 'tiktok_pixel_id', l: 'מזהה פיקסל של טיקטוק', ph: 'C1ABCDEF2GHIJKL3MNOP' },
  { k: 'google_tag_id', l: 'מזהה תג של גוגל', ph: 'G-XXXXXXXXXX או AW-XXXXXXXXXX' },
];

export default function TrackingPixelsCard({ settings, onChange }) {
  return (
    <div data-testid="tracking-pixels" style={{ border: '1px solid var(--line-2)', borderRadius: 'var(--r-md)', padding: '14px', background: 'var(--surface-2)', display: 'flex', flexDirection: 'column', gap: 10 }}>
      <p style={{ fontSize: 'var(--t-md)', fontWeight: 700, color: 'var(--ink)', margin: 0 }}>{tr('פיקסלים ומעקב פרסום')}</p>
      <p style={{ fontSize: 'var(--t-sm)', color: 'var(--ink-3)', lineHeight: 1.6, margin: 0 }}>
        {tr('אם את מפרסמת, אפשר לחבר כאן את המזהים שלך כדי לראות כמה קביעות תור הגיעו מהמודעות. הם נטענים רק בעמוד העסק ובעמוד קביעת התור שלך, ורק אחרי שהלקוחה אישרה. השאירי ריק כדי לא לעקוב.')}{' '}
        <a href="https://business.facebook.com/events_manager2" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--ink-2)', textDecoration: 'underline' }}>{tr('את המזהה של מטא אפשר למצוא ב-Events Manager')}</a>
      </p>
      {FIELDS.map((f) => {
        const v = settings?.[f.k] || '';
        const bad = v.trim() !== '' && !!checkPixelId(f.k, v).error;
        return (
          <div key={f.k}>
            <p style={{ fontSize: 'var(--t-sm)', color: 'var(--ink-2)', marginBottom: 3 }}>{tr(f.l)}</p>
            <input
              value={v}
              onChange={(e) => onChange(f.k, e.target.value.trim())}
              placeholder={tr(f.ph)}
              aria-invalid={bad}
              style={{ width: '100%', border: `1px solid ${bad ? 'var(--danger, #C0392B)' : 'var(--line)'}`, borderRadius: 'var(--r-sm)', padding: '9px 12px', fontSize: 'var(--t-sm)', fontFamily: 'inherit', outline: 'none', direction: 'ltr', textAlign: 'left', background: 'var(--surface)' }}
            />
            {bad && <p style={{ fontSize: 'var(--t-sm)', color: 'var(--danger, #C0392B)', margin: '4px 0 0' }}>{tr(checkPixelId(f.k, v).error)}</p>}
          </div>
        );
      })}
    </div>
  );
}
