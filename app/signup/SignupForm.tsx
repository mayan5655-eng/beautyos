'use client'

import { useEffect, useState } from 'react'
import Spinner from "../Spinner";
import { useRouter } from 'next/navigation'
import Image from 'next/image'
// Loaded when she submits (or first touches a field), not with the page: the Supabase client is ~56KB gzipped and
// nothing on this screen needs it to paint.
const getSupabase = () => import('../supabase').then((m) => m.supabase)
import BrandBackdrop from '../BrandBackdrop'
import PublicFooterLinks from '../PublicFooterLinks'
import MetaPixel from '../MetaPixel'
import { trackCompleteRegistration } from '@/lib/metaPixel'
import { trackFunnel } from '@/lib/funnel'
import WaLeadForm from '../landing/WaLeadForm'

// Pre-auth page: carries the KALMEA BRAND, never a tenant accent. There is no
// tenant until after signup, so every value reads --brand-*, never --pc-*.
// Shared with /login and /reset-password via lib/brand.ts.
import {
  ACCENT, CREAM, SURFACE, MUTED, DEEP,
  ACCENT_LINE, ACCENT_LINE_2, ACCENT_RING, DEEP_SHADOW,
  BANNER_HEADER, BANNER_HEADER_W, BANNER_HEADER_H, FLOWER_MARK,
} from '@/lib/brand'
import BrandImage from "@/app/BrandImage";
import PhoneVerifyForm, { type PhoneVerified } from '../PhoneVerifyForm'
import { referralsEnabled, normalizeReferralCode } from '@/lib/referral'
import { LOGO_FULL, LOGO_FULL_W, LOGO_FULL_H } from '@/lib/brand'
import { siteTrFor, sitePath } from '@/lib/i18n/siteTr'
import { LANGS, LANG_LABELS, dirOf, type Lang } from '@/lib/i18n/core'
import { useDocumentLang } from '@/lib/i18n/react'
import { useWelcomeOptInLive } from './WelcomeOptIn'
import { PLAN_PRICES, priceHe } from '@/lib/pricing'

