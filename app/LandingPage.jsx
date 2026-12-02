// app/LandingPage.jsx
//
// The real / for every visitor - what an ad click actually hits.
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

import Image from "next/image";
import Link from "next/link";
import DemoVideo from "./landing/DemoVideo";
import Motion from "./landing/Motion";
import Testimonials from "./landing/Testimonials";
import CostTable from "./landing/CostTable";
import Icon from "./Icon";
import PublicFooterLinks from "./PublicFooterLinks";
import KalmeaLegalFooter from "./KalmeaLegalFooter";
import PublicAnalytics from "./PublicAnalytics";
import MetaPixel from "./MetaPixel";
import { supportWhatsAppUrl } from "@/lib/support";
import { PLAN_PRICES, priceHe, annualPlanEnabled } from "@/lib/pricing";
import { annualOfferHe, daysHe } from "@/lib/planCopy";
import { publicGraceDays } from "@/lib/planState";
import { landingClaims } from "@/lib/landingClaims";
import "./landing/waller.css";

const PAINS = [
  { icon: "chat", h: "הודעות שלא הספקת לענות עליהן.", p: "את באמצע טיפול, הטלפון מצפצף, ועד שאת מתפנה היא כבר קבעה אצל מישהי אחרת." },
  { icon: "package", h: "חמישה כלים, חמישה חשבונות.", p: "יומן, קופה, חשבוניות, עיצוב ושיווק. ואף אחד מהם לא מדבר עם השני." },
  { icon: "megaphone", h: "אין זמן לשיווק.", p: "את המטפלת, המזכירה ומנהלת הרשתות. השיווק נדחה לסוף היום, ושוב לא קורה." },
];

