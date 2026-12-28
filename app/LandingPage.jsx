// app/LandingPage.jsx
//
// The real / for every visitor - what an ad click actually hits. Also /ar and /en (owner, 2026-12-15): the same page,
// the same design and order, in Arabic (right to left) and English (left to right), each with its own sign-up. The words
// go through siteTr (lib/i18n/siteTr.ts): the Hebrew below is the key, the Arabic and English are in
// lib/i18n/strings/site.{ar,en}.json, and Hebrew renders exactly as it did.
// Since 2026-12-02 (owner: "כן, להעביר") it is the design from Idan Waller's workshop, in Hebrew and Kalmea's colours
// (app/landing/waller.css, scoped under .wl). Server component: static HTML on first paint except the small client
// islands (Motion, DemoVideo).
//
// The owner's rules that still hold (2026-10-30, 2026-11-16, 2026-12-02):
//   - Says who it is for at the top, sells what changes in her day.
//   - No AI images or AI faces (the hero is the owner herself treating a client in her clinic, 2026-12-02), no invented testimonials, ratings or numbers.
//     The workshop draft's 4.9 rating, "120+ users", customer quotes and dollar plans were samples and are NOT here.
//   - Answering WhatsApp messages is "בקרוב" until the central number sends (platform_settings.whatsapp_auto_utility_enabled
//     is off); reminders and messages are "ready to send", never "sent for her".
//   - The launch price only, no struck price; "זה המחיר הסופי"; Kalmea takes no cut of her sales.
//   - No direct question to the reader about who she is in the headline (Meta's personal-attributes ad policy).
// Arabic and English only (standing rule: nothing that is not live yet): no "coming soon" tile, and no demo links (the demo
// businesses are in Hebrew). The recordings and the founder's video are in Hebrew, and the page says so.

import Image from "next/image";
import Link from "next/link";
import DemoVideo from "./landing/DemoVideo";
import Motion from "./landing/Motion";
import DocLang from "./landing/DocLang";
import Testimonials from "./landing/Testimonials";
import CostTable from "./landing/CostTable";
import Icon from "./Icon";
import PublicFooterLinks from "./PublicFooterLinks";
import KalmeaLegalFooter from "./KalmeaLegalFooter";
import PublicAnalytics from "./PublicAnalytics";
import MetaPixel from "./MetaPixel";
import FunnelTracker from "./landing/FunnelTracker";
import WaLeadForm from "./landing/WaLeadForm";
import { supportWhatsAppUrl } from "@/lib/support";
import { PLAN_PRICES, priceHe, annualPlanEnabled, annualPriceOf, ANNUAL_MONTHS_PAID } from "@/lib/pricing";
import { annualOfferHe, daysHe } from "@/lib/planCopy";
import { publicGraceDays } from "@/lib/planState";
import { landingClaims, landingAutoReminders } from "@/lib/landingClaims";
import { QUIZ_PATH } from "@/lib/clinicQuiz";
import { LANGS, LANG_LABELS, dirOf } from "@/lib/i18n/core";
import { siteTrFor, sitePath } from "@/lib/i18n/siteTr";
import { CALC_PATH } from "@/lib/moneyCalc";
import "./landing/waller.css";

const PAINS = [
  { icon: "chat", h: "הודעות שלא הספקת לענות עליהן.", p: "את באמצע טיפול, הטלפון מצפצף, ועד שאת מתפנה היא כבר קבעה אצל מישהי אחרת." },
  { icon: "package", h: "חמישה כלים, חמישה חשבונות.", p: "יומן, קופה, חשבוניות, עיצוב ושיווק. ואף אחד מהם לא מדבר עם השני." },
  { icon: "megaphone", h: "אין זמן לשיווק.", p: "את המטפלת, המזכירה ומנהלת הרשתות. השיווק נדחה לסוף היום, ושוב לא קורה." },
];

// Real recordings of the demo tenant (marketing/landing-clips.mjs). Nothing in them is sent or saved.
const CLIPS = [
  { id: "booking", title: "לקוחה קובעת תור", text: "לבד, מהקישור שלך, גם באמצע הלילה." },
  { id: "messages", title: "הודעות מוכנות", text: "תזכורות והודעות חזרה. את עוברת ושולחת.", auto: "תזכורות שיוצאות לבד, והודעות חזרה מוכנות לשליחה." },
  { id: "leads", title: "נכנסה מתעניינת", text: "והיא לא הולכת לאיבוד בין ההודעות." },
];