// The sign-up screen in Hebrew (/signup), Arabic (/signup/ar) and English (/signup/en), owner 2026-12-15. The words go
// through siteTr (lib/i18n/siteTr.ts, the Hebrew is the key). The language she signs up in is kept in her account
// (kl_lang), and onboarding opens her business in it (settings.branding.language).
const getsStyle: React.CSSProperties = { listStyle: 'none', margin: '14px auto 0', padding: 0, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 10px', textAlign: 'start', maxWidth: 360, fontSize: 'var(--t-sm)', lineHeight: 1.4, color: 'var(--ink-2)' }
const chipStyle: React.CSSProperties = { display: 'flex', gap: 6, alignItems: 'flex-start' }

export default function SignupForm({ lang = 'he' }: { lang?: Lang }) {
  const tr = siteTrFor(lang)
  useDocumentLang(lang === 'he' ? null : lang)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  // Set once Supabase accepted the sign-up but is waiting for her to confirm her email (no session yet).
  const [sentTo, setSentTo] = useState('')
  const [resendNote, setResendNote] = useState('')
  // One account per mobile (lib/phoneVerify): when the switch is on, she proves her mobile by SMS BEFORE choosing an
  // email and password. Asked of the server, not built in: off (or unreadable) means the two-field form, as before.
  const [phoneRequired, setPhoneRequired] = useState(false)
  const [phoneOk, setPhoneOk] = useState<PhoneVerified | null>(null)
  // Her explicit yes to Kalmea's own WhatsApp (the welcome with the tutorial videos, lib/ownerWelcome.ts). Unticked by default:
  // a marketing message needs a real opt-in (Meta's policy and the Israeli spam law), and without it nothing is sent.
  const [waOptIn, setWaOptIn] = useState(false)
  // Shown (and saved) only while the welcome WhatsApp is live (app/signup/WelcomeOptIn.tsx; the layout covers /signup/ar and /signup/en too).
  const welcomeLive = useWelcomeOptInLive()
  // The page is drawn on the server before its script runs; a tap on "הרשמה" in that gap is a plain form submit that reloads the page
  // and empties the fields without a word (slow phone on mobile data, 2026-10-24 phone review). Disabled until the script is live.
  const [ready, setReady] = useState(false)
  useEffect(() => setReady(true), [])
  // Where visitors stop between the ad and a signup (owner, 2026-12-23; lib/funnel.ts).
  useEffect(() => { trackFunnel('signup_view', { lang }) }, [lang])
  const router = useRouter()
  // "חברה מביאה חברה" (lib/referral.ts, NEXT_PUBLIC_REFERRALS): a /signup?ref=CODE link from another business. The code travels in
  // her signup metadata (kl_ref); the DATABASE attributes her when her business is created (the tenants_attribute_referral trigger),
  // so nothing the browser does later can add or change a referral. Shown only when the server says the code is real; the answer
  // never names the business that invited her.
  const [refCode, setRefCode] = useState<string | null>(null)
  useEffect(() => {
    if (!referralsEnabled()) return
    let code: string | null = null
    try { code = normalizeReferralCode(new URLSearchParams(window.location.search).get('ref')) } catch { /* no code */ }
    if (!code) return
    fetch(`/api/referrals/lookup?code=${encodeURIComponent(code)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.valid === true) setRefCode(code) })
      .catch(() => { /* signs up without it */ })
  }, [])

  useEffect(() => {
    fetch('/api/phone/config', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.phoneRequired === true) setPhoneRequired(true) })
      .catch(() => { /* the old form is the fallback */ })
  }, [])

  async function handleSignup(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    trackFunnel('signup_submit', { lang })

    if (password.length < 8) {
      trackFunnel('signup_error', { lang, detail: 'short_password' })
      setError(tr('הסיסמה חייבת להיות לפחות 8 תווים'))
      return
    }

    setLoading(true)

    // Which ad brought her: the first-party cookie the landing left (app/AttributionCapture.jsx), kept in her account too, so it survives
    // confirming her email in another browser. Bounded (it is re-parsed and reduced to a label by /api/attribution); never blocks sign-up.
    let attr = ''
    try { attr = (document.cookie.split('; ').find((c) => c.startsWith('kl_attr='))?.slice('kl_attr='.length) || '').slice(0, 600) } catch { /* nicety */ }

    const { data, error } = await (await getSupabase()).auth.signUp({
      email,
      password,
      options: {
        // The confirmation link lands on /auth/callback, which trades the code for a session and continues to onboarding.
        // This URL must be in Supabase > Authentication > URL Configuration > Redirect URLs.
        emailRedirectTo: `${window.location.origin}/auth/callback?next=/onboarding`,
        // Two fields only (email, password): the business name and everything else is asked in onboarding, where she is already
        // inside and has a reason to answer.
        data: {
          ...(attr ? { kl_attr: attr } : {}),
          ...(refCode ? { kl_ref: refCode } : {}),
          // The verified mobile and the server's signed proof of it. Claimed for her on her first signed-in request
          // (app/api/phone/status); the database refuses it if another account already holds the number.
          ...(phoneOk?.ticket ? { phone_e164: phoneOk.phone, phone_ticket: phoneOk.ticket } : {}),
          ...(waOptIn && welcomeLive ? { wa_welcome_optin: true, wa_welcome_optin_at: new Date().toISOString() } : {}),
          // The language she signed up in: onboarding opens her business in it (app/onboarding/page.tsx).
          kl_lang: lang,
        },
      },
    })

    if (error) {
      trackFunnel('signup_error', { lang, detail: error.message.includes('already registered') ? 'already_registered' : /rate limit/i.test(error.message) ? 'rate_limit' : /email/i.test(error.message) ? 'bad_email' : /password/i.test(error.message) ? 'bad_password' : 'server' })
      if (error.message.includes('already registered')) {
        setError(tr('האימייל הזה כבר רשום. אפשר להתחבר, או לאפס סיסמה בעמוד הכניסה.'))
      } else {
        // The raw message is English and technical: log it, and say in Hebrew what happened.
        console.error('[signup] failed:', error.message)
        setError(
          /rate limit/i.test(error.message) ? tr('ניסינו לשלוח יותר מדי מיילים. נסי שוב בעוד כמה דקות.')
          : /invalid.*email|unable to validate email/i.test(error.message) ? tr('כתובת האימייל לא נראית תקינה. כדאי לבדוק אותה שוב.')
          : /password/i.test(error.message) ? tr('הסיסמה לא התקבלה. כדאי לבחור סיסמה של 8 תווים לפחות.')
          : tr('משהו נתקע אצלנו, לא אצלך. נסי שוב בעוד רגע.')
        )
      }
      setLoading(false)
      return
    }

    // With email confirmation ON, Supabase answers an already-registered address with a fake user (no error, no identities)
    // so that nobody can probe which emails exist. Treat it as what it is.
    if (data.user && data.user.identities && data.user.identities.length === 0) {
      trackFunnel('signup_error', { lang, detail: 'already_registered' })
      setError(tr('האימייל הזה כבר רשום. אפשר להתחבר, או לאפס סיסמה בעמוד הכניסה.'))
      setLoading(false)
      return
    }

    // The server accepted a NEW account (an error and an already-registered address returned above): Kalmea's own ad
    // measurement, once, with no parameters and nothing about her (lib/metaPixel.ts). A no-op while the pixel id is empty.
    if (data.user) trackCompleteRegistration()
    if (data.user) trackFunnel('signup_ok', { lang })

    if (data.session) {
      // Confirmation is off (or already done): straight in, as before.
      router.push('/onboarding')
      router.refresh()
      return
    }

    if (data.user) {
      setSentTo(email)
      setLoading(false)
    }
  }

  async function handleResend() {
    setResendNote('')
    const { error } = await (await getSupabase()).auth.resend({
      type: 'signup',
      email: sentTo,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=/onboarding` },
    })
    setResendNote(error ? tr('לא הצלחנו לשלוח שוב כרגע. נסי עוד כמה דקות.') : tr('שלחנו שוב. כדאי לבדוק גם בספאם.'))
  }

  return (
    <div dir={dirOf(lang)} lang={lang} style={pageStyle}>
      <BrandBackdrop density="full" idPrefix="signup" />
      <MetaPixel lang={lang} />

      <style>{`
        @keyframes signupIn { from { opacity: 0; transform: translateY(10px) } to { opacity: 1; transform: translateY(0) } }
        .signup-card { animation: signupIn 0.4s ease-out; }
        .signup-input:focus {
          border-color: ${ACCENT} !important;
          background: #fff !important;
          box-shadow: 0 0 0 3px ${ACCENT_RING} !important;
        }
        .signup-btn:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 18px 36px -14px ${DEEP_SHADOW}; }
        .signup-link:hover { text-decoration: underline; }
      `}</style>

      <div className="signup-card" style={cardStyle}>
        {/* Brand — the banner already carries the wordmark and slogan, same
            asset as /login (BANNER_HEADER, see its comment in lib/brand.ts). */}
        {/* The same screen in the other two languages, each named in its own script. The query (?ref=, ?utm_...) goes along. */}
        <nav aria-label={tr('שפה')} data-testid="signup-langs" style={langRowStyle}>
          {LANGS.filter((l) => l !== lang).map((l) => (
            <a key={l} href={sitePath('/signup', l)} hrefLang={l} lang={l} dir={dirOf(l)} className="signup-link" style={langLinkStyle}
              onClick={(e) => { e.preventDefault(); window.location.assign(sitePath('/signup', l) + window.location.search) }}>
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
            style={logoStyle}
          /> : (
            <div style={{ textAlign: 'center' }}>
              <Image src={LOGO_FULL} alt="Kalmea" width={LOGO_FULL_W} height={LOGO_FULL_H} priority style={{ width: 'min(260px, 80%)', height: 'auto' }} />
              <p style={{ ...welcomeSubtitleStyle, color: DEEP, fontWeight: 600, marginTop: 6 }}>{tr('עסק שפורח. חיים עם יותר שקט.')}</p>
            </div>
          )}
        </div>

        {!sentTo && (<>
        {/* Welcome */}
        <div style={{ textAlign: 'center', marginBottom: 26 }}>
          {/* 2026-12-22, owner: ads brought ~600 visits and no sign-ups. The page now says who it is for, what she gets, and (under
              the button) what happens after the free month. Every line is one the homepage already makes (app/LandingPage.jsx). */}
          <h1 style={welcomeTitleStyle}>{tr("מתחילות חודש חינם")}</h1>
          <p style={welcomeSubtitleStyle}>
            {tr("יומן, קופה ושיווק במערכת אחת. הלקוחות קובעות ומזיזות תור לבד.")} {tr("בלי כרטיס אשראי")}.
          </p>
          {/* Owner 2026-12-22: "אני עושה הרבה יותר מזה". The homepage's own tiles (app/LandingPage.jsx TILES, every business has
              them today), plus the calendar, reminders and checkout. Deposits and Morning receipts stay off: they follow a switch. */}
          <ul data-testid="signup-gets" style={getsStyle}>
            {[tr('יומן שקובעים בו לבד'), tr('תזכורות בוואטסאפ'), tr('קופה ואישורי תשלום'), tr('פוסטים ורילס בצבעים שלך'), tr('הודעה ללקוחה שלא חזרה'), tr('הצעה לתור שהתפנה'), tr('הצהרת בריאות דיגיטלית'), tr('שוברי מתנה'), tr('סריקת עור (קוסמטיקה)'), tr('יועצת עסקית')].map((x) => (
              <li key={x} style={chipStyle}><span aria-hidden style={{ color: DEEP, fontWeight: 800 }}>✓</span><span>{x}</span></li>
            ))}
          </ul>
          {/* Hairline with the actual flower mark, echoing the logo's own
              flower. Matches the same divider on /login. */}
          {refCode && (
            <p data-testid="signup-referral" role="status" style={{ ...welcomeSubtitleStyle, margin: '12px 0 0', padding: '10px 12px', borderRadius: 'var(--r-md)', background: 'var(--k-petal)', color: DEEP, fontWeight: 600 }}>
              {tr("הגעת בהזמנה של עסק חבר 🌸 אחרי התשלום הראשון שלך תקבלי חודש מנוי במתנה, וגם היא.")}
            </p>
          )}
          <div aria-hidden style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 16 }}>
            <span style={{ flex: 1, height: 1, background: `linear-gradient(90deg, transparent, ${ACCENT_LINE_2})` }} />
            <BrandImage src={FLOWER_MARK} alt="" width={14} height={14} style={{ display: 'block' }} />
            <span style={{ flex: 1, height: 1, background: `linear-gradient(90deg, ${ACCENT_LINE_2}, transparent)` }} />
          </div>
        </div>
        </>)}

        {!sentTo && phoneRequired && !phoneOk ? (
          <>
            <p style={{ ...welcomeSubtitleStyle, textAlign: 'center', margin: '0 0 16px' }}>
              {tr("מתחילות במספר הנייד שלך. נשלח אלייך קוד בהודעת SMS, ולכל מספר יש חשבון אחד.")}
            </p>
            <PhoneVerifyForm purpose="signup" onVerified={setPhoneOk} />
            <p style={footerStyle}>
              {tr("כבר יש לך חשבון?")}{' '}
              <a href={sitePath('/login', lang)} className="signup-link" style={linkStyle}>{tr("התחברי")}</a>
            </p>
          </>
        ) : sentTo ? (
          <div role="status" style={{ textAlign: 'center' }}>
            <h1 style={{ ...welcomeTitleStyle, marginTop: 0 }}>{tr("בדקי את המייל")}</h1>
            <p style={welcomeSubtitleStyle}>{tr("שלחנו קישור אישור אל")}</p>
            <p dir="ltr" style={{ ...welcomeSubtitleStyle, color: DEEP, fontWeight: 700, margin: '4px 0 14px' }}>{sentTo}</p>
            <p style={welcomeSubtitleStyle}>
              {tr("לחצי עליו וניכנס יחד להקמת העסק. אם הוא לא הגיע תוך דקה, כדאי להסתכל בספאם.")}
            </p>
            <button type="button" onClick={handleResend} className="signup-btn" style={{ ...buttonStyle(false), marginTop: 18 }}>
              {tr("שלחי לי שוב")}
            </button>
            {resendNote && <p style={footerStyle}>{resendNote}</p>}
            <p style={footerStyle}>
              {tr("טעות באימייל?")}{' '}
              <button type="button" onClick={() => { setSentTo(''); setResendNote('') }} className="signup-link" style={{ ...linkStyle, background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: 'inherit', fontSize: 'inherit' }}>
                {tr("חזרה להרשמה")}
              </button>
            </p>
          </div>
        ) : (
        <form onSubmit={handleSignup}>
          {phoneOk && (
            <p role="status" style={{ ...welcomeSubtitleStyle, textAlign: 'center', margin: '0 0 14px', color: DEEP }}>
              {tr("הנייד")} <span dir="ltr" style={{ fontWeight: 700 }}>{phoneOk.phone.replace(/^972/, '0')}</span> {tr("אומת ✓ עכשיו אימייל וסיסמה.")}
            </p>
          )}
          <Field label={tr("אימייל")} htmlFor="signup-email">
            <input
              className="signup-input"
              id="signup-email"
              autoComplete="email"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              style={{ ...inputStyle, direction: 'ltr', textAlign: lang === 'en' ? 'left' : 'right' }}
            />
          </Field>

          <Field label={tr("סיסמה")} hint={tr("לפחות 8 תווים")} htmlFor="signup-password">
            <input
              className="signup-input"
              id="signup-password"
              autoComplete="new-password"
              type={showPassword ? 'text' : 'password'}
              placeholder={tr("בחרי סיסמה")}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              style={inputStyle}
            />
            {/* One field instead of password + confirm: she can see what she typed. */}
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-pressed={showPassword}
              className="signup-link"
              style={{ ...linkStyle, background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 'var(--t-sm)', padding: '10px 4px', minHeight: 44 }}
            >
              {showPassword ? tr('הסתרת הסיסמה') : tr('הצגת הסיסמה')}
            </button>
          </Field>

          {welcomeLive && <label htmlFor="signup-wa-optin" style={optInStyle}>
            <input
              id="signup-wa-optin"
              type="checkbox"
              checked={waOptIn}
              onChange={(e) => setWaOptIn(e.target.checked)}
              style={{ width: 20, height: 20, margin: '2px 0 0', accentColor: DEEP, flexShrink: 0 }}
            />
            <span>{tr("אשמח לקבל מקלמיה בוואטסאפ הודעת ברוכה הבאה, סרטוני הדרכה ועדכונים. אפשר להפסיק בכל רגע.")}</span>
          </label>}

          {error && <div role="alert" style={errorStyle}>{error}</div>}

          <button type="submit" disabled={loading || !ready} className="signup-btn" style={buttonStyle(loading)}>
            {loading ? <Spinner inline label={tr("יוצרת חשבון")} /> : tr('הרשמה')}
          </button>

          <p data-testid="signup-after" style={{ ...footerStyle, marginTop: 12, color: DEEP }}>
            {tr("אחרי החודש: {0} לחודש, מחיר סופי, בלי אחוזים מהמכירות. לא ממשיכות? המערכת נסגרת, ושום דבר לא נמחק.", [priceHe(PLAN_PRICES.launch)])}
          </p>

          {/* The two pages exist and say that using the service is agreeing to them, but nothing on sign-up pointed to either (found
              2026-10-07, the legal review). A pointer, not a consent mechanism: whether a ticked box with a stored version is needed is
              a question for her lawyer (marketing/out/OVERNIGHT-REPORT.md, item 9). */}
          <p style={{ ...footerStyle, marginTop: 14 }}>
            {tr("בהרשמה את מאשרת את")}{' '}
            <a href={sitePath("/terms", lang)} target="_blank" rel="noreferrer" className="signup-link" style={linkStyle}>{tr("תנאי השימוש")}</a>
            {' '}{tr("ואת")}{' '}
            <a href={sitePath("/privacy", lang)} target="_blank" rel="noreferrer" className="signup-link" style={linkStyle}>{tr("מדיניות הפרטיות")}</a>.
          </p>

          <p style={footerStyle}>
            {tr("כבר יש לך חשבון?")}{' '}
            <a href={sitePath('/login', lang)} className="signup-link" style={linkStyle}>
              {tr("התחברי")}
            </a>
          </p>
        </form>
        )}
        {/* Owner, 2026-12-23: a smaller step than email + password, for whoever stops at this form. */}
        {!sentTo && <WaLeadForm lang={lang} where="signup" tone="dark" />}
        <PublicFooterLinks style={{ padding: "14px 0 0" }} lang={lang} />
      </div>
    </div>
  )
}

