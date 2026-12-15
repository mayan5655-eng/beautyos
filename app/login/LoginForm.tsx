'use client'

import { safeNext } from '@/lib/safeNext'
import { useEffect, useState } from 'react'
import Spinner from "../Spinner";
import { useRouter } from 'next/navigation'
import Image from 'next/image'
// Loaded when she submits (or first touches a field), not with the page: the Supabase client is ~56KB gzipped and
// nothing on this screen needs it to paint.
const getSupabase = () => import('../supabase').then((m) => m.supabase)
import BrandBackdrop from '../BrandBackdrop'

// Pre-auth page: carries the KALMEA BRAND, never a tenant accent. There is no
// tenant until after login, so every value reads --brand-*, never --pc-*.
// The tokens, the wash and the logo all come from lib/brand.ts so this page and
// its siblings cannot drift apart.
// GRAD (the two-hue gradient) is no longer used on this screen's button -
// the ad's pill is a solid fill - but stays exported from lib/brand for
// whatever else still wants it.
import {
  ACCENT, CREAM, SURFACE, MUTED,
  ACCENT_LINE, ACCENT_LINE_2, ACCENT_RING,
  BANNER_HEADER, BANNER_HEADER_W, BANNER_HEADER_H, FLOWER_MARK,
} from '@/lib/brand'
import BrandImage from "@/app/BrandImage";
import { LOGO_FULL, LOGO_FULL_W, LOGO_FULL_H } from '@/lib/brand'
import { siteTrFor, sitePath } from '@/lib/i18n/siteTr'
import { LANGS, LANG_LABELS, dirOf, type Lang } from '@/lib/i18n/core'
import { useDocumentLang } from '@/lib/i18n/react'

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '13px 15px', marginBottom: 12,
  border: `1px solid ${ACCENT_LINE_2}`,
  borderRadius:"var(--r-md)", fontSize:"var(--t-lg)", boxSizing: 'border-box', background: CREAM,
  color: 'var(--brand-deep, #14261F)', outline: 'none', fontFamily: 'inherit',
  transition: 'border-color 0.15s, background 0.15s, box-shadow 0.15s',
}
const textLinkStyle: React.CSSProperties = {
  // Green, not pink: petal pink on paper is 1.9:1 and fails AA badly. Deep
  // green is 11.9:1. Same reasoning as before the rebrand, new numbers.
  background: 'none', border: 'none', color: ACCENT, fontSize:"var(--t-md)", cursor: 'pointer',
  textDecoration: 'underline', padding: 0, fontFamily: 'inherit', fontWeight: 600,
}
function noticeStyle(kind: 'error' | 'ok'): React.CSSProperties {
  return {
    color: kind === 'error' ? '#9D4A42' : '#2E7D50', // 5.33:1 on the pink wash (was #B25B52, 4.13:1)
    background: kind === 'error' ? '#F9EFEE' : '#EEF5F0',
    border: `1px solid ${kind === 'error' ? '#EBD5D2' : '#D4E7DB'}`,
    padding: 11, borderRadius:"var(--r-sm)", marginBottom: 16, fontSize:"var(--t-md)", textAlign: 'center',
  }
}
// Ad-aligned pass: the submit button is now .brand-pill-btn (solid green,
// cream text, gold hairline, chevron - see globals.css) - this just adds the
// full-width + letter-spacing this screen wants on top of that shared class.
function btnStyle(): React.CSSProperties {
  return {
    width: '100%', letterSpacing: '1px',
    boxShadow:"var(--shadow-accent)",
  }
}