// Each step is live for every business: email signup, contacts / pasted-list import, the personal booking link.
const STEPS = [
  { icon: "person", b: "נרשמות בחינם", p: "אימייל וסיסמה. בלי כרטיס אשראי." },
  { icon: "contacts", b: "מעבירות את הלקוחות", p: "מאנשי הקשר בטלפון או מרשימה, בלי להקליד מחדש." },
  { icon: "share", b: "משתפות את הקישור", p: "בביו באינסטגרם ובוואטסאפ, והלקוחות קובעות לבד." },
];

// "Five tools, five bills" in numbers. No receptionist row (2026-11-16 audit, owner decision): most cosmeticians work alone,
// so it inflated the "saving". The 40 Under 40 profile quotes these sums.
const COST_ROWS = [
  { label: "מערכת לניהול תורים", low: 99, high: 379 },
  { label: "הנהלת חשבונות / חשבוניות", low: 32, high: 89 },
  { label: "עיצוב גרפי", low: 300, high: 900 },
  { label: "ניהול רשתות חברתיות", low: 1500, high: 3500 },
  { label: "יועצת עסקית", low: 400, high: 1200 },
];
const TOTAL_LOW = COST_ROWS.reduce((s, r) => s + r.low, 0);
const TOTAL_HIGH = COST_ROWS.reduce((s, r) => s + r.high, 0);

// What solo estheticians say about the pain, in their own words (2026-12-02). NOT testimonials about Kalmea: Kalmea has
// none yet, and invented ones are a Meta ad-policy and consumer-law problem. Real public sources from the workshop's
// customer-language research, translated, each with where it was said. Real testimonials go in lib/testimonials.ts.
// The English table holds the original English words, as said.
const EP = "https://www.buzzsprout.com/2384812/episodes/";
const VOICES = [
  { text: "העסק שלי פשוט אף פעם לא נכבה.", who: "קוסמטיקאית, The Esthetician Podcast, פרק 116", url: EP + "19054710-116-how-a-virtual-receptionist-helped-me-stop-working-24-7-as-an-esthetician" },
  { text: "הייתי חוזרת הביתה, והטלפון לא הפסיק לצפצף.", who: "קוסמטיקאית, The Esthetician Podcast, פרק 116", url: EP + "19054710-116-how-a-virtual-receptionist-helped-me-stop-working-24-7-as-an-esthetician" },
  { text: "הייתי עם המשפחה, אבל לא באמת הייתי איתם.", who: "קוסמטיקאית, The Esthetician Podcast, פרק 116", url: EP + "19054710-116-how-a-virtual-receptionist-helped-me-stop-working-24-7-as-an-esthetician" },
  { text: "אני עדיין בשלב שבו אני רק מקווה שמישהי תקבע שוב.", who: "קוסמטיקאית, The Esthetician Podcast, פרק 108", url: EP + "18684582-108-booked-one-week-dead-the-next-fix-this" },
  { text: "אני כל כך עסוקה, שפשוט אין לי זמן לשווק.", who: "קוסמטיקאית, The Esthetician Podcast, פרק 79", url: EP + "17576344-079-too-busy-is-killing-your-beauty-business-how-estheticians-can-reclaim-time-profit" },
  { text: "הן נעלמו לי אחרי ששלחתי את המחיר.", who: "מניקוריסטית, Scratch Magazine", url: "https://scratchmagazine.co.uk/feature/nail-pros-clients-digital-ghosting" },
];

// An independent profile of Kalmea (2026-11-29); its figures match this page.
const ARTICLE_URL = "https://40under40globe.com/kalmea";

// Every answer below is a fact that is also stated in /terms, /privacy or the app itself. A question whose answer is
// not documented there does not belong here.
export const FAQ = [
  {
    q: "צריך כרטיס אשראי כדי להתחיל?",
    // The grace sentence follows NEXT_PUBLIC_BOOKING_GRACE_DAYS (lib/planState publicGraceDays): her booking page stays open that long.
    a: `לא. נרשמים עם אימייל וסיסמה, והחודש הראשון חינם. בסוף החודש המערכת נסגרת עד שמצטרפים למנוי, ושום דבר לא נמחק.${publicGraceDays() > 0 ? ` דף ההזמנות שלך ממשיך לקבל תורים עוד ${daysHe(publicGraceDays())}, כדי שאף לקוחה לא תיתקע.` : ""} לפני כן תראי הודעה בתוך האפליקציה, ואפשר לכתוב לנו בוואטסאפ.`,
  },
  {
    q: "אפשר להפסיק מתי שרוצים?",
    a: "כן, אפשר להפסיק את השימוש בכל עת, וכל מה שיצרת נשמר אם תרצי לחזור. כשמבקשים למחוק את החשבון, הנתונים נמחקים תוך 30 יום, חוץ מרשומות שחובה לשמור על פי דין.",
  },
  {
    q: "מה קורה למידע של הלקוחות שלי?",
    a: "המידע שלך נשאר שלך. כל עסק מבודד, ואת רואה רק את הלקוחות, התורים והלידים של העסק שלך. הערות בריאות מוצגות רק לך, בכרטיס הלקוחה, ואיננו מוכרים מידע. אף מערכת אינה מאובטחת ב-100%, והפרטים המלאים במדיניות הפרטיות.",
  },
  // Live for every business (the import sheet in app/beautyos.jsx): phone contacts and a pasted list. The Excel / other-system
  // file import is behind NEXT_PUBLIC_IMPORT_TOOL, so it is not promised here.
  {
    q: "יש לי כבר לקוחות. צריך להקליד את כולן מחדש?",
    a: "לא. אפשר להעביר את הלקוחות שלך מאנשי הקשר בטלפון, או להדביק רשימה, שורה לכל לקוחה.",
  },
  {
    q: "אפשר להשתמש בזה מהטלפון?",
    a: "כן. Kalmea בנויה לעבוד מהטלפון, ואפשר להוסיף אותה למסך הבית כמו אפליקציה.",
  },
  {
    q: "זה מתאים גם למניקוריסטיות?",
    a: "כן. יש תחום ציפורניים ודמו משלו, שאפשר לראות לפני שנרשמים.",
  },
];