// === Sub-component ===
function Field({
  label,
  hint,
  htmlFor,
  children,
}: {
  label: string
  hint?: string
  htmlFor: string
  children: React.ReactNode
}) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 6 }}>
        <label htmlFor={htmlFor} style={labelStyle}>{label}</label>
        {hint && <span style={hintStyle}>{hint}</span>}
      </div>
      {children}
    </div>
  )
}

// === Styles (premium Kalmea aesthetic — matches /book + /skin-scan) ===
const pageStyle: React.CSSProperties = {
  position: 'relative',
  zIndex: 0,
  overflow: 'hidden',
  minHeight: '100dvh',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  // Wash comes from BrandBackdrop, so it is identical on every branded screen.
  fontFamily: 'var(--sans)',
  padding: 20,
}

const cardStyle: React.CSSProperties = {
  position: 'relative',
  zIndex: 1,
  background: SURFACE,
  padding: '38px 40px 42px',
  borderRadius:"var(--r-xl)",
  boxShadow:"var(--shadow-accent)",
  border: `1px solid ${ACCENT_LINE}`,
  width: '100%',
  maxWidth: 430,
}

const logoStyle: React.CSSProperties = {
  width: 'min(380px, 96%)',
  height: 'auto',
  filter: 'drop-shadow(0 10px 22px rgba(48,24,72,0.16))',
}

