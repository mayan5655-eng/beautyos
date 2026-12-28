// app/landing/LandingV2.jsx
//
// Kalmea's homepage since 2026-12-26 (owner): as few words as possible. The page names her pains, says the solution is at
// Kalmea, and asks her to start. It does NOT explain how each pain is solved (her words: "not the solution yet, the message is
// that if she joins, the solution is with me"). One picture carries the rest: a full, living booking page on a phone in 3D.
// The previous page (app/LandingPage.jsx) is kept, hidden behind lib/landingVersion.ts, never deleted.
//
// Rules that still hold: no invented numbers, ratings or testimonials; no AI faces; nothing shown that is not live; the launch
// price only, "final"; Kalmea takes no cut. Words go through siteTr (Hebrew is the key; site.{ar,en}.json).

import Image from "next/image";
import Link from "next/link";
import BookingPhone from "./BookingPhone";
import DocLang from "./DocLang";
import DemoVideo from "./DemoVideo";
import AvatarPop from "./AvatarPop";
import { AVATAR_POP } from "@/lib/landingVersion";
import CostTable from "./CostTable";

// What running the business costs without Kalmea (owner, 2026-12-27: bring the table back, with lower ranges so it reads as
// real). Booking and invoicing are the published plan prices; design, social and an advisor are modest freelance rates.
// The previous page keeps its own rows (app/LandingPage.jsx COST_ROWS) untouched.
const COST_ROWS_V2 = [
  { label: "מערכת לניהול תורים", low: 99, high: 170 },
  { label: "הנהלת חשבונות / חשבוניות", low: 32, high: 69 },
  { label: "עיצוב גרפי", low: 150, high: 400 },
  { label: "ניהול רשתות חברתיות", low: 700, high: 1500 },
  { label: "יועצת עסקית", low: 250, high: 600 },
];
const COST_LOW_V2 = COST_ROWS_V2.reduce((t, r) => t + r.low, 0);
const COST_HIGH_V2 = COST_ROWS_V2.reduce((t, r) => t + r.high, 0);

// The same article the previous page links (app/LandingPage.jsx ARTICLE_URL).
const ARTICLE_URL = "https://40under40globe.com/kalmea";
import FunnelTracker from "./FunnelTracker";
import WaLeadForm from "./WaLeadForm";
import Testimonials from "./Testimonials";
import Icon from "../Icon";
import PublicFooterLinks from "../PublicFooterLinks";
import KalmeaLegalFooter from "../KalmeaLegalFooter";
import PublicAnalytics from "../PublicAnalytics";
import MetaPixel from "../MetaPixel";
import { FAQ, FAQ_INTL, firstAnswer, DEMOS } from "../LandingPage";
import { supportWhatsAppUrl } from "@/lib/support";
import { PLAN_PRICES, priceHe } from "@/lib/pricing";
import { landingClaims } from "@/lib/landingClaims";
import { LANGS, LANG_LABELS, dirOf } from "@/lib/i18n/core";
import { siteTrFor, sitePath } from "@/lib/i18n/siteTr";
import "./v2.css";

// Her day, in her words. Each is a pain every solo cosmetician knows; none promises a feature.
const PAINS = [
  { icon: "chat", h: "עונה להודעות בין לקוחה ללקוחה." },
  { icon: "calendar", h: "לקוחה לא הגיעה. השעה הלכה." },
  { icon: "clock", h: "שבוע מלא, ושבוע אחריו ריק." },
  { icon: "package", h: "יומן, קופה ואקסל. כל אחד במקום אחר." },
  { icon: "megaphone", h: "שיווק? אחרי עשר בלילה." },
];