// Arabic and English only: questions a beautician reading this page in another language asks first. Facts of the app today:
// the whole system (and her clients' booking page) runs in the language she picks, which she can change in Settings.
export const FAQ_INTL = [
  {
    q: "המערכת עצמה תהיה בשפה שלי?",
    a: "כן. אחרי ההרשמה כל המערכת בשפה שבחרת, וגם דף ההזמנות שהלקוחות שלך רואות. אפשר להחליף שפה בכל רגע בהגדרות.",
  },
];

// The first answer, sentence by sentence, for the Arabic and English pages (the Hebrew one above stays one string).
export function firstAnswer(tr) {
  const grace = publicGraceDays();
  return [
    tr("לא. נרשמים עם אימייל וסיסמה, והחודש הראשון חינם. בסוף החודש המערכת נסגרת עד שמצטרפים למנוי, ושום דבר לא נמחק."),
    grace > 0 ? tr("דף ההזמנות שלך ממשיך לקבל תורים עוד {0} ימים, כדי שאף לקוחה לא תיתקע.", [grace]) : "",
    tr("לפני כן תראי הודעה בתוך האפליקציה, ואפשר לכתוב לנו בוואטסאפ."),
  ].filter(Boolean).join(" ");
}

// The price card's list: only what every business has today.
const COMPARE_EXTRAS = [
  "פוסטים ורילס בעזרת AI, בצבעים ובסגנון של העסק שלך",
  "הודעת חזרה מוכנה ללקוחה שלא הגיעה מזמן",
  "הצעה ללקוחות מתאימות כשמתפנה תור",
  "הצהרת בריאות דיגיטלית ותזכורת לבדיקת רגישות",
  "שוברי מתנה מעוצבים בצבעים שלך, עם קוד שנבדק בקופה",
  // On by default for every cosmetics business (lib/featureFlags.ts skinScanVisible).
  "סריקת עור עם דוח אישי ללקוחה, שמביאה אלייך פניות (לקוסמטיקאיות)",
  "יועצת עסקית שמראה לך מה קורה בעסק",
  "נבנתה על ידי קוסמטיקאית, רק לקוסמטיקאיות ולמניקוריסטיות",
];
// Behind a deployment switch (lib/landingClaims.ts): only while it is really on for every business.
export function compareExtras(claims) {
  const out = [...COMPARE_EXTRAS];
  if (claims.deposits) out.splice(3, 0, claims.depositBit ? "מקדמה בכרטיס או בביט כבר בקביעת התור" : "מקדמה בכרטיס כבר בקביעת התור");
  if (claims.receipts) out.splice(4, 0, "מסמכי מס רשמיים מחשבון מורנינג שלך, ישר מהקופה");
  return out;
}

// The price card shows each item as an icon and a few words; the full sentence stays in compareExtras (and in the title).
const TILES = [
  [/פוסטים|רילס/, "sparkle", "פוסטים ורילס בצבעים שלך"],
  [/הודעת חזרה/, "heart", "הודעה ללקוחה שלא חזרה"],
  [/מתפנה תור/, "refresh", "הצעה לתור שהתפנה"],
  [/הצהרת בריאות/, "clipboard", "הצהרת בריאות דיגיטלית"],
  [/שוברי מתנה/, "gift", "שוברי מתנה"],
  [/סריקת עור/, "eye", "סריקת עור (קוסמטיקה)"],
  [/יועצת עסקית/, "chart", "יועצת עסקית"],
  [/נבנתה על ידי/, "spa", "נבנתה על ידי קוסמטיקאית"],
  [/מקדמה/, "card", "מקדמה בקביעת התור"],
  [/מסמכי מס|מורנינג/, "receipt", "קבלות ממורנינג"],
];
function tileOf(text) {
  const hit = TILES.find(([re]) => re.test(text));
  return hit ? [hit[1], hit[2]] : ["check", text];
}