const welcomeTitleStyle: React.CSSProperties = {
  margin: '0 0 6px 0',
  color: DEEP,
  fontSize:"var(--t-2xl)",
  fontWeight: 600,
  letterSpacing: '0.3px',
  fontFamily: "'Frank Ruhl Libre', Georgia, serif",
}

const welcomeSubtitleStyle: React.CSSProperties = {
  margin: 0,
  color: MUTED,
  fontSize:"var(--t-md)",
  lineHeight: 1.7,
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '13px 15px',
  border: `1px solid ${ACCENT_LINE_2}`,
  borderRadius:"var(--r-sm)",
  fontSize:"var(--t-lg)",
  boxSizing: 'border-box',
  background: CREAM,
  color: DEEP,
  outline: 'none',
  fontFamily: 'inherit',
  transition: 'border-color 0.15s, background 0.15s, box-shadow 0.15s',
}

const labelStyle: React.CSSProperties = {
  fontSize:"var(--t-sm)",
  color: DEEP,
  fontWeight: 600,
  letterSpacing: '0.3px',
}

const hintStyle: React.CSSProperties = {
  fontSize:"var(--t-xs)",
  color: MUTED,
}

const errorStyle: React.CSSProperties = {
  color: '#B25B52',
  background: '#F7ECEA',
  border: '1px solid #EAD3CF',
  padding: 11,
  borderRadius:"var(--r-sm)",
  marginBottom: 16,
  fontSize:"var(--t-md)",
  textAlign: 'center',
}

