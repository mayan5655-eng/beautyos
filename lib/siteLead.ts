// lib/siteLead.ts
//
// The pure half of app/api/site-lead (route files may export only HTTP handlers): the error words and the phone rule.

import { normalizeIsraeliMobile, toWhatsAppNumber } from './phone.ts'

export const SITE_LEAD_ERR = {
  he: { name: 'איך קוראים לך?', phone: 'צריך מספר נייד, למשל 050-1234567', generic: 'משהו נתקע אצלנו. נסי שוב בעוד רגע.' },
  ar: { name: 'شو اسمك؟', phone: 'لازم رقم موبايل، مثلاً 050-1234567', generic: 'في إشي علِق عنّا. جرّبي كمان شوي.' },
  en: { name: "What's your name?", phone: 'Please enter a mobile number, e.g. +972 50-123-4567', generic: 'Something got stuck on our side. Please try again in a moment.' },
} as const

/** 9725XXXXXXXX for an Israeli mobile; any other full international number (+44...) as digits; else null. */
export function sitePhone(raw: unknown): string | null {
  const s = typeof raw === 'string' ? raw.trim() : ''
  if (!s) return null
  const il = normalizeIsraeliMobile(s)
  if (il.ok) return toWhatsAppNumber(il.e164)
  if (!/^\s*(\+|00)/.test(s)) return null
  const n = toWhatsAppNumber(s)
  return n && /^[0-9]{8,15}$/.test(n) ? n : null
}

