// lib/accessibilityContact.ts
//
// The accessibility coordinator shown on the public page /accessibility (app/accessibility/page.tsx).
// Israeli accessibility regulations require a named coordinator ("נציג/ת נגישות") and a way to reach them. Kalmea's line is WhatsApp-only (lib/support.ts),
// so the page shows that instead of `phone`, which is kept only as the local form of the same number.
export const ACCESSIBILITY_COORDINATOR = {
  name: 'מעיין בבאי',
  nameLatin: 'Maayan Babai', // on /accessibility/ar and /accessibility/en
  phone: '050-7321978',
  email: 'kalmea.app@gmail.com',
} as const;

/** When the statement was last reviewed. Update it whenever the page, or the site's accessibility, changes. */
export const ACCESSIBILITY_UPDATED = '9 באוקטובר 2026';
/** The same date for /accessibility/ar and /accessibility/en: change it together with the line above. */
export const ACCESSIBILITY_UPDATED_BY_LANG = { ar: '9 أكتوبر 2026', en: '9 October 2026' } as const;

export const isPlaceholder = (v: string) => /^\[.*\]$/.test(v);