export const DEMOS = [
  { field: "cosmetics", title: "קוסמטיקה", href: "/demo/cosmetics" },
  { field: "nails", title: "ציפורניים", href: "/demo/nails" },
];

// The wordmark file's own size, so the page keeps its space before the image arrives.
const WORDMARK_W = 600;
const WORDMARK_H = 176;

// The "בקרוב" tile (answering WhatsApp during a treatment) broke the owner's rule: nothing that is not live is shown. Hidden, not
// deleted: set true when the reply bot is live for every business.
const SHOW_SOON_TILE = false;
// Owner, 2026-12-23: "יש יותר מדי טקסט בדף נחיתה". Hidden, not deleted (her rule): turn one back on by setting it to true.
const SHOW_PAIN_DETAIL = false;   // the paragraph under each of the three problems; the titles say it
const SHOW_QUIZ_BAND = false;     // the clinic check band; the same check is the hero's second button
const SHOW_FOUNDER_PARA = false;  // the long founder paragraph; the heading, the article and her video stay
const SHOW_PAYBACK = false;       // "שניים או שלושה תורים..." under the price card
const SHOW_VOICES = false;        // the podcast quotes ("מה קוסמטיקאיות עצמאיות מספרות")
const SHOW_PLAIN_PLAN = false;    // the "מערכת תורים רגילה" card beside the price; the Kalmea card stands alone

