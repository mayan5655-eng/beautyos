import { hebrewPageMeta } from '@/lib/pageMeta'
import PublicAnalytics from '../PublicAnalytics'
import { welcomeMode } from '@/lib/ownerWelcome'
import { WelcomeOptInProvider } from './WelcomeOptIn'

export const metadata = hebrewPageMeta('הרשמה · קלמיה', 'החודש הראשון חינם, בלי כרטיס אשראי.')

export default function SignupLayout({ children }: { children: React.ReactNode }) {
  // The WhatsApp welcome opt-in is offered only when the welcome is actually sent (OWNER_WELCOME_WA=live).
  return <><WelcomeOptInProvider live={welcomeMode() === 'live'}>{children}</WelcomeOptInProvider><PublicAnalytics /></>
}
