// app/signup/ar/page.tsx
//
// Sign-up in Arabic, right to left (owner, 2026-12-15): the same screen as /signup (app/signup/SignupForm.tsx). The business she opens
// starts in this language.
import type { Metadata } from 'next'
import SignupForm from '../SignupForm'
import { siteAlternates } from '@/lib/i18n/siteTr'

export const metadata: Metadata = {
  title: 'التسجيل · Kalmea',
  description: 'أول شهر مجاني، بدون بطاقة ائتمان.',
  alternates: siteAlternates('/signup', 'ar'),
  openGraph: { title: 'التسجيل · Kalmea', description: 'أول شهر مجاني، بدون بطاقة ائتمان.', locale: 'ar_IL', images: [{ url: '/og-1200x630.jpg', width: 1200, height: 630, alt: 'Kalmea' }] },
}

export default function SignupPageAr() {
  return <SignupForm lang="ar" />
}