// Log-in in Hebrew (/login), Arabic (/login/ar) and English (/login/en), owner 2026-12-15. Words through siteTr
// (lib/i18n/siteTr.ts, the Hebrew is the key). Once she is in, the app follows her business's saved language.
export default function LoginForm({ lang = 'he' }: { lang?: Lang }) {
  const tr = siteTrFor(lang)
  useDocumentLang(lang === 'he' ? null : lang)
  const fwd = lang === 'en' ? ' →' : ' ←'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [mode, setMode] = useState<'login' | 'forgot'>('login')
  const [resetNotice, setResetNotice] = useState('')
  const [needsConfirm, setNeedsConfirm] = useState(false)
  const [resendNote, setResendNote] = useState('')
  // The page is drawn on the server before its script runs. A tap on "כניסה" in that gap is a plain form submit: the page reloads,
  // the fields empty and nothing says why (a slow phone on mobile data, 2026-10-24 phone review). Disabled until the script is live.
  const [ready, setReady] = useState(false)
  useEffect(() => setReady(true), [])
  const router = useRouter()
  // /auth/confirm and /auth/callback send ?error=auth when an email link could not become a session: it expired or was already
  // used. If she already confirmed, signing in works.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    if (q.get('error') === 'auth') {
      setError(tr("הקישור פג תוקף או כבר נוצל. אם כבר אישרת את האימייל, אפשר להתחבר עם הסיסמה שבחרת."))
    }
    // "/login?forgot=1": the signup page's "this number already has an account" links straight to password recovery.
    if (q.get('forgot') === '1') setMode('forgot')
  }, [])

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')

    const { error } = await (await getSupabase()).auth.signInWithPassword({
      email,
      password,
    })

    if (error) {
      // Supabase says this only when the password was right, so it reveals nothing.
      setNeedsConfirm(/not confirmed/i.test(error.message))
      // Only a real "wrong credentials" answer blames the password (2026-10-21 audit: offline, rate limits and server errors also
      // said "wrong password", and a new user on weak mobile data went to reset a password that was right).
      const msg = String(error.message || '')
      const status = (error as { status?: number }).status
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false
      setError(/not confirmed/i.test(msg)
        ? tr("עוד לא אישרת את האימייל. שלחנו לך קישור בעת ההרשמה, כדאי לבדוק גם בספאם.")
        : /invalid login credentials|invalid credentials/i.test(msg) || status === 400
          ? tr("אימייל או סיסמה שגויים")
          : offline || /fetch|network|failed to fetch/i.test(msg)
            ? tr("אין חיבור לאינטרנט כרגע. כדאי לבדוק את החיבור ולנסות שוב.")
            : status === 429 || /rate|too many/i.test(msg)
              ? tr("היו יותר מדי ניסיונות. כדאי לחכות דקה ולנסות שוב.")
              : tr("משהו נתקע אצלנו בכניסה. אפשר לנסות שוב בעוד רגע."))
      setLoading(false)
    } else {
      // ?next= (lib/safeNext.ts, same-site paths only): e.g. the Facebook connect link sends her here when she was not
      // signed in, and continues to Facebook right after. A full navigation, since it may be a route that redirects.
      const next = safeNext(new URLSearchParams(window.location.search).get('next'), '')
      if (next) { window.location.assign(next); return }
      router.push('/dashboard')
      router.refresh()
    }
  }

  async function handleForgot(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    setResetNotice('')

    const { error } = await (await getSupabase()).auth.resetPasswordForEmail(email, {
      // The reset page opens in the language she asked in (app/reset-password reads ?lang=).
      redirectTo: `${window.location.origin}/reset-password${lang === 'he' ? '' : `?lang=${lang}`}`,
    })

    setLoading(false)
    if (error) {
      setError(tr("שליחת הקישור נכשלה. נסי שוב."))
    } else {
      // Neutral message either way, so we don't reveal whether the email exists.
      setResetNotice(tr("אם קיים חשבון עם כתובת זו, נשלח אליו קישור לאיפוס הסיסמה."))
    }
  }

  function showForgot() {
    setMode('forgot')
    setError('')
    setResetNotice('')
    setPassword('')
  }

  function showLogin() {
    setMode('login')
    setError('')
    setResetNotice('')
  }

  return (
    <div dir={dirOf(lang)} lang={lang} style={{
      position: 'relative', zIndex: 0, overflow: 'hidden', minHeight: '100dvh',
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px 20px 40px',
      // Cream page lifting to a soft lavender halo behind the card.
      fontFamily: 'var(--sans)',
    }}>
      {/* The shared brand backdrop: cream-to-lavender wash plus blush/lilac
          florals. Every branded screen renders this same component, so none of
          them can drift into a lighter or different version. */}
      <BrandBackdrop density="full" idPrefix="auth" />
      <style>{`
        @keyframes authIn { from { opacity: 0; transform: translateY(10px) } to { opacity: 1; transform: translateY(0) } }
        .auth-card { animation: authIn 0.4s ease-out; }
        .auth-input:focus { border-color: ${ACCENT} !important; background: #fff !important; box-shadow: 0 0 0 3px ${ACCENT_RING} !important; }
        .auth-link:hover { text-decoration: underline; }
      `}</style>

      <div style={{ position: 'relative', zIndex: 1, width: '100%', maxWidth: 400 }}>
        {/* Sits fully above the card, NOT overlapping it: the banner ends in
            the slogan/domain line, which a negative margin would crop.
            Ad-aligned pass: this used to be the bare wordmark; the banner
            carries the wordmark AND the slogan she asked to be the first
            thing a new cosmetician reads here, baked into one asset so
            there is no separate text layer to keep in sync with it. See
            BANNER_HEADER's comment in lib/brand.ts for why it's the cropped
            center, not the full banner. */}
        {/* The same screen in the other two languages, each named in its own script. */}
        <nav aria-label={tr("שפה")} data-testid="login-langs" style={{ display: 'flex', justifyContent: 'center', gap: 16, marginBottom: 8 }}>
          {LANGS.filter((l) => l !== lang).map((l) => (
            <a key={l} href={sitePath('/login', l)} hrefLang={l} lang={l} dir={dirOf(l)} className="auth-link"
              style={{ color: ACCENT, fontWeight: 600, fontSize: 'var(--t-sm)', textDecoration: 'underline', textUnderlineOffset: 3, padding: '10px 4px', minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>
              {LANG_LABELS[l]}
            </a>
          ))}
        </nav>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 22 }}>
          {/* The banner has the Hebrew slogan drawn into it: Arabic and English get the plain wordmark and the slogan as text. */}
          {lang === 'he' ? <Image
            src={BANNER_HEADER}
            alt="קלמיה, עסק שפורח. חיים עם יותר שקט."
            width={BANNER_HEADER_W}
            height={BANNER_HEADER_H}
            priority
            fetchPriority="high"
            sizes="(max-width: 420px) 96vw, 380px"
            style={{
              width: 'min(380px, 96%)', height: 'auto',
              filter: 'drop-shadow(0 10px 22px rgba(48,24,72,0.16))',
            }}
          /> : (
            <div style={{ textAlign: 'center' }}>
              <Image src={LOGO_FULL} alt="Kalmea" width={LOGO_FULL_W} height={LOGO_FULL_H} priority style={{ width: 'min(260px, 80%)', height: 'auto' }} />
              <p style={{ margin: '6px 0 0', color: 'var(--brand-deep, #14261F)', fontWeight: 600, fontSize: 'var(--t-md)' }}>{tr("עסק שפורח. חיים עם יותר שקט.")}</p>
            </div>
          )}
        </div>

        <div className="auth-card" style={{
          background: SURFACE, padding: '38px 40px 42px',
          borderRadius:"var(--r-xl)",
          boxShadow:"var(--shadow-accent)",
          border: `1px solid ${ACCENT_LINE}`,
        }}>
          <div style={{ textAlign: 'center', marginBottom: 24 }}>
            <h1 style={{ margin: 0, color: MUTED, fontSize:"var(--t-xs)", letterSpacing: '2.5px', fontWeight: 600 }}>
              {mode === 'login' ? tr("כניסה לחשבון") : tr("איפוס סיסמה")}
            </h1>
            {/* Hairline rule with the actual flower mark, echoing the logo's
                own flower now that there is one to echo. */}
            <div aria-hidden style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 14 }}>
              <span style={{ flex: 1, height: 1, background: `linear-gradient(90deg, transparent, ${ACCENT_LINE_2})` }} />
              <BrandImage src={FLOWER_MARK} alt="" width={14} height={14} style={{ display: 'block' }} />
              <span style={{ flex: 1, height: 1, background: `linear-gradient(90deg, ${ACCENT_LINE_2}, transparent)` }} />
            </div>
          </div>

          <form onSubmit={mode === 'login' ? handleLogin : handleForgot}>
            <input
              className="auth-input"
              type="email"
              autoComplete="email"
              placeholder={tr("אימייל")}
              aria-label={tr("אימייל")}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              style={{ ...inputStyle, direction: 'ltr', textAlign: lang === 'en' ? 'left' : 'right' }}
            />
            {mode === 'login' && (
              <input
                className="auth-input"
                type="password"
                autoComplete="current-password"
                placeholder={tr("סיסמה")}
                aria-label={tr("סיסמה")}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                style={{ ...inputStyle, marginBottom: 16 }}
              />
            )}

            {error && <div role="alert" style={noticeStyle('error')}>{error}</div>}
            {needsConfirm && email && (
              <div style={{ textAlign: 'center' }}>
                <button
                  type="button"
                  onClick={async () => {
                    setResendNote('')
                    const { error: rErr } = await (await getSupabase()).auth.resend({
                      type: 'signup',
                      email,
                      options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=/onboarding` },
                    })
                    setResendNote(rErr ? tr("לא הצלחנו לשלוח שוב כרגע. נסי עוד כמה דקות.") : tr("שלחנו שוב. כדאי לבדוק גם בספאם."))
                  }}
                  style={{ background: 'none', border: 'none', color: 'var(--brand-accent)', fontWeight: 700, textDecoration: 'underline', cursor: 'pointer', padding: '10px 6px', minHeight: 44 }}
                >
                  {tr("שלחי לי שוב את הקישור")}
                </button>
                {resendNote && <p role="status" style={{ marginTop: 4 }}>{resendNote}</p>}
              </div>
            )}
            {resetNotice && <div style={noticeStyle('ok')}>{resetNotice}</div>}

            <button type="submit" disabled={loading || !ready} className="brand-pill-btn" style={btnStyle()}>
              {mode === 'login'
                ? (loading ? <Spinner inline label={tr("מתחברת")} /> : <>{tr("כניסה")}<span className="chevron" aria-hidden>{fwd}</span></>)
                : (loading ? <Spinner inline label={tr("שולחת")} /> : <>{tr("שליחת קישור לאיפוס")}<span className="chevron" aria-hidden>{fwd}</span></>)}
            </button>
          </form>

          <div style={{ marginTop: 18, textAlign: 'center' }}>
            {mode === 'login' ? (
              <button type="button" onClick={showForgot} className="auth-link" style={textLinkStyle}>
                {tr("שכחת סיסמה?")}
              </button>
            ) : (
              <button type="button" onClick={showLogin} className="auth-link" style={textLinkStyle}>
                {tr("חזרה לכניסה")}
              </button>
            )}
          </div>

          {mode === 'login' && (
            <>
              <p style={{ marginTop: 16, textAlign: 'center', fontSize:"var(--t-md)", color: MUTED }}>
                {tr("אין לך חשבון?")}{' '}
                <a href={sitePath('/signup', lang)} className="auth-link" style={{ color: ACCENT, fontWeight: 700, textDecoration: 'none' }}>
                  {tr("הירשמי")}
                </a>
              </p>
              {/* The demo businesses are in Hebrew: offered on the Hebrew screen only. */}
              {lang === 'he' && <p style={{ marginTop: 8, textAlign: 'center', fontSize:"var(--t-sm)", color: MUTED }}>
                <a href="/demo" className="auth-link" style={{ color: MUTED, textDecoration: 'underline' }}>
                  רוצה לראות קודם? נסי דמו
                </a>
              </p>}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
