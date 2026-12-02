// app/new/page.tsx
//
// The landing page in the design from Idan Waller's workshop (2026-12-02), in Hebrew, for the owner to look at before it
// replaces "/". Not indexed while it is a draft.
//
// What changed from the workshop's English draft, and why:
//   - No rating, no "120+ users", no "30 joined this week", no customer quotes, no dollar plans: those were the workshop's
//     samples, and Kalmea has none of them yet (owner, 2026-12-02: "להוריד ולשים אמת"). Real testimonials appear through
//     <Testimonials/> the day lib/testimonials.ts has any.
//   - The headline sells what works today. Answering WhatsApp messages is "בקרוב" until the central number sends
//     (platform_settings.whatsapp_auto_utility_enabled is off); the owner chose that on 2026-12-02, and the workshop's own
//     stress test says to show only what works.
//   - The hero is a real photo (Pexels 10600175), not the workshop's generated video: no AI faces (owner, 2026-10-30).
//   - No direct question to the reader about who she is in the headline (Meta's personal-attributes ad policy).

import Image from "next/image";
import Link from "next/link";
import DemoVideo from "../landing/DemoVideo";
import Testimonials from "../landing/Testimonials";
import PublicFooterLinks from "../PublicFooterLinks";
import KalmeaLegalFooter from "../KalmeaLegalFooter";
import PublicAnalytics from "../PublicAnalytics";
import { FAQ, DEMOS, compareExtras } from "../LandingPage";
import { supportWhatsAppUrl } from "@/lib/support";
import { PLAN_PRICES, priceHe, annualPlanEnabled } from "@/lib/pricing";
import { annualOfferHe } from "@/lib/planCopy";
import { landingClaims } from "@/lib/landingClaims";
import Motion from "./Motion";
import "./waller.css";

export const metadata = {
  title: "Kalmea: הצוות של הקוסמטיקאית העצמאית",
  description: "יומן שהלקוחות קובעות בו לבד, תזכורות, החזרת לקוחות, קופה ושיווק במקום אחד. נבנתה על ידי קוסמטיקאית. חודש ראשון חינם.",
  robots: { index: false, follow: false },
};

const PAINS = [
  { h: "הודעות שלא הספקת לענות עליהן.", p: "את באמצע טיפול, הטלפון מצפצף, ועד שאת מתפנה היא כבר קבעה אצל מישהי אחרת." },
  { h: "חמישה כלים, חמישה חשבונות.", p: "יומן, קופה, חשבוניות, עיצוב ושיווק. ואף אחד מהם לא מדבר עם השני." },
  { h: "אין זמן לשיווק.", p: "את המטפלת, המזכירה ומנהלת הרשתות. השיווק נדחה לסוף היום, ושוב לא קורה." },
];

// Real recordings of the demo tenant (marketing/landing-clips.mjs). Nothing in them is sent or saved.
const CLIPS = [
  { id: "booking", title: "לקוחה קובעת תור", text: "לבד, מהקישור שלך, גם באמצע הלילה." },
  { id: "messages", title: "הודעות מוכנות", text: "תזכורות והודעות חזרה. את עוברת ושולחת." },
  { id: "leads", title: "נכנסה מתעניינת", text: "והיא לא הולכת לאיבוד בין ההודעות." },
];

const STEPS = [
  { b: "נרשמות בחינם", p: "אימייל וסיסמה. בלי כרטיס אשראי." },
  { b: "מעבירות את הלקוחות", p: "מאנשי הקשר בטלפון או מרשימה, בלי להקליד מחדש." },
  { b: "משתפות את הקישור", p: "בביו באינסטגרם ובוואטסאפ, והלקוחות קובעות לבד." },
];

const ARTICLE_URL = "https://40under40globe.com/kalmea";

