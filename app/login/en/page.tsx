// app/login/en/page.tsx
//
// Log-in in English (owner, 2026-12-15): the same screen as /login (app/login/LoginForm.tsx).
import type { Metadata } from 'next'
import LoginForm from '../LoginForm'
import { siteAlternates } from '@/lib/i18n/siteTr'

export const metadata: Metadata = {
  title: 'Log in · Kalmea',
  description: 'Log in to your Kalmea account.',
  alternates: siteAlternates('/login', 'en'),
}

export default function LoginPageEn() {
  return <LoginForm lang="en" />
}