export default function LandingV2({ signedIn = false, lang = "he" }) {
  const tr = siteTrFor(lang);
  const he = lang === "he";
  const signupHref = sitePath("/signup", lang);
  const loginHref = sitePath("/login", lang);
  const wa = supportWhatsAppUrl(tr("היי, יש לי שאלה על Kalmea"));
  const price = priceHe(PLAN_PRICES.launch);
  // MD-18: the price goes inside translated sentences (tr() returns a string, so no <bdi> element there): First Strong Isolate ...
  // Pop Directional Isolate is <bdi> in text form, and priceHe already glues "349" to "₪" with a no-break space.
  const priceIso = `\u2068${price}\u2069`;
  const claims = landingClaims();
  const phone = {
    label: tr("דוגמה לדף הזמנות שנבנה ב-Kalmea"),
    biz: tr("הקליניקה של רונית"), tag: tr("הטיפול המדויק בשבילך."), book: tr("קביעת תור"),
    who: tr("רונית כהן · קוסמטיקאית"), open: tr("פתוח היום 09:00–19:00"), free: tr("פנוי היום"),
    s1: tr("טיפול פנים קלאסי"), m1: tr("60 דק׳ · ₪260"), s2: tr("ניקוי פנים עמוק"), m2: tr("75 דק׳ · ₪300"),
    s3: tr("פילינג כימי"), m3: tr("45 דק׳ · ₪380"), s4: tr("טיפול אנטי-אייג׳ינג"), m4: tr("75 דק׳ · ₪480"),
    chip1: tr("תור חדש נקבע · 22:43"), chip2: tr("נועה אישרה את התור"),
  };
  return (
    <div dir={dirOf(lang)} lang={lang} className="lv">
      <PublicAnalytics />
      <FunnelTracker lang={lang} />
      <MetaPixel lang={lang} />
      <DocLang lang={lang} />

      <nav className="nav" aria-label={tr("ניווט")}>
        <span className="b"><Image src="/kalmea-wordmark.png" alt="Kalmea" width={600} height={176} priority /></span>
        <span className="r">
          <span className="lng" data-testid="landing-langs">
            {LANGS.filter((l) => l !== lang).map((l) => <Link key={l} className="hit44" href={sitePath("/", l)} hrefLang={l} lang={l} dir={dirOf(l)}>{LANG_LABELS[l]}</Link>)}
          </span>
          <Link href={signedIn ? "/dashboard" : loginHref} className="login">{signedIn ? tr("כניסה למערכת") : tr("להתחבר")}</Link>
          <Link href={signupHref} className="pill a">{tr("התחילי בחינם")}</Link>
        </span>
      </nav>

      {/* ── HERO: the pain, in one line, and that the answer exists. ─────────────────── */}
      <header className="hero">
        <div className="in">
          <div className="txt">
            {/* Owner, 2026-12-26: the previous page's opening stays ("I love how the sentence opens"). */}
            <span className="kick">{tr("נבנתה על ידי קוסמטיקאית, בשביל קוסמטיקאיות ומניקוריסטיות שעובדות לבד")}</span>
            <h1>{tr("עובדת לבד?")} <em>{tr("העסק לא חייב לעבוד רק עלייך.")}</em></h1>
            {/* Owner, 2026-12-27: "ניהול, שיווק ומכירות, הכל תוכנה אחת". */}
            <p className="sub">{tr("Kalmea היא המזכירה, אשת השיווק ומנהלת המכירות שלך.")} {tr("הכול בתוכנה אחת.")}</p>
            <div className="acts">
              <Link href={signupHref} className="pill a big">{tr("התחילי חודש בחינם")}</Link>
            </div>
            {/* Owner, 2026-12-27: the price moves into the payback line below, so it is said once. */}
            <p className="trust" data-testid="hero-trust"><span>{tr("בלי כרטיס אשראי")}</span><span>{tr("חודש ראשון חינם")}</span></p>
            {/* Owner, 2026-12-27, her words. */}
            {/* Audit 2026-12-27 MD-11: "0% עמלה" alone read as "no fees at all". Kalmea takes none; card clearing, once she connects
                Grow, has Grow's own fee, said quietly below only while Grow is really live for every business (lib/landingClaims.ts). */}
            <p className="pay" data-testid="hero-payback">{tr("שני ביטולים שנמנעו או לקוחה חוזרת אחת כבר מכסים את המנוי ({0} סופי, 0% עמלה ל-Kalmea).", [priceIso])}</p>
            {claims.deposits && <p className="pay-note" data-testid="hero-clearing-note">{tr("אם תחברי סליקת אשראי, העמלה עליה היא של Grow, לא של Kalmea.")}</p>}
          </div>
          <div className="vis">
            <BookingPhone t={phone} />
            <p className="ex">{tr("דוגמה לדף הזמנות ב-Kalmea")}</p>
          </div>
        </div>
      </header>

      {/* ── THE PAINS: nothing about how. ─────────────────────────────────────── */}
      <section className="pains" id="why">
        <div className="in">
          <h2>{tr("נשמע מוכר?")}</h2>
          <ul>
            {PAINS.map((p) => <li key={p.h}><Icon name={p.icon} size={26} strokeWidth={1.6} /><span>{tr(p.h)}</span></li>)}
          </ul>
        </div>
      </section>

      {/* ── THE TURN: the answer is here; join to have it. ──────────────────────── */}
      <section className="turn">
        <div className="in">
          <h2>{tr("שלוש עובדות.")} <em>{tr("אפליקציה אחת.")}</em></h2>
          <Link href={signupHref} className="pill a big">{tr("התחילי חודש בחינם")}</Link>
          <p className="fine">{tr("{0} לחודש · מחיר סופי · בלי אחוזים מהמכירות", [priceIso])}</p>
          {he && (
            <p className="demos" data-testid="hero-demos">
              {DEMOS.map((d, i) => <span key={d.field}>{i > 0 && " · "}<a href={d.href}>דמו {d.title}</a></span>)}
            </p>
          )}
        </div>
      </section>

      {/* ── WHAT IT COSTS WITHOUT KALMEA (owner, 2026-12-27). ─────────────────── */}
      <section className="costs" id="pricing" data-testid="landing-compare">
        <div className="in">
          <h2>{tr("כמה עולה לנהל עסק בלי Kalmea")}</h2>
          <CostTable rows={he ? COST_ROWS_V2 : COST_ROWS_V2.map((r) => ({ ...r, label: tr(r.label) }))} totalLow={COST_LOW_V2} totalHigh={COST_HIGH_V2} closingLine={tr("בקלמיה: {0} לחודש, מחיר סופי, הכול בתוכנה אחת.", [price])} to={tr("עד")} totalLabel={tr("סך הכל, לפני קלמיה")} />
          <p className="note">{tr("הסכומים הם הערכה לפי מחירי שוק.")}</p>
        </div>
      </section>

      {/* ── WHO BUILT IT: one line and her video. ─────────────────────────────── */}
      {/* ── HER, stepping out of the card (owner, 2026-12-26). Her own HeyGen twin, her voice and words. ── */}
      {AVATAR_POP && (
        <section className="meet">
          <div className="in">
            <AvatarPop
              src="/media/landing-avatar.mp4"
              poster="/media/landing-avatar.jpg"
              label={tr("מעיין, קוסמטיקאית ומפתחת Kalmea")}
              soundLabel={tr("להפעיל קול")}
              cues={[
                [0.15, 2.7, tr("את יודעת מה הדבר שהכי מעייף")],
                [2.7, 3.7, tr("בתור קוסמטיקאית?")],
                [3.7, 5.9, tr("זה לא הטיפולים. זה כל מה שמסביב.")],
                [6.1, 8.6, tr("אני מעיין, קוסמטיקאית, ומפתחת את Kalmea.")],
                [8.8, 11.5, tr("אני מזמינה אותך להתנסות בחודש הראשון בחינם,")],
                [11.7, 13.4, tr("בלי צורך בכרטיס אשראי.")],
              ]}
            />
            <Link href={signupHref} className="pill a big">{tr("התחילי חודש בחינם")}</Link>
            {/* Owner, 2026-12-27: the article about her and Kalmea, as on the previous page (app/LandingPage.jsx). */}
            <p className="art" data-testid="article-link"><a href={ARTICLE_URL} target="_blank" rel="noopener noreferrer">{tr("הכתבה על Kalmea ב-40 Under 40 International")}</a></p>
          </div>
        </section>
      )}

      {!AVATAR_POP && <section className="founder">
        <div className="in">
          <h2>{tr("נבנתה על ידי קוסמטיקאית, שעובדת איתה כל יום.")}</h2>
          <div className="vid" data-testid="hero-video">
            <DemoVideo mp4="/media/landing-founder.mp4" poster="/media/landing-founder.jpg" label={he ? "מעיין, המייסדת, מסבירה למי Kalmea מתאימה" : tr("מעיין, המייסדת, מסבירה למי Kalmea מתאימה (בעברית)")} width={300} />
          </div>
        </div>
      </section>}

      {/* Real testimonials only; renders nothing while lib/testimonials.ts is empty. */}
      {he && <Testimonials />}

      {/* ── FAQ: closed; only who wants it opens it. ──────────────────────────── */}
      <section className="faq" id="faq">
        <div className="in">
          <h2>{tr("שאלות ותשובות")}</h2>
          {he
            ? FAQ.map((f) => <details key={f.q}><summary>{f.q}</summary><p>{f.a}</p></details>)
            : [...FAQ_INTL, ...FAQ].map((f) => <details key={f.q}><summary>{tr(f.q)}</summary><p>{f === FAQ[0] ? firstAnswer(tr) : tr(f.a)}</p></details>)}
          {wa && <p className="wa"><a href={wa} target="_blank" rel="noopener noreferrer" className="pill d">{tr("יש שאלה? כתבי לנו בוואטסאפ")}</a></p>}
        </div>
      </section>

      <section className="last">
        <h2>{tr("מוכנה")} <em>{tr("כשאת מוכנה.")}</em></h2>
        <Link href={signupHref} className="pill a big">{tr("התחילי חודש בחינם")}</Link>
        <p className="fine">{tr("בלי כרטיס אשראי ובלי התחייבות")}</p>
        <WaLeadForm lang={lang} where="home" tone="dark" />
      </section>

      <footer className="foot">
        <PublicFooterLinks style={{ padding: "0 0 8px" }} lang={lang} />
        <p>© {new Date().getFullYear()} Kalmea</p>
        <KalmeaLegalFooter showBusinessLine={false} style={{ marginTop: 6 }} lang={lang} />
      </footer>
    </div>
  );
}