export default function WallerLanding() {
  const claims = landingClaims();
  const price = priceHe(PLAN_PRICES.launch);
  const wa = supportWhatsAppUrl("היי, יש לי שאלה על Kalmea");
  return (
    <div dir="rtl" lang="he" className="wl">
      <PublicAnalytics />
      <Motion />

      <nav className="nav" aria-label="ניווט">
        <span className="b"><Image src="/kalmea-wordmark.png" alt="Kalmea" width={600} height={176} priority /></span>
        <span className="l"><a href="#why">למה</a><a href="#see">במערכת</a><a href="#how">איך מתחילים</a><a href="#pricing">מחיר</a><a href="#faq">שאלות</a></span>
        <span className="r"><Link href="/login" className="login">להתחבר</Link><Link href="/signup" className="pill a">התחילי בחינם</Link></span>
      </nav>

      <header className="hero">
        <div className="bg">
          <Image src="/landing/photo-cosmetician.jpg" alt="" fill priority fetchPriority="high" sizes="100vw" style={{ objectFit: "cover", objectPosition: "center 55%" }} />
        </div>
        <div className="in">
          <span className="kick rise">לקוסמטיקאיות ולמניקוריסטיות שעובדות לבד</span>
          <h1 className="rise">הצוות שלא היה לך <em>עד היום.</em></h1>
          <p className="sub rise d2">
            {claims.deposits
              ? "הלקוחות קובעות, משלמות מקדמה ומזיזות תור לבד. תזכורות והודעות חזרה מוכנות לשליחה, וקופה ושיווק במקום אחד. נבנתה על ידי קוסמטיקאית."
              : "הלקוחות קובעות ומזיזות תור לבד. תזכורות והודעות חזרה מוכנות לשליחה, וקופה ושיווק במקום אחד. נבנתה על ידי קוסמטיקאית."}
          </p>
          <div className="acts rise d3">
            <Link href="/signup" className="pill a">התחילי חודש בחינם ←</Link>
            <a href="#see" className="pill g">איך זה נראה</a>
          </div>
          <div className="trust">
            <span>חודש ראשון חינם</span><span>בלי כרטיס אשראי</span><span>{price} לחודש, מחיר סופי</span><span>בלי אחוזים מהמכירות</span>
          </div>
          {/* Plain <a>: /demo/<field> signs into the demo account, and <Link> would prefetch it. */}
          <p className="demos">רוצה לראות קודם? {DEMOS.map((d, i) => <span key={d.field}>{i > 0 && " · "}<a href={d.href}>דמו {d.title}</a></span>)}</p>
        </div>
      </header>

      <section className="lines dk" id="why">
        <div className="in">
          <span className="eb">01 / הבעיה</span>
          <h2 className="hd">נשמע מוכר? <span>כל שבוע זה עולה לך כסף.</span></h2>
          {PAINS.map((x, i) => (
            <div className="pn" key={x.h}><span className="n" aria-hidden="true">0{i + 1}</span><div><h3>{x.h}</h3><p>{x.p}</p></div></div>
          ))}
        </div>
        <div className="turn"><h2 className="rv">יש דרך אחרת.</h2></div>
        <span className="thread" aria-hidden="true"><i /><b /></span>
      </section>

      <section className="flood">
        <div className="aur" aria-hidden="true"><i /><i /><i /><i /></div>
        <div className="fade" />
        <div className="in">
          <span className="eb" style={{ color: "#fff" }}>02 / הפתרון</span>
          <h2>הלקוחות קובעות לבד. גם ב-22:43.</h2>
          <p>קישור הזמנות אישי שעובד מסביב לשעון: הלקוחה בוחרת טיפול ושעה, ובבוקר התור כבר ביומן. ולקוחה קבועה שלא חזרה מזמן? Kalmea מזהה אותה ומכינה לך הודעה אישית.</p>
        </div>
      </section>

      <section className="uc" id="see">
        <div className="in">
          <span className="eb">03 / במערכת</span>
          <h2>ככה זה נראה באמת</h2>
          <p className="see">הקלטות קצרות מתוך Kalmea, על עסק לדוגמה.</p>
          <div className="stage">
            {CLIPS.map((c) => (
              <div className="clip" key={c.id}>
                <DemoVideo mp4={`/media/landing-${c.id}.mp4`} poster={`/media/landing-${c.id}.jpg`} label={c.title} width={200} webm={undefined} />
                <h3>{c.title}</h3><p>{c.text}</p>
              </div>
            ))}
          </div>
          <p className="note">השמות בהקלטות בדויים, ושום הודעה לא נשלחה באמת.</p>
        </div>
      </section>

      <section className="flow dk" id="how">
        <div className="glow" aria-hidden="true" />
        <div className="in">
          <span className="eb">04 / איך מתחילים</span>
          <h2>שלושה צעדים. <em>וזו כל ההתקנה.</em></h2>
          <div className="track">
            <div className="rail" aria-hidden="true"><i /></div>
            {STEPS.map((s, i) => (
              <div className="sp" key={s.b}><span className="n" aria-hidden="true">0{i + 1}</span><b>{s.b}</b><p>{s.p}</p></div>
            ))}
          </div>
        </div>
      </section>

      <section className="founder">
        <div className="in fg">
          <div>
            <span className="eb">נולדה בקליניקה</span>
            <h2>נבנתה על ידי קוסמטיקאית, שעובדת איתה כל יום.</h2>
            <p>מעיין, המייסדת, היא קוסמטיקאית מוסמכת שמנהלת קליניקה משלה. היא מכירה את ההודעות בין טיפול לטיפול, את היומן שצריך למלא ואת השיווק שנדחה לסוף היום. Kalmea כבר מנהלת את הקליניקה שלה.</p>
            <p><a href={ARTICLE_URL} target="_blank" rel="noopener noreferrer" style={{ color: "var(--acc-ink)", fontWeight: 700, textDecoration: "underline", textUnderlineOffset: 3 }}>הכתבה על Kalmea ב-40 Under 40 International ←</a></p>
          </div>
          <DemoVideo mp4="/media/landing-founder.mp4" poster="/media/landing-founder.jpg" label="מעיין, המייסדת, מסבירה למי Kalmea מתאימה" width={240} sound webm={undefined} />
        </div>
      </section>

      <Testimonials items={undefined} />

      <section className="pricing" id="pricing">
        <div className="in">
          <span className="eb">05 / מחיר</span>
          <h2>כל הצוות, במחיר אחד.</h2>
          <div className="plans">
            <div className="pl">
              <div className="nm">מערכת תורים רגילה</div>
              <div className="pr">100-170 <small>₪ לחודש + מע״מ</small></div>
              <div className="sb">יומן ותזכורות. השאר בתשלום נפרד.</div>
              <ul><li>יומן תורים</li><li>תזכורות</li></ul>
              <p className="note" style={{ marginTop: "auto" }}>לפי מחירונים פומביים של מערכות תורים בישראל, נובמבר 2026.</p>
            </div>
            <div className="pl hot">
              <div className="nm">Kalmea<span className="bd2">מחיר השקה</span></div>
              <div className="pr">{PLAN_PRICES.launch} <small>₪ לחודש</small></div>
              <div className="sb">מחיר סופי: בלי מע״מ, בלי עלויות נסתרות ובלי אחוזים מהמכירות.{annualPlanEnabled() ? ` ${annualOfferHe(PLAN_PRICES.launch)}` : ""}</div>
              <ul>
                <li>יומן שהלקוחות קובעות ומזיזות בו לבד, ותזכורות</li>
                {compareExtras(claims).map((t) => <li key={t}>{t}</li>)}
                <li className="soon">מענה להודעות וואטסאפ בזמן טיפול, עם הצעת תור פנוי<span className="tag">בקרוב</span></li>
              </ul>
              <Link href="/signup" className="pill a">התחילי חודש בחינם</Link>
              <p className="payback">שניים או שלושה תורים בחודש שלא התפספסו בזכות תזכורת או קישור הזמנה, והמחיר כבר חוזר.</p>
            </div>
          </div>
          <p className="note">החודש הראשון חינם, בלי כרטיס אשראי. בסוף החודש המערכת נסגרת עד שמצטרפים, ושום דבר לא נמחק.</p>
        </div>
      </section>

      <section className="faq" id="faq">
        <div className="in">
          <span className="eb">06 / שאלות</span>
          <h2>שאלות ותשובות</h2>
          {FAQ.map((f) => <details key={f.q}><summary>{f.q}</summary><p>{f.a}</p></details>)}
          {wa && <p className="wa"><a href={wa} target="_blank" rel="noopener noreferrer" className="pill d">יש שאלה? כתבי לנו בוואטסאפ</a></p>}
        </div>
      </section>

      <section className="last">
        <h2>מוכנה <em>כשאת מוכנה.</em></h2>
        <Link href="/signup" className="pill d">התחילי חודש בחינם ←</Link>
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
