// app/accessibility/AccessibilityDoc.tsx
// Shared by /accessibility (Hebrew), /accessibility/ar and /accessibility/en (moved here from page.tsx 2026-12-16). The Hebrew
// is the statement as written; the Arabic and English say the same things. A claim changed in one language changes in all three.
// The public accessibility statement (הצהרת נגישות), required for public websites by Israeli accessibility regulations
// (Equal Rights for Persons with Disabilities (Service Accessibility Adjustments) Regulations, 2013; Israeli Standard 5568 / WCAG 2.0 AA).
// Server component, no session: any top-level single segment is public (lib/supabase/middleware.ts).
//
// The coordinator's name, phone and email are NOT written here: they live in lib/accessibilityContact.ts (placeholders to fill in).
// Every claim in "מה עשינו" is something the audit of 2026-10-09 actually checked: add a line only after the thing is true, and
// remove it when it stops being true. test-accessibility.ts pins the wiring behind the claims.

import type { CSSProperties, ReactNode } from "react";
import { ACCENT, DEEP, SURFACE, MUTED, ACCENT_LINE, BRAND_WASH_SOFT } from "@/lib/brand";
import { ACCESSIBILITY_COORDINATOR as C, ACCESSIBILITY_UPDATED, ACCESSIBILITY_UPDATED_BY_LANG } from "@/lib/accessibilityContact";
import { dirOf, type Lang } from "@/lib/i18n/core";
import PublicFooterLinks from "../PublicFooterLinks";
import { supportWhatsAppUrl, KALMEA_SUPPORT_WHATSAPP_DISPLAY } from "@/lib/support";

const DID = [
  "האתר כתוב בעברית, מימין לשמאל, ושפת הדף מוגדרת כעברית כדי שתוכנות הקראה יקראו אותו נכון.",
  "בכל עמוד יש כותרת ראשית, ומבנה כותרות ואזורים שמאפשר לדלג בין חלקים. בראש כל עמוד יש קישור \"דלגי לתוכן הראשי\" שמופיע כשלוחצים על מקש Tab.",
  "אפשר להשתמש בעמודי ההרשמה וההזמנה במקלדת בלבד, כולל בחירת יום ושעה. המיקוד במקלדת מסומן בבירור במסגרת כהה.",
  "לכל שדה בטופס יש תווית, והדפדפן יכול להשלים אוטומטית שם, טלפון ואימייל. הודעות שגיאה מוקראות בתוכנות הקראה כשהן מופיעות.",
  "לתמונות עם משמעות יש טקסט חלופי, ותמונות קישוט מוסתרות מתוכנות הקראה.",
  "ניגודיות הצבעים בעמודי ההרשמה, ההזמנה, התנאים והפרטיות נבדקה, וטקסט רגיל עומד ביחס ניגודיות של 4.5 ל-1 לפחות.",
  "אפשר להגדיל את הדף והטקסט בדפדפן, והעמודים מותאמים למסכי טלפון.",
  "אין באתר תוכן מהבהב, ואין השמעת קול אוטומטית.",
];

const LIMITS = [
  "טופס ההצהרה שהלקוחה חותמת עליו מחייב חתימה באצבע או בעכבר, ואין בו כרגע חלופה במקלדת. מי שמתקשה לחתום מוזמנת לפנות לעסק, והוא יסדיר את החתימה בדרך אחרת.",
  "אזור הניהול של בעלות העסקים (היומן, הקופה, סטודיו העיצוב) נבדק רק באופן חלקי, ויש בו רכיבים שעדיין לא נגישים במלואם.",
  "כל עסק בוחר צבע מיתוג לעמוד שלו, וצבע בהיר מאוד עלול להקטין את הניגודיות באותו עמוד.",
  "תמונות, לוגו וגלריות שהעסקים מעלים בעצמם עלולות להיות בלי טקסט חלופי.",
  "בורר התאריך בחלק מהמכשירים הוא רכיב של מערכת ההפעלה, והנגישות שלו נקבעת על ידיה.",
  "האתר עבר בדיקה פנימית, אך עדיין לא עבר בדיקה של מורשה נגישות חיצוני.",
];