const buttonStyle = (loading: boolean): React.CSSProperties => ({
  width: '100%',
  padding: 15,
  marginTop: 6,
  // Solid deep green, not the green-to-pink gradient: white text on the pale end of that gradient was under 4.5:1 (WCAG AA).
  background: loading ? '#5B6B63' : DEEP,
  color: '#fff',
  border: 'none',
  borderRadius:"var(--r-sm)",
  fontSize:"var(--t-lg)",
  fontWeight: 600,
  letterSpacing: '1px',
  cursor: loading ? 'not-allowed' : 'pointer',
  opacity: loading ? 0.8 : 1,
  fontFamily: 'inherit',
  boxShadow:"var(--shadow-accent)",
  transition: 'transform 0.15s, box-shadow 0.15s',
})

const footerStyle: React.CSSProperties = {
  textAlign: 'center',
  fontSize:"var(--t-md)",
  color: MUTED,
  margin: '20px 0 0 0',
}

const linkStyle: React.CSSProperties = {
  // Green, not pink: petal pink on paper is 1.9:1 and fails AA badly. Deep
  // green is 11.9:1. Same reasoning as before the rebrand, new numbers.
  color: ACCENT,
  fontWeight: 700,
  textDecoration: 'none',
}

const langRowStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'center',
  gap: 16,
  margin: '-14px 0 14px',
}

const langLinkStyle: React.CSSProperties = {
  color: ACCENT,
  fontWeight: 600,
  fontSize: 'var(--t-sm)',
  textDecoration: 'underline',
  textUnderlineOffset: 3,
  padding: '10px 4px',
  minHeight: 44,
  display: 'inline-flex',
  alignItems: 'center',
}

const optInStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'flex-start',
  gap: 10,
  margin: '4px 0 16px',
  minHeight: 44,
  fontSize: "var(--t-sm)",
  lineHeight: 1.5,
  color: DEEP,
  cursor: 'pointer',
}
