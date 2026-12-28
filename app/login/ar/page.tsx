// app/login/ar/page.tsx
//
// Log-in in Arabic (owner, 2026-12-15): the same screen as /login (app/login/LoginForm.tsx).
import type { Metadata } from 'next'
import LoginForm from '../LoginForm'
import { siteAlternates } from '@/lib/i18n/siteTr'

export const metadata: Metadata = {
  title: 'تسجيل الدخول · Kalmea',
  description: 'الدخول لحسابك في Kalmea.',
  alternates: siteAlternates('/login', 'ar'),
}

export default function LoginPageAr() {
  return <LoginForm lang="ar" />
}