const DID_AR = [
  "هذه الصفحة مكتوبة بالعربية، من اليمين إلى اليسار، ولغة الصفحة معرّفة كعربية لكي تقرأها برامج القراءة بشكل صحيح. الموقع متوفّر أيضًا بالعبرية والإنجليزية.",
  "في كل صفحة عنوان رئيسي، وبنية عناوين ومناطق تتيح التنقّل بين الأقسام. في أعلى كل صفحة يوجد رابط \"تخطَّي إلى المحتوى الرئيسي\" يظهر عند الضغط على مفتاح Tab.",
  "يمكن استخدام صفحات التسجيل والحجز بلوحة المفاتيح فقط، بما في ذلك اختيار اليوم والساعة. التركيز بلوحة المفاتيح مُعلَّم بوضوح بإطار داكن.",
  "لكل حقل في النموذج تسمية، ويمكن للمتصفّح أن يُكمل تلقائيًا الاسم والهاتف والبريد الإلكتروني. رسائل الخطأ تُقرأ في برامج القراءة عند ظهورها.",
  "للصور ذات المعنى نص بديل، وصور الزينة مخفيّة عن برامج القراءة.",
  "تم فحص تباين الألوان في صفحات التسجيل والحجز والشروط والخصوصية، والنص العادي يحقّق نسبة تباين 4.5 إلى 1 على الأقل.",
  "يمكن تكبير الصفحة والنص في المتصفّح، والصفحات ملائمة لشاشات الهاتف.",
  "لا يوجد في الموقع محتوى وامض، ولا تشغيل تلقائي للصوت.",
];

const LIMITS_AR = [
  "نموذج التصريح الذي توقّع عليه الزبونة يتطلّب التوقيع بالإصبع أو بالفأرة، ولا يوجد فيه حاليًا بديل بلوحة المفاتيح. من تجد صعوبة في التوقيع مدعوّة للتوجّه إلى المصلحة، وهي ستُرتّب التوقيع بطريقة أخرى.",
  "منطقة الإدارة الخاصة بصاحبات المصالح (اليومية، الصندوق، استوديو التصميم) فُحصت بشكل جزئي فقط، وفيها مكوّنات ليست متاحة بالكامل بعد.",
  "كل مصلحة تختار لون علامة تجارية لصفحتها، واللون الفاتح جدًا قد يُقلّل التباين في تلك الصفحة.",
  "الصور والشعارات ومعارض الصور التي ترفعها المصالح بنفسها قد تكون بلا نص بديل.",
  "مُنتقي التاريخ في بعض الأجهزة هو مكوّن من نظام التشغيل، وإتاحته يحدّدها نظام التشغيل.",
  "خضع الموقع لفحص داخلي، لكنه لم يخضع بعد لفحص من قِبل مُختصّ إتاحة خارجي مُرخَّص.",
];

const DID_EN = [
  "This page is in English, left to right, and its language is set to English so screen readers read it correctly. The site is also available in Hebrew and Arabic.",
  "Every page has a main heading, and a structure of headings and regions that lets you jump between sections. At the top of every page there is a \"Skip to main content\" link that appears when you press the Tab key.",
  "The sign-up and booking pages can be used with the keyboard alone, including choosing a day and time. Keyboard focus is clearly marked with a dark outline.",
  "Every form field has a label, and the browser can autofill name, phone and email. Error messages are announced by screen readers when they appear.",
  "Meaningful images have alternative text, and decorative images are hidden from screen readers.",
  "Colour contrast on the sign-up, booking, terms and privacy pages was checked, and normal text meets a contrast ratio of at least 4.5 to 1.",
  "You can zoom the page and text in the browser, and the pages are adapted to phone screens.",
  "There is no flashing content on the site, and no sound plays automatically.",
];

const LIMITS_EN = [
  "The declaration form a client signs requires signing with a finger or a mouse, and it currently has no keyboard alternative. Anyone who finds it hard to sign is welcome to contact the business, which will arrange the signature another way.",
  "The business owners' management area (calendar, checkout, design studio) has only been partly checked, and some of its components are not yet fully accessible.",
  "Each business chooses a brand colour for its page, and a very light colour may reduce contrast on that page.",
  "Images, logos and galleries that businesses upload themselves may lack alternative text.",
  "On some devices the date picker is part of the operating system, and its accessibility is determined by it.",
  "The site has been checked internally, but has not yet been checked by an external certified accessibility consultant.",
];