// Real recordings of the demo tenant (marketing/landing-clips.mjs). Nothing in them is sent or saved.
const CLIPS = [
  { id: "booking", title: "לקוחה קובעת תור", text: "לבד, מהקישור שלך, גם באמצע הלילה." },
  { id: "messages", title: "הודעות מוכנות", text: "תזכורות והודעות חזרה. את עוברת ושולחת." },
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

export default function LandingPage({ signedIn = false }) {
  const claims = landingClaims();
  const wa = supportWhatsAppUrl("היי, יש לי שאלה על Kalmea");
  return (
    <div dir="rtl" lang="he" className="wl">
      <PublicAnalytics />
      {/* Kalmea's own Meta Pixel: renders nothing while NEXT_PUBLIC_META_PIXEL_ID is empty (lib/metaPixel.ts). */}
      <MetaPixel />
      <Motion />

      {/* ── HEADER ─────────────────────────────────────────────────────── */}
      <nav className="nav" aria-label="ניווט">
        <span className="b"><Image src="/kalmea-wordmark.png" alt="Kalmea" width={WORDMARK_W} height={WORDMARK_H} priority /></span>
        <span className="l"><a href="#why">למה</a><a href="#see">במערכת</a><a href="#how">איך מתחילים</a><a href="#pricing">מחיר</a><a href="#faq">שאלות</a></span>
        <span className="r">
          <Link href="/en" className="login" hrefLang="en" lang="en">English</Link>
          <Link href={signedIn ? "/dashboard" : "/login"} className="login">{signedIn ? "כניסה למערכת" : "להתחבר"}</Link>
          <Link href="/signup" className="pill a">התחילי בחינם</Link>
        </span>
      </nav>

      {/* ── HERO: who it is for, before any scroll. ───────────────────────── */}
      <header className="hero">
        <div className="bg">
          <Image src="/landing/photo-maayan-treatment.jpg" alt="" fill priority fetchPriority="high" sizes="100vw" style={{ objectFit: "cover", objectPosition: "center 28%" }} />
        </div>
        <div className="in">
          <span className="kick rise">נבנתה על ידי קוסמטיקאית, בשביל קוסמטיקאיות ומניקוריסטיות שעובדות לבד</span>
          <h1 className="rise">הצוות שלא היה לך <em>עד היום.</em></h1>
          <p className="sub rise d2">
            {claims.deposits ? "יומן, קופה ושיווק במערכת אחת. הלקוחות קובעות, משלמות מקדמה ומזיזות תור לבד." : "יומן, קופה ושיווק במערכת אחת. הלקוחות קובעות ומזיזות תור לבד."}
            {" "}תזכורות מוכנות לשליחה, ואת זו ששולחת.
          </p>
          <div className="acts rise d3">
            <Link href="/signup" className="pill a">התחילי חודש בחינם</Link>
            <a href="#see" className="pill g">איך זה נראה</a>
          </div>
          <div className="trust">
            {[["gift", "חודש ראשון חינם"], ["card", "בלי כרטיס אשראי"], ["money", `${priceHe(PLAN_PRICES.launch)} לחודש, מחיר סופי`], ["percent", "בלי אחוזים מהמכירות"]].map(([i, t]) => (
              <span key={t}><Icon name={i} size={18} />{t}</span>
            ))}
          </div>
          {/* Plain <a>: /demo/<field> signs into the demo account, and <Link> would prefetch it (a GET) while scrolling. */}
          <p className="demos" data-testid="hero-demos">
            רוצה לראות קודם?{" "}
            {DEMOS.map((d, i) => <span key={d.field}>{i > 0 && " · "}<a href={d.href}>דמו {d.title}</a></span>)}
          </p>
        </div>
      </header>

      {/* ── 01 THE PROBLEM ─────────────────────────────────────────────── */}
      <section className="lines dk" id="why">
        <div className="in">
          <span className="eb">01 / הבעיה</span>
          <h2 className="hd">נשמע מוכר? <span>כל שבוע זה עולה לך כסף.</span></h2>
          {PAINS.map((x, i) => (
            <div className="pn" key={x.h}><span className="pico" aria-hidden="true"><Icon name={x.icon} size={40} strokeWidth={1.5} /><b>0{i + 1}</b></span><div><h3>{x.h}</h3><p>{x.p}</p></div></div>
          ))}
        </div>
        <div className="turn"><h2 className="rv">יש דרך אחרת.</h2></div>
        <span className="thread" aria-hidden="true"><i /><b /></span>
      </section>

      {/* ── 02 THE FIX ─────────────────────────────────────────────────── */}
      <section className="flood">
        <div className="aur" aria-hidden="true"><i /><i /><i /><i /></div>
        <div className="fade" />
        <div className="in">
          <span className="eb" style={{ color: "#fff" }}>02 / הפתרון</span>
          <div className="fixg">
            <div>
              <h2>הלקוחות קובעות לבד. גם ב-22:43.</h2>
              <p>קישור הזמנות אישי שעובד מסביב לשעון.</p>
              <ul className="chips">
                <li><Icon name="calendar" size={22} />בוחרת טיפול ושעה</li>
                <li><Icon name="moon" size={22} />בבוקר התור כבר ביומן</li>
                <li><Icon name="heart" size={22} />לא חזרה אחרי 90 יום? הודעה אישית מוכנה</li>
              </ul>
            </div>
            {/* A real screenshot of the demo tenant's booking page (marketing/landing-shots.mjs). */}
            <div className="phone"><Image src="/landing/app-booking.jpg" alt="צילום מסך של דף ההזמנות של Kalmea בטלפון" width={560} height={1212} sizes="(max-width: 820px) 60vw, 260px" /></div>
          </div>
          {claims.deposits && <p className="note" data-testid="deposit-note" style={{ color: "rgba(255,255,255,.8)" }}>מקדמה ומדיניות ביטול פועלות אחרי חיבור לסליקה של Grow.</p>}
        </div>
      </section>

      {/* ── 03 IN THE SYSTEM: real recordings ──────────────────────────── */}
      <section className="uc" id="see">
        <div className="in">
          <span className="eb">03 / במערכת</span>
          <h2>ככה זה נראה באמת</h2>
          <p className="see">הקלטות קצרות מתוך Kalmea, על עסק לדוגמה.</p>
          <div className="stage" data-testid="landing-videos">
            {CLIPS.map((c) => (
              <div className="clip" key={c.id}>
                <DemoVideo mp4={`/media/landing-${c.id}.mp4`} poster={`/media/landing-${c.id}.jpg`} label={c.title} width={200} />
                <h3>{c.title}</h3><p>{c.text}</p>
              </div>
            ))}
          </div>
          <p className="note">השמות בהקלטות בדויים, ושום הודעה לא נשלחה באמת.</p>
        </div>
      </section>

      {/* ── 04 HOW TO START ────────────────────────────────────────────── */}
      <section className="flow dk" id="how">
        <div className="glow" aria-hidden="true" />
        <div className="in">
          <span className="eb">04 / איך מתחילים</span>
          <h2>שלושה צעדים. <em>וזו כל ההתקנה.</em></h2>
          <div className="track">
            <div className="rail" aria-hidden="true"><i /></div>
            {STEPS.map((s, i) => (
              <div className="sp" key={s.b}><span className="n" aria-hidden="true">0{i + 1}</span><b><Icon name={s.icon} size={28} style={{ verticalAlign: "-5px", marginInlineEnd: 10 }} />{s.b}</b><p>{s.p}</p></div>
            ))}
          </div>
        </div>
      </section>

      {/* ── VOICES: real words of solo estheticians, with sources (not testimonials) ─────────── */}
      <section className="proof" aria-label="מה קוסמטיקאיות עצמאיות מספרות">
        <div className="in"><span className="eb">בקול שלהן</span><h2>מה קוסמטיקאיות עצמאיות מספרות</h2></div>
        <div className="mq-wrap">
          <div className="mq">
            {[0, 1].map((round) => VOICES.map((v) => (
              <figure className="q" key={`${round}-${v.text}`} aria-hidden={round === 1 ? "true" : undefined}>
                <blockquote>{v.text}</blockquote>
                <figcaption><a href={v.url} target="_blank" rel="noopener noreferrer" tabIndex={round === 1 ? -1 : undefined}>{v.who}</a></figcaption>
              </figure>
            )))}
          </div>
        </div>
        <p className="lab">ציטוטים אמיתיים ממקורות פומביים, מתורגמים מאנגלית. הן לא לקוחות של Kalmea.</p>
      </section>

      {/* ── WHO IS BEHIND KALMEA ───────────────────────────────────────── */}
      <section className="founder">
        <div className="in fg">
          <div>
            <span className="eb">נולדה מתוך הקליניקה</span>
            <h2>נבנתה על ידי קוסמטיקאית, שעובדת איתה כל יום.</h2>
            <p>Kalmea נבנתה על ידי קוסמטיקאית מוסמכת, שעובדת בעצמה בעסק שלה, כל יום. היא מכירה מקרוב את ההודעות בין טיפול לטיפול, את היומן שצריך למלא ואת השיווק שנדחה לסוף היום. מזה נולדה המערכת.</p>
            {/* END FOUNDER COPY */}
            <p data-testid="article-link"><a href={ARTICLE_URL} target="_blank" rel="noopener noreferrer" style={{ color: "var(--acc-ink)", fontWeight: 700, textDecoration: "underline", textUnderlineOffset: 3 }}>הכתבה על Kalmea ב-40 Under 40 International</a></p>
          </div>
          <div data-testid="hero-video">
            <DemoVideo mp4="/media/landing-founder.mp4" poster="/media/landing-founder.jpg" label="מעיין, המייסדת, מסבירה למי Kalmea מתאימה" width={240} sound />
          </div>
        </div>
      </section>

      {/* ── TESTIMONIALS: renders nothing at all while lib/testimonials.ts is empty. */}
      <Testimonials />

      {/* ── 05 PRICE + HONEST COMPARISON ───────────────────────────────────
          No competitor is named. The range is what booking-only systems publish for their plans (checked 2026-11-16:
          roughly 99-170 ILS a month before VAT); every item on the Kalmea side is live for every business. */}
      <section className="pricing" id="pricing" data-testid="landing-compare">
        <div className="in">
          <span className="eb">05 / מחיר</span>
          <h2>כל הצוות, במחיר אחד.</h2>
          <div className="costs">
            <p className="see">כמה עולה לנהל עסק בלי Kalmea</p>
            <CostTable rows={COST_ROWS} totalLow={TOTAL_LOW} totalHigh={TOTAL_HIGH} closingLine="Kalmea מרכזת את הכלים האלה במקום אחד." />
            <p className="note">הסכומים הם הערכה לפי מחירי שוק.</p>
          </div>
          <div className="plans">
            <div className="pl">
              <div className="nm">מערכת תורים רגילה</div>
              <div className="pr">100-170 <small>₪ לחודש + מע״מ</small></div>
              <div className="sb">יומן ותזכורות. השאר בתשלום נפרד.</div>
              <ul><li>יומן תורים</li><li>תזכורות</li></ul>
              <p className="note" style={{ marginTop: "auto" }}>הטווח לפי מחירונים פומביים של מערכות תורים בישראל, נובמבר 2026.</p>
            </div>
            <div className="pl hot">
              {/* Owner's decision 2026-11-16: the launch price only, no struck "regular" price beside it and no end date. */}
              <div className="nm">Kalmea<p className="bd2">מחיר השקה</p></div>
              <div className="pr">{priceHe(PLAN_PRICES.launch)} <span className="per">לחודש</span></div>
              {/* True in both of Kalmea's tax modes (lib/kalmeaBusiness.ts): exempt adds no VAT, licensed would include it in the price. */}
              <p className="sb" data-testid="price-final">זה המחיר הסופי. אין תוספת מע״מ ואין עלויות נסתרות.</p>
              {/* True: Kalmea charges only the subscription. Card clearing fees, once she connects Grow, go to Grow (lib/growPricing.ts). */}
              <p className="sb" data-testid="price-no-cut">Kalmea לא לוקחת אחוזים מהמכירות שלך</p>
              {/* The yearly plan, only with NEXT_PUBLIC_ANNUAL_PLAN=1 (its price is pending the owner's confirmation, lib/pricing.ts). */}
              {annualPlanEnabled() && <p className="sb" data-testid="price-annual">{annualOfferHe(PLAN_PRICES.launch)}</p>}
              <ul>
                <li className="tile"><Icon name="calendar" size={22} />יומן שקובעים בו לבד</li>
                <li className="tile"><Icon name="clock" size={22} />תזכורות מוכנות</li>
                {compareExtras(claims).map((t) => { const [icon, short] = tileOf(t); return <li key={t} className="tile" title={t}><Icon name={icon} size={22} />{short}</li>; })}
                <li className="tile soon"><Icon name="whatsapp" size={22} />מענה להודעות וואטסאפ בזמן טיפול<span className="tag">בקרוב</span></li>
              </ul>
              <Link href="/signup" className="pill a">התחילי חודש בחינם</Link>
              <p className="sb" style={{ textAlign: "center", marginTop: 8 }}>בלי כרטיס אשראי</p>
              <p className="payback" data-testid="price-payback">שניים או שלושה תורים בחודש שלא התפספסו בזכות תזכורת או קישור הזמנה, והמחיר כבר חוזר.</p>
            </div>
          </div>
          <p className="note">החודש הראשון עלינו, בלי כרטיס אשראי. בסוף החודש המערכת נסגרת עד שמצטרפים, ושום דבר לא נמחק.</p>
        </div>
      </section>

      {/* ── 06 FAQ ─────────────────────────────────────────────────────── */}
      <section className="faq" id="faq">
        <div className="in">
          <span className="eb">06 / שאלות</span>
          <h2>שאלות ותשובות</h2>
          {FAQ.map((f) => <details key={f.q}><summary>{f.q}</summary><p>{f.a}</p></details>)}
          {wa && <p className="wa"><a href={wa} target="_blank" rel="noopener noreferrer" className="pill d">יש שאלה? כתבי לנו בוואטסאפ</a></p>}
        </div>
      </section>

      {/* ── FINAL CTA ──────────────────────────────────────────────────── */}
      <section className="last">
        <h2>מוכנה <em>כשאת מוכנה.</em></h2>
        <Link href="/signup" className="pill d">התחילי חודש בחינם</Link>
        <p className="fine">בלי כרטיס אשראי ובלי התחייבות</p>
      </section>

      <footer className="foot">
        <PublicFooterLinks style={{ padding: "0 0 8px" }} />
        <p>© {new Date().getFullYear()} Kalmea</p>
        <KalmeaLegalFooter showBusinessLine={false} style={{ marginTop: 6 }} />
      </footer>
    </div>
  );
}
