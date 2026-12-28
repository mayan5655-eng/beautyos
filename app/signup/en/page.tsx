// app/signup/en/page.tsx
//
// Sign-up in English, left to right (owner, 2026-12-15): the same screen as /signup (app/signup/SignupForm.tsx). The business she opens
// starts in this language.
import type { Metadata } from 'next'
import SignupForm from '../SignupForm'
import { siteAlternates } from '@/lib/i18n/siteTr'

export const metadata: Metadata = {
  title: 'Sign up · Kalmea',
  description: 'First month free, no credit card.',
  alternates: siteAlternates('/signup', 'en'),
  openGraph: { title: 'Sign up · Kalmea', description: 'First month free, no credit card.', locale: 'en_IL', images: [{ url: '/og-1200x630.jpg', width: 1200, height: 630, alt: 'Kalmea' }] },
}

export default function SignupPageEn() {
  return <SignupForm lang="en" />
}