// Every line of the page in the three languages; "he" is the statement as written above.
const T = {
  he: { title: "הצהרת נגישות", commitment: "המחויבות שלנו", did: "מה עשינו", limits: "מגבלות ידועות", limitsIntro: "אנחנו ממשיכים לשפר, ואלה המגבלות שאנחנו מכירים:", contact: "פניות בנושא נגישות", contactIntro: "נתקלת בבעיה, חסר משהו או שיש לך הצעה לשיפור? נשמח לשמוע ולתקן. אפשר לפנות לרכז/ת הנגישות שלנו:", name: "שם", wa: "וואטסאפ (הודעות בלבד, ללא שיחות)", email: "אימייל", waHello: "היי, יש לי פנייה בנושא נגישות", updated: "עודכן לאחרונה:" },
  ar: {
    title: "تصريح الإتاحة", commitment: "التزامنا", did: "ما الذي فعلناه", limits: "قيود معروفة", limitsIntro: "نحن مستمرّون في التحسين، وهذه هي القيود التي نعرفها:",
    contact: "التوجّهات بشأن الإتاحة", contactIntro: "واجهتِ مشكلة، أو ينقص شيء، أو لديكِ اقتراح للتحسين؟ يسعدنا أن نسمع ونُصلح. يمكن التوجّه إلى منسّق/ة الإتاحة لدينا:",
    name: "الاسم", wa: "واتساب (رسائل فقط، بدون مكالمات)", email: "البريد الإلكتروني", waHello: "مرحبا، عندي توجّه بشأن الإتاحة", updated: "آخر تحديث:",
    commitmentBody: "تريد Kalmea أن يتمكّن كل شخص من استخدام الموقع وصفحات الحجز لدينا براحة وباستقلالية، بما في ذلك الأشخاص ذوو الإعاقة. نعمل لكي يلائم الموقع المعيار الإسرائيلي 5568، المبني على إرشادات WCAG 2.0 بمستوى AA، وأنظمة المساواة في الحقوق للأشخاص ذوي الإعاقة (ملاءمات الإتاحة للخدمة)، 2013.",
    help: "لكي نتمكّن من المعالجة بسرعة، يُفضَّل أن تكتبي في أي صفحة واجهتِ المشكلة، وفي أي متصفّح أو جهاز، وأي برنامج مساعد تستخدمين (إن وُجد). سنعود إليكِ في أقرب وقت، وإن أمكن، سنقترح بديلًا إلى أن يُصلَح الخلل.",
  },
  en: {
    title: "Accessibility Statement", commitment: "Our commitment", did: "What we have done", limits: "Known limitations", limitsIntro: "We keep improving, and these are the limitations we know of:",
    contact: "Accessibility enquiries", contactIntro: "Ran into a problem, missing something, or have a suggestion? We would be glad to hear it and fix it. You can contact our accessibility coordinator:",
    name: "Name", wa: "WhatsApp (messages only, no calls)", email: "Email", waHello: "Hi, I have an accessibility enquiry", updated: "Last updated:",
    commitmentBody: "Kalmea wants everyone to be able to use our site and booking pages comfortably and independently, including people with disabilities. We work to make the site meet Israeli Standard 5568, which is based on the WCAG 2.0 guidelines at level AA, and the Equal Rights for Persons with Disabilities (Service Accessibility Adjustments) Regulations, 2013.",
    help: "So we can deal with it quickly, please tell us which page the problem was on, which browser or device, and which assistive software you use (if any). We will get back to you soon and, where possible, offer an alternative until the problem is fixed.",
  },
} as const;

// lang: "he" is the statement as it always was; "ar" and "en" are the same statement in that language.
export default function AccessibilityDoc({ lang = "he" }: { lang?: Lang }) {
  const t = T[lang];
  const did = lang === "ar" ? DID_AR : lang === "en" ? DID_EN : DID;
  const limits = lang === "ar" ? LIMITS_AR : lang === "en" ? LIMITS_EN : LIMITS;
  return (
    <div dir={dirOf(lang)} lang={lang} style={pageStyle}>
      <article style={cardStyle}>
        <header style={{ marginBottom: 10 }}>
          <p style={brandStyle}>Kalmea</p>
          <h1 style={titleStyle}>{t.title}</h1>
        </header>

        <Section heading={t.commitment}>
          {lang !== "he" ? <P>{T[lang].commitmentBody}</P> : <P>
            קלמיה רוצה שכל אדם יוכל להשתמש באתר ובעמודי ההזמנה שלנו בנוחות ובעצמאות, כולל אנשים עם מוגבלות.
            אנחנו פועלים כדי שהאתר יתאים לתקן הישראלי ת&quot;י 5568, המבוסס על הנחיות WCAG 2.0 ברמה AA, ולתקנות שוויון זכויות
            לאנשים עם מוגבלות (התאמות נגישות לשירות), התשע&quot;ג-2013.
          </P>}
        </Section>

        <Section heading={t.did}>
          <List items={did} />
        </Section>

        <Section heading={t.limits}>
          <P>{t.limitsIntro}</P>
          <List items={limits} />
        </Section>

        <Section heading={t.contact}>
          <P>{t.contactIntro}</P>
          <dl style={dlStyle} data-testid="accessibility-contact">
            <dt style={dtStyle}>{t.name}</dt>
            <dd style={ddStyle}>{lang === "he" ? C.name : C.nameLatin}</dd>
            <dt style={dtStyle}>{t.wa}</dt>
            <dd style={ddStyle} dir="ltr"><a href={supportWhatsAppUrl(t.waHello) || undefined} target="_blank" rel="noopener noreferrer" style={linkStyle}>{KALMEA_SUPPORT_WHATSAPP_DISPLAY}</a></dd>
            <dt style={dtStyle}>{t.email}</dt>
            <dd style={ddStyle} dir="ltr"><a href={`mailto:${C.email}`} style={linkStyle}>{C.email}</a></dd>
          </dl>
          {lang !== "he" ? <P>{T[lang].help}</P> : <P>
            כדי שנוכל לטפל מהר, כדאי לכתוב באיזה עמוד נתקלת בבעיה, באיזה דפדפן או מכשיר, ובאיזו תוכנת עזר את משתמשת (אם יש).
            נחזור אליך בהקדם, ואם אפשר, נציע חלופה עד שהתקלה תתוקן.
          </P>}
        </Section>

        <footer style={footerStyle}>
          {t.updated} {lang === "he" ? ACCESSIBILITY_UPDATED : ACCESSIBILITY_UPDATED_BY_LANG[lang]}
        </footer>
        <PublicFooterLinks style={{ padding: "6px 0 0" }} lang={lang} />
      </article>
    </div>
  );
}