export default async function LandingPage({ signedIn = false, lang = "he" }) {
  const claims = landingClaims();
  // Reminders say "יוצאות לבד" only while the central number really sends them (lib/landingClaims.ts landingAutoReminders).
  const autoReminders = await landingAutoReminders();
  // The clinic check exists in Hebrew and Arabic only (lib/clinicQuiz.ts).
  const quizHref = QUIZ_PATH[lang] ? `${QUIZ_PATH[lang]}?utm_source=landing` : null;
  const tr = siteTrFor(lang);
  const he = lang === "he";
  const signupHref = sitePath("/signup", lang);
  const loginHref = sitePath("/login", lang);
  const wa = supportWhatsAppUrl(tr("היי, יש לי שאלה על Kalmea"));
  return (
    <div dir={dirOf(lang)} lang={lang} className="wl">
      <PublicAnalytics />
      {/* Where visitors stop between the ad and a signup (owner, 2026-12-23; lib/funnel.ts). Renders nothing. */}
      <FunnelTracker lang={lang} />
      {/* Kalmea's own Meta Pixel: renders nothing while NEXT_PUBLIC_META_PIXEL_ID is empty (lib/metaPixel.ts). */}
      <MetaPixel lang={lang} />
      <Motion />
      <DocLang lang={lang} />

      {/* ── HEADER ─────────────────────────────────────────────────────── */}
      <nav className="nav" aria-label={tr("ניווט")}>
        <span className="b"><Image src="/kalmea-wordmark.png" alt="Kalmea" width={WORDMARK_W} height={WORDMARK_H} priority /></span>
        <span className="l"><a href="#why">{tr("למה")}</a><a href="#see">{tr("במערכת")}</a><a href="#how">{tr("איך מתחילים")}</a><a href="#pricing">{tr("מחיר")}</a><a href="#faq">{tr("שאלות")}</a></span>
        <span className="r">
          {/* The same page in the other two languages, each named in its own script. Visible on a phone too. */}
          <span className="lng" data-testid="landing-langs">
            {LANGS.filter((l) => l !== lang).map((l) => <Link key={l} className="hit44" href={sitePath("/", l)} hrefLang={l} lang={l} dir={dirOf(l)}>{LANG_LABELS[l]}</Link>)}
          </span>
          <Link href={signedIn ? "/dashboard" : loginHref} className="login">{signedIn ? tr("כניסה למערכת") : tr("להתחבר")}</Link>
          <Link href={signupHref} className="pill a">{tr("התחילי בחינם")}</Link>
        </span>
      </nav>

      {/* ── HERO: who it is for, before any scroll. ───────────────────────── */}
      <header className="hero">
        <div className="bg">
          <Image src="/landing/photo-maayan-treatment.jpg" alt="" fill priority fetchPriority="high" sizes="100vw" style={{ objectFit: "cover", objectPosition: "center 28%" }} />
        </div>
        <div className="in">
          <span className="kick rise">{tr("נבנתה על ידי קוסמטיקאית, בשביל קוסמטיקאיות ומניקוריסטיות שעובדות לבד")}</span>
          {/* Owner, 2026-12-22: who it is for and the next step within 5 seconds of arriving from an ad. Was "את קוסמטיקאית. לא מזכירה."
              (2026-12-20), and before that "הצוות שלא היה לך עד היום." */}
          <h1 className="rise">{tr("עובדת לבד?")} <em>{tr("העסק לא חייב לעבוד רק עלייך.")}</em></h1>
          {/* Owner, 2026-12-23: "יש יותר מדי טקסט". Two short lines; who it is for is the kicker above, and the price and the free
              month are the trust row below. */}
          <p className="sub rise d2">
            {claims.deposits ? tr("הלקוחות קובעות תור ומשלמות מקדמה לבד מהקישור שלך, גם ב-22:43.") : tr("הלקוחות קובעות תור לבד מהקישור שלך, גם ב-22:43.")}
            {" "}{autoReminders ? tr("התזכורות יוצאות לבד בוואטסאפ.") : tr("התזכורות מוכנות בלחיצה.")}
          </p>
          <p className="sig rise d2" data-testid="hero-founder">{tr("״בניתי את Kalmea מתוך הקליניקה שלי, כי חיפשתי מערכת שתחשוב עליי.״")} <b>{tr("מעיין")}</b></p>
          <div className="acts rise d3">
            <Link href={signupHref} className="pill a">{tr("התחילי חודש בחינם")}</Link>
            {quizHref
              ? <a href={quizHref} className="pill g" data-testid="hero-quiz">{tr("לא בטוחה? בדיקה קצרה לקליניקה שלך")}</a>
              : <a href="#see" className="pill g">{tr("איך זה נראה")}</a>}
          </div>
          {/* Owner, 2026-12-23: a smaller first step than email + password, for someone who just saw an ad. */}
          <WaLeadForm lang={lang} where="home" />
          <div className="trust">
            {[["gift", tr("חודש ראשון חינם")], ["card", tr("בלי כרטיס אשראי")], ["money", tr("{0} לחודש, מחיר סופי", [`\u2068${priceHe(PLAN_PRICES.launch)}\u2069`])], ["percent", tr("בלי אחוזים מהמכירות")]].map(([i, t]) => (
              <span key={t}><Icon name={i} size={18} />{t}</span>
            ))}
          </div>
          {/* Plain <a>: /demo/<field> signs into the demo account, and <Link> would prefetch it (a GET) while scrolling.
              Hebrew only: the demo businesses are in Hebrew. */}
          {he && (
            <p className="demos" data-testid="hero-demos">
              רוצה לראות קודם?{" "}
              {DEMOS.map((d, i) => <span key={d.field}>{i > 0 && " · "}<a href={d.href}>דמו {d.title}</a></span>)}
            </p>
          )}
        </div>
      </header>

      {/* ── 01 THE PROBLEM ─────────────────────────────────────────────── */}
      <section className="lines dk" id="why">
        <div className="in">
          <span className="eb">{tr("01 / הבעיה")}</span>
          <h2 className="hd">{tr("נשמע מוכר?")} <span>{tr("את עובדת בשביל העסק, במקום שהעסק יעבוד בשבילך.")}</span></h2>
          {PAINS.map((x, i) => (
            <div className="pn" key={x.h}><span className="pico" aria-hidden="true"><Icon name={x.icon} size={40} strokeWidth={1.5} /><b>0{i + 1}</b></span><div><h3>{tr(x.h)}</h3>{SHOW_PAIN_DETAIL && <p>{tr(x.p)}</p>}</div></div>
          ))}
        </div>
        <div className="turn"><h2 className="rv">{tr("יש דרך אחרת.")}</h2></div>
        <span className="thread" aria-hidden="true"><i /><b /></span>
      </section>

      {/* ── 02 THE FIX ─────────────────────────────────────────────────── */}
      <section className="flood">
        <div className="aur" aria-hidden="true"><i /><i /><i /><i /></div>
        <div className="fade" />
        <div className="in">
          <span className="eb" style={{ color: "#fff" }}>{tr("02 / הפתרון")}</span>
          <div className="fixg">
            <div>
              <h2>{tr("הלקוחות קובעות לבד. גם ב-22:43.")}</h2>
              <p>{tr("קישור הזמנות אישי שעובד מסביב לשעון.")}</p>
              <ul className="chips">
                <li><Icon name="calendar" size={22} />{tr("בוחרת טיפול ושעה")}</li>
                <li><Icon name="moon" size={22} />{tr("בבוקר התור כבר ביומן")}</li>
                <li><Icon name="heart" size={22} />{tr("לא חזרה אחרי 90 יום? הודעה אישית מוכנה")}</li>
              </ul>
            </div>
            {/* A real screenshot of the demo tenant's booking page (marketing/landing-shots.mjs). */}
            <div className="phone"><Image src="/landing/app-booking.jpg" alt={tr("צילום מסך של דף ההזמנות של Kalmea בטלפון")} width={560} height={1212} sizes="(max-width: 820px) 60vw, 260px" /></div>
          </div>
          {claims.deposits && <p className="note" data-testid="deposit-note" style={{ color: "rgba(255,255,255,.8)" }}>{tr("מקדמה ומדיניות ביטול פועלות אחרי חיבור לסליקה של Grow.")}</p>}
        </div>
      </section>

      {/* ── THE MONEY CALCULATOR (owner, 2026-12-16): the public /calculator was linked from nowhere. Same language as the page;
          ?utm_source=landing so a lead or a sign-up from here is counted as coming from the homepage. Plain <a>, no prefetch. */}
      <section className="calcband" data-testid="landing-calculator">
        <div className="in">
          <span className="eb">{tr("מחשבון חינמי")}</span>
          <h2>{tr("כמה כסף מחכה לך אצל לקוחות שלא חזרו?")}</h2>
          <p>{tr("ארבעה מספרים מהעסק שלך, ותראי את הסכום.")}<br />{tr("30 שניות, בלי הרשמה.")}</p>
          <a href={`${CALC_PATH[lang] || CALC_PATH.he}?utm_source=landing`} className="pill d">{tr("לבדוק כמה מחכה לי")}</a>
        </div>
      </section>

      {/* ── THE CLINIC CHECK (owner, 2026-12-20): the quiz at /bdika, Hebrew and Arabic only. Same band as the calculator. */}
      {SHOW_QUIZ_BAND && quizHref && (
        <section className="calcband quizband" data-testid="landing-quiz">
          <div className="in">
            <span className="eb">{tr("בדיקה חינמית")}</span>
            <h2>{tr("הקליניקה עובדת בשבילך, או את בשבילה?")}</h2>
            <p>{tr("7 שאלות קצרות, ותקבלי תמונה ברורה ומה כדאי לשנות.")}<br />{tr("בלי הרשמה.")}</p>
            <a href={quizHref} className="pill d">{tr("לבדיקה")}</a>
          </div>
        </section>
      )}

      {/* ── 03 IN THE SYSTEM: real recordings ──────────────────────────── */}
      <section className="uc" id="see">
        <div className="in">
          <span className="eb">{tr("03 / במערכת")}</span>
          <h2>{tr("ככה זה נראה באמת")}</h2>
          <p className="see">{tr("הקלטות קצרות מתוך Kalmea, על עסק לדוגמה.")}</p>
          <div className="stage" data-testid="landing-videos">
            {CLIPS.map((c) => (
              <div className="clip" key={c.id}>
                <DemoVideo mp4={`/media/landing-${c.id}.mp4`} poster={`/media/landing-${c.id}.jpg`} label={tr(c.title)} playLabel={he ? "" : tr("לנגן: {0}", [tr(c.title)])} width={200} />
                <h3>{tr(c.title)}</h3><p>{tr(autoReminders && c.auto ? c.auto : c.text)}</p>
              </div>
            ))}
          </div>
          <p className="note">{tr("השמות בהקלטות בדויים, ושום הודעה לא נשלחה באמת.")}</p>
          {!he && <p className="note" data-testid="recordings-hebrew">{tr("ההקלטות מתוך הגרסה בעברית. אצלך המערכת תופיע בשפה שבחרת.")}</p>}
        </div>
      </section>

      {/* ── 04 HOW TO START ────────────────────────────────────────────── */}
      <section className="flow dk" id="how">
        <div className="glow" aria-hidden="true" />
        <div className="in">
          <span className="eb">{tr("04 / איך מתחילים")}</span>
          <h2>{tr("שלושה צעדים.")} <em>{tr("וזו כל ההתקנה.")}</em></h2>
          <div className="track">
            <div className="rail" aria-hidden="true"><i /></div>
            {STEPS.map((s, i) => (
              <div className="sp" key={s.b}><span className="n" aria-hidden="true">0{i + 1}</span><b><Icon name={s.icon} size={28} style={{ verticalAlign: "-5px", marginInlineEnd: 10 }} />{tr(s.b)}</b><p>{tr(s.p)}</p></div>
            ))}
          </div>
        </div>
      </section>

      {/* ── VOICES: real words of solo estheticians, with sources (not testimonials) ─────────── */}
      {SHOW_VOICES && <section className="proof" aria-label={tr("מה קוסמטיקאיות עצמאיות מספרות")}>
        <div className="in"><span className="eb">{tr("בקול שלהן")}</span><h2>{tr("מה קוסמטיקאיות עצמאיות מספרות")}</h2></div>
        <div className="mq-wrap">
          <div className="mq">
            {[0, 1].map((round) => VOICES.map((v) => (
              <figure className="q" key={`${round}-${v.text}`} aria-hidden={round === 1 ? "true" : undefined}>
                <blockquote>{tr(v.text)}</blockquote>
                <figcaption><a href={v.url} target="_blank" rel="noopener noreferrer" tabIndex={round === 1 ? -1 : undefined}>{tr(v.who)}</a></figcaption>
              </figure>
            )))}
          </div>
        </div>
        <p className="lab">{tr("ציטוטים אמיתיים ממקורות פומביים, מתורגמים מאנגלית. הן לא לקוחות של Kalmea.")}</p>
      </section>}

      {/* ── WHO IS BEHIND KALMEA ───────────────────────────────────────── */}
      <section className="founder">
        <div className="in fg">
          <div>
            <span className="eb">{tr("נולדה מתוך הקליניקה")}</span>
            <h2>{tr("נבנתה על ידי קוסמטיקאית, שעובדת איתה כל יום.")}</h2>
            {SHOW_FOUNDER_PARA && <p>{tr("Kalmea נבנתה על ידי קוסמטיקאית מוסמכת, שעובדת בעצמה בעסק שלה, כל יום. היא מכירה מקרוב את ההודעות בין טיפול לטיפול, את היומן שצריך למלא ואת השיווק שנדחה לסוף היום. מזה נולדה המערכת.")}</p>}
            {/* END FOUNDER COPY */}
            <p data-testid="article-link"><a href={ARTICLE_URL} target="_blank" rel="noopener noreferrer" style={{ color: "var(--acc-ink)", fontWeight: 700, textDecoration: "underline", textUnderlineOffset: 3 }}>{tr("הכתבה על Kalmea ב-40 Under 40 International")}</a></p>
          </div>
          <div data-testid="hero-video">
            <DemoVideo mp4="/media/landing-founder.mp4" poster="/media/landing-founder.jpg" label={he ? "מעיין, המייסדת, מסבירה למי Kalmea מתאימה" : tr("מעיין, המייסדת, מסבירה למי Kalmea מתאימה (בעברית)")} playLabel={he ? "" : tr("לנגן: {0}", [tr("מעיין, המייסדת, מסבירה למי Kalmea מתאימה (בעברית)")])} width={240} sound />
          </div>
        </div>
      </section>

      {/* ── TESTIMONIALS: renders nothing at all while lib/testimonials.ts is empty. Hebrew words, so the Hebrew page only. */}
      {he && <Testimonials />}

      {/* ── 05 PRICE + HONEST COMPARISON ───────────────────────────────────
          No competitor is named. The range is what booking-only systems publish for their plans (checked 2026-11-16:
          roughly 99-170 ILS a month before VAT); every item on the Kalmea side is live for every business. */}
      <section className="pricing" id="pricing" data-testid="landing-compare">
        <div className="in">
          <span className="eb">{tr("05 / מחיר")}</span>
          <h2>{tr("כל הצוות, במחיר אחד.")}</h2>
          <div className="costs">
            <p className="see">{tr("כמה עולה לנהל עסק בלי Kalmea")}</p>
            <CostTable rows={he ? COST_ROWS : COST_ROWS.map((r) => ({ ...r, label: tr(r.label) }))} totalLow={TOTAL_LOW} totalHigh={TOTAL_HIGH} closingLine={tr("Kalmea מרכזת את הכלים האלה במקום אחד.")} to={tr("עד")} totalLabel={tr("סך הכל, לפני קלמיה")} />
            <p className="note">{tr("הסכומים הם הערכה לפי מחירי שוק.")}</p>
          </div>
          <div className="plans" style={SHOW_PLAIN_PLAN ? undefined : { gridTemplateColumns: "1fr", maxWidth: 560, marginInline: "auto" }}>
            {SHOW_PLAIN_PLAN && <div className="pl">
              <div className="nm">{tr("מערכת תורים רגילה")}</div>
              <div className="pr">100-170{"\u00a0"}<small>{tr("₪ לחודש + מע״מ")}</small></div>
              <div className="sb">{tr("יומן ותזכורות. השאר בתשלום נפרד.")}</div>
              <ul><li>{tr("יומן תורים")}</li><li>{tr("תזכורות")}</li></ul>
              <p className="note" style={{ marginTop: "auto" }}>{tr("הטווח לפי מחירונים פומביים של מערכות תורים בישראל, נובמבר 2026.")}</p>
            </div>}
            <div className="pl hot">
              {/* Owner's decision 2026-11-16: the launch price only, no struck "regular" price beside it and no end date. */}
              <div className="nm">Kalmea<p className="bd2">{tr("מחיר השקה")}</p></div>
              <div className="pr"><bdi>{priceHe(PLAN_PRICES.launch)}</bdi> <span className="per">{tr("לחודש")}</span></div>
              {/* True in both of Kalmea's tax modes (lib/kalmeaBusiness.ts): exempt adds no VAT, licensed would include it in the price.
                  Audit 2026-12-27 MD-11: no "no hidden costs" promise; paid add-ons and Grow's clearing fee exist, so we say only what is exact. */}
              <p className="sb" data-testid="price-final">{tr("זה המחיר הסופי, בלי תוספת מע״מ.")}</p>
              {/* True: Kalmea charges only the subscription. Card clearing fees, once she connects Grow, go to Grow (lib/growPricing.ts). */}
              <p className="sb" data-testid="price-no-cut">{tr("Kalmea לא לוקחת אחוזים מהמכירות שלך")}</p>
              {claims.deposits && <p className="sb" data-testid="price-clearing-note" style={{ fontSize: "var(--t-xs)", opacity: .8 }}>{tr("אם תחברי סליקת אשראי, העמלה עליה היא של Grow, לא של Kalmea.")}</p>}
              {/* The yearly plan, only with NEXT_PUBLIC_ANNUAL_PLAN=1 (its price is pending the owner's confirmation, lib/pricing.ts). */}
              {annualPlanEnabled() && <p className="sb" data-testid="price-annual">{he ? annualOfferHe(PLAN_PRICES.launch) : tr("תשלום שנתי: {0} לשנה, {1} חודשים מתנה", [priceHe(annualPriceOf(PLAN_PRICES.launch)), 12 - ANNUAL_MONTHS_PAID])}</p>}
              <ul>
                <li className="tile"><Icon name="calendar" size={22} />{tr("יומן שקובעים בו לבד")}</li>
                <li className="tile"><Icon name="clock" size={22} />{autoReminders ? tr("תזכורות אוטומטיות") : tr("תזכורות מוכנות")}</li>
                {compareExtras(claims).map((t) => { const [icon, short] = tileOf(t); return <li key={t} className="tile" title={tr(t)}><Icon name={icon} size={22} />{tr(short)}</li>; })}
                {he && SHOW_SOON_TILE && <li className="tile soon"><Icon name="whatsapp" size={22} />מענה להודעות וואטסאפ בזמן טיפול<span className="tag">בקרוב</span></li>}
              </ul>
              <Link href={signupHref} className="pill a">{tr("התחילי חודש בחינם")}</Link>
              <p className="sb" style={{ textAlign: "center", marginTop: 8 }}>{tr("בלי כרטיס אשראי")}</p>
              {SHOW_PAYBACK && <p className="payback" data-testid="price-payback">{tr("שניים או שלושה תורים בחודש שלא התפספסו בזכות תזכורת או קישור הזמנה, והמחיר כבר חוזר.")}</p>}
            </div>
          </div>
          <p className="note">{tr("החודש הראשון עלינו, בלי כרטיס אשראי. בסוף החודש המערכת נסגרת עד שמצטרפים, ושום דבר לא נמחק.")}</p>
        </div>
      </section>

      {/* ── 06 FAQ ─────────────────────────────────────────────────────── */}
      <section className="faq" id="faq">
        <div className="in">
          <span className="eb">{tr("06 / שאלות")}</span>
          <h2>{tr("שאלות ותשובות")}</h2>
          {he
            ? FAQ.map((f) => <details key={f.q}><summary>{f.q}</summary><p>{f.a}</p></details>)
            : [...FAQ_INTL, ...FAQ].map((f) => <details key={f.q}><summary>{tr(f.q)}</summary><p>{f === FAQ[0] ? firstAnswer(tr) : tr(f.a)}</p></details>)}
          {wa && <p className="wa"><a href={wa} target="_blank" rel="noopener noreferrer" className="pill d">{tr("יש שאלה? כתבי לנו בוואטסאפ")}</a></p>}
        </div>
      </section>

      {/* ── FINAL CTA ──────────────────────────────────────────────────── */}
      <section className="last">
        <h2>{tr("מוכנה")} <em>{tr("כשאת מוכנה.")}</em></h2>
        <Link href={signupHref} className="pill d">{tr("התחילי חודש בחינם")}</Link>
        <p className="fine">{tr("בלי כרטיס אשראי ובלי התחייבות")}</p>
      </section>

      <footer className="foot">
        <PublicFooterLinks style={{ padding: "0 0 8px" }} lang={lang} />
        <p>© {new Date().getFullYear()} Kalmea</p>
        <KalmeaLegalFooter showBusinessLine={false} style={{ marginTop: 6 }} lang={lang} />
      </footer>
    </div>
  );
}