function Section({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <section style={sectionStyle}>
      <h2 style={h2Style}>{heading}</h2>
      {children}
    </section>
  );
}
function P({ children }: { children: ReactNode }) { return <p style={bodyStyle}>{children}</p>; }
function List({ items }: { items: string[] }) {
  return <ul style={listStyle}>{items.map((t) => <li key={t} style={{ marginBottom: 8 }}>{t}</li>)}</ul>;
}

const pageStyle: CSSProperties = {
  minHeight: "100dvh", background: BRAND_WASH_SOFT, padding: "48px 18px", display: "flex", justifyContent: "center",
  fontFamily: "var(--font-heebo), 'Heebo', 'Assistant', sans-serif", color: DEEP,
};
const cardStyle: CSSProperties = {
  width: "100%", maxWidth: 760, background: SURFACE, borderRadius: "var(--r-lg)", padding: "44px 40px",
  border: `1px solid ${ACCENT_LINE}`, boxShadow: "var(--shadow-accent)", boxSizing: "border-box", alignSelf: "flex-start",
};
const brandStyle: CSSProperties = { fontSize: "var(--t-xs)", fontWeight: 600, letterSpacing: 2, color: MUTED, marginBottom: 10 };
const titleStyle: CSSProperties = {
  fontFamily: "var(--font-frank), 'Frank Ruhl Libre', serif", fontSize: "var(--t-hero)", fontWeight: 600, color: DEEP, lineHeight: 1.2, marginBottom: 4,
};
const sectionStyle: CSSProperties = { paddingTop: 24, marginTop: 24, borderTop: `1px solid ${ACCENT_LINE}` };
const h2Style: CSSProperties = {
  fontFamily: "var(--font-frank), 'Frank Ruhl Libre', serif", fontSize: "var(--t-2xl)", fontWeight: 600, color: DEEP, marginBottom: 10,
};
const bodyStyle: CSSProperties = { fontSize: "var(--t-md)", lineHeight: 1.85, color: DEEP, marginBottom: 12 };
const listStyle: CSSProperties = { fontSize: "var(--t-md)", lineHeight: 1.8, color: DEEP, paddingInlineStart: 22, margin: "0 0 12px" };
const dlStyle: CSSProperties = {
  display: "grid", gridTemplateColumns: "max-content 1fr", gap: "8px 18px", margin: "6px 0 16px", padding: "14px 16px",
  background: "var(--brand-cream, #FBF8F1)", borderRadius: "var(--r-md)", border: `1px solid ${ACCENT_LINE}`,
};
const dtStyle: CSSProperties = { fontWeight: 700, color: DEEP };
const ddStyle: CSSProperties = { margin: 0, color: DEEP, textAlign: "start" };
const linkStyle: CSSProperties = { color: ACCENT, fontWeight: 600, textDecoration: "underline" };
const footerStyle: CSSProperties = { marginTop: 30, paddingTop: 18, borderTop: `1px solid ${ACCENT_LINE}`, fontSize: "var(--t-sm)", color: MUTED, textAlign: "center" };
