// app/privacy/PrivacyDoc.tsx
// The document itself, shared by /privacy (Hebrew + English), /privacy/en and /privacy/ar. Moved here from page.tsx on
// 2026-12-16; the Hebrew page renders exactly as before.
// Public Privacy Policy page — no auth required (single top-level segment is
// treated as public by lib/supabase/middleware.ts). Server component: no
// session/tenant access, so Facebook reviewers and anyone can view it.

import { metaPixelId, adConsentBarEnabled } from "@/lib/metaPixel";
import type { CSSProperties, ReactNode } from "react";
import PublicFooterLinks from "../PublicFooterLinks";
import { dirOf, type Lang } from "@/lib/i18n/core";
import { sitePath } from "@/lib/i18n/siteTr";
import { supportWhatsAppUrl, KALMEA_SUPPORT_WHATSAPP_DISPLAY } from "@/lib/support";
import KalmeaLegalFooter from "../KalmeaLegalFooter";
import AdConsentReset from "./AdConsentReset";

// Legal pages are Kalmea documents, not a tenant's: brand tier, never --pc-*.
import { ACCENT, DEEP, SURFACE, MUTED, ACCENT_LINE, DEEP_SHADOW, BRAND_WASH_SOFT } from '@/lib/brand';


const CONTACT_EMAIL = "kalmea.app@gmail.com";

// lang: "he" is the page as it always was (Hebrew with the English under each section). "en" shows only the English, left to
// right; "ar" only the Arabic, translated from the Hebrew. Owner, 2026-12-16: same legal meaning in all three.
export default function PrivacyDoc({ lang = "he" }: { lang?: Lang }) {
  const privacyHref = sitePath("/privacy", lang);
  return (
    <div dir={dirOf(lang)} lang={lang} style={pageStyle}>
      <article style={cardStyle}>
        <header style={{ marginBottom: 10 }}>
          <p style={brandStyle}>Kalmea</p>
          <h1 style={titleStyle}>{lang === "ar" ? "سياسة الخصوصية" : lang === "en" ? "Privacy Policy" : "מדיניות פרטיות"}</h1>
          {lang === "he" && <p style={enSubtitleStyle} dir="ltr">Privacy Policy</p>}
        </header>

        <Section l={lang} heHeading="מבוא" arHeading="مقدّمة" enHeading="Introduction">
          <He l={lang}>
            קלמיה (&quot;השירות&quot;, &quot;אנחנו&quot;) מכבד את פרטיותך. מדיניות זו
            מסבירה איזה מידע אנו אוספים, כיצד אנו משתמשים בו, וכיצד אנו מגנים עליו.
            השימוש בשירות מהווה הסכמה למדיניות זו.
          </He>
          <En l={lang}>
            Kalmea (&quot;the Service&quot;, &quot;we&quot;) respects your privacy.
            This policy explains what information we collect, how we use it, and how
            we protect it. Using the Service constitutes agreement to this policy.
          </En>
          <Ar l={lang}>
            Kalmea (&quot;الخدمة&quot;، &quot;نحن&quot;) تحترم خصوصيتك. توضّح هذه السياسة ما هي المعلومات التي نجمعها، وكيف نستخدمها، وكيف نحميها. استخدام الخدمة يُعدّ موافقة على هذه السياسة.
          </Ar>
        </Section>

        <Section l={lang} heHeading="איזה מידע אנחנו אוספים" arHeading="ما هي المعلومات التي نجمعها" enHeading="Information We Collect">
          <He l={lang}>
            <strong>ממך, בעלת העסק:</strong> פרטי התחברות (אימייל), פרטי העסק (שם,
            טלפון, כתובת, מיתוג), ונתוני פעילות עסקית — יומן תורים, תשלומים, הכנסות,
            חבילות טיפולים.
          </He>
          <He l={lang}>
            <strong>על הלקוחות שלך, כפי שאת מזינה או שהם ממלאים:</strong> שם, טלפון,
            אימייל, תאריך יום הולדת, סוג עור, אלרגיות, מצב רפואי והצהרות בריאות,
            הערות טיפול, תמונות טיפולים שאת מעלה, היסטוריית תורים ותשלומים, וחוות
            דעת שלקוחות כותבים לאחר ביקור.
          </He>
          <He l={lang}>
            <strong>מפייסבוק:</strong> כאשר את מחברת דף פייסבוק ומריצה קמפיין לידים,
            אנו מקבלים ממטא את הפרטים שהליד מילא בטופס (שם, טלפון, אימייל ושדות
            נוספים שהגדרת בטופס), יחד עם מזהי הטופס והמודעה. איננו ניגשים לפרופיל
            הפייסבוק של הליד מעבר למה שמולא בטופס.
          </He>
          <He l={lang}>
            כמו כן נאסף מידע טכני בסיסי (לוגים של שרת) הדרוש לתפעול ולאבטחה.
          </He>
          <En l={lang}>
            From you, the business owner: login details (email), business details
            (name, phone, address, branding), and business activity data —
            appointments, payments, revenue, treatment packages. About your clients,
            as you enter it or as they fill it in: name, phone, email, birthday,
            skin type, allergies, medical conditions and health declarations,
            treatment notes, treatment photos you upload, appointment and payment
            history, and reviews clients write after a visit. From Facebook: when
            you connect a page and run a lead campaign, we receive from Meta the
            details the lead filled in the form (name, phone, email and any custom
            fields), with the form and ad identifiers. We do not access the
            lead&apos;s Facebook profile beyond the form. We also collect basic
            technical information (server logs) needed for operations and security.
          </En>
          <Ar l={lang}>
            <strong>منكِ، صاحبة المصلحة:</strong> تفاصيل الدخول (البريد الإلكتروني)، تفاصيل المصلحة (الاسم، الهاتف، العنوان، الهوية التجارية)، وبيانات النشاط التجاري: جدول المواعيد، المدفوعات، المداخيل، رزم العلاجات.
          </Ar>
          <Ar l={lang}>
            <strong>عن زبائنك، كما تُدخلينها أو كما يعبّئونها:</strong> الاسم، الهاتف، البريد الإلكتروني، تاريخ عيد الميلاد، نوع البشرة، الحساسية، الحالة الطبية والتصريحات الصحية، ملاحظات العلاج، صور العلاجات التي ترفعينها، سجلّ المواعيد والمدفوعات، والتقييمات التي يكتبها الزبائن بعد الزيارة.
          </Ar>
          <Ar l={lang}>
            <strong>من فيسبوك:</strong> عندما تربطين صفحة فيسبوك وتشغّلين حملة استفسارات (Leads)، نتلقّى من Meta التفاصيل التي عبّأها صاحب الاستفسار في النموذج (الاسم، الهاتف، البريد الإلكتروني وحقول إضافية حدّدتِها في النموذج)، مع معرّفات النموذج والإعلان. لا نصل إلى ملف فيسبوك الخاص بصاحب الاستفسار أبعد ممّا عُبّئ في النموذج.
          </Ar>
          <Ar l={lang}>
            كما تُجمع معلومات تقنية أساسية (سجلّات الخادم) لازمة للتشغيل وللأمان.
          </Ar>
        </Section>

        <Section l={lang} heHeading="הערות בריאות — מידע רגיש" arHeading="الملاحظات الصحية: معلومات حسّاسة" enHeading="Health Notes — Sensitive Data">
          <He l={lang}>
            אלרגיות, מצב רפואי והצהרות בריאות הם מידע רגיש. הם נשמרים אך ורק כדי
            שתוכלי לתת טיפול בטוח, מוצגים רק לך בתוך כרטיס הלקוחה, ולעולם אינם
            נשלחים בהודעות, אינם משמשים לשיווק, ואינם משותפים עם אף גורם — למעט
            ספקי האחסון המאובטחים שמפעילים את המערכת. סריקת עור (כשהעסק מפעיל
            אותה): תמונת פנים שהלקוחה מצלמת בעצמה, אחרי שאישרה, נשלחת לניתוח AI
            אצל Anthropic, והדוח שמתקבל נשלח אליה בוואטסאפ ונשמר ביומן ההודעות
            של העסק.
          </He>
          <En l={lang}>
            Allergies, medical conditions and health declarations are sensitive
            data. They are stored solely so you can treat safely, are shown only to
            you inside the client&apos;s card, and are never sent in messages, never
            used for marketing, and never shared with anyone — except the secure
            hosting providers that run the system. Skin scan (when the business
            turns it on): a face photo the client takes herself, after she
            consents, is sent for AI analysis to Anthropic, and the resulting
            report is sent to her on WhatsApp and kept in the business&apos;s
            message log.
          </En>
          <Ar l={lang}>
            الحساسية، الحالة الطبية والتصريحات الصحية هي معلومات حسّاسة. تُحفظ فقط لكي تتمكّني من تقديم علاج آمن، وتُعرض لكِ فقط داخل بطاقة الزبونة، ولا تُرسَل أبدًا في الرسائل، ولا تُستخدم للتسويق، ولا تُشارَك مع أي جهة، باستثناء مزوّدي الاستضافة الآمنين الذين يشغّلون النظام. فحص البشرة (عندما تفعّله المصلحة): صورة وجه تلتقطها الزبونة بنفسها، بعد أن توافق، تُرسَل لتحليل بالذكاء الاصطناعي لدى Anthropic، والتقرير الناتج يُرسَل إليها عبر الواتساب ويُحفظ في سجلّ رسائل المصلحة.
          </Ar>
        </Section>

        <Section l={lang} heHeading="איך אנחנו משתמשים במידע" arHeading="كيف نستخدم المعلومات" enHeading="How We Use Information">
          <He l={lang}>
            אנו משתמשים במידע כדי לספק ולתפעל את השירות: ניהול היומן והלקוחות שלך,
            שליחת תזכורות ואישורי תור בשמך דרך WhatsApp, קליטת לידים מקמפיינים,
            והפקת תוכן ותובנות בעזרת בינה מלאכותית (למשל דירוג לידים וניסוח
            הודעות). מידע שנשלח לעיבוד AI נשלח לספק המודל לצורך המענה בלבד ואינו
            משמש לאימון מודלים. איננו מוכרים את המידע שלך או של לקוחותיך לאף אחד.
          </He>
          <En l={lang}>
            We use the information to provide and operate the Service: managing your
            calendar and clients, sending reminders and confirmations on your behalf
            via WhatsApp, receiving leads from campaigns, and generating content and
            insights with AI (e.g. lead scoring and message drafting). Data sent for
            AI processing goes to the model provider solely to produce the response
            and is not used for model training. We do not sell your data or your
            clients&apos; data to anyone.
          </En>
          <Ar l={lang}>
            نستخدم المعلومات لتقديم الخدمة وتشغيلها: إدارة جدول المواعيد والزبائن الخاص بك، إرسال تذكيرات وتأكيدات مواعيد باسمك عبر WhatsApp، استقبال الاستفسارات من الحملات، وإنتاج محتوى ورؤى بمساعدة الذكاء الاصطناعي (مثل تقييم الاستفسارات وصياغة الرسائل). المعلومات التي تُرسَل لمعالجة بالذكاء الاصطناعي تُرسَل لمزوّد النموذج لغرض الردّ فقط ولا تُستخدم لتدريب النماذج. لا نبيع معلوماتك أو معلومات زبائنك لأي أحد.
          </Ar>
        </Section>

        {/* Shown only while Kalmea's own Meta Pixel is on (NEXT_PUBLIC_META_PIXEL_ID, lib/metaPixel.ts): never copy for something that is off. */}
        {metaPixelId() && (
          <Section l={lang} heHeading="מדידת מודעות באתר של קלמיה" arHeading="قياس الإعلانات في موقع Kalmea" enHeading="Ad Measurement on the Kalmea Site">
            <He l={lang}>
              אתר השיווק של קלמיה (עמוד הבית, עמוד ההרשמה, מחשבון הכסף ועמודי הרכישה של ספר הפרוטוקולים בלבד, לא דפי ההזמנה של העסקים)
              משתמש ב-Meta Pixel כדי למדוד אילו מודעות מביאות הרשמות, פניות ורכישות. ברכישת הספר נשלחים רק העובדה שהייתה רכישה, הסכום והמטבע.
              לא נשלחים למטא שם, טלפון, אימייל או כל פרט אישי אחר,
              ודפי ההזמנה, התשלום והטפסים של העסקים ושל הלקוחות שלהם לא נמדדים בכלל.
              {adConsentBarEnabled()
                ? <>הפיקסל נטען רק אחרי אישור בהודעה שבתחתית העמוד, ואפשר לחזור בך בכל רגע: <AdConsentReset /></>
                : <>הפיקסל פועל בעמודים האלה ושומר עוגייה אחת של מטא בדפדפן. אפשר להפסיק את המדידה בכל רגע: <AdConsentReset /></>}
            </He>
            <En l={lang}>
              The Kalmea marketing site (the home page, the signup page, the money calculator and the protocol book&apos;s purchase pages
              only, not the businesses&apos; booking pages) uses Meta Pixel to measure which ads bring signups, enquiries and purchases.
              For a book purchase only the fact of the purchase, its amount and currency are sent. No name, phone, email or other personal
              details are sent to Meta, and the businesses&apos; booking, payment and form pages, and their clients,
              are never measured. {adConsentBarEnabled()
                ? <>The pixel loads only after you accept the notice at the bottom of the page, and you can withdraw that at any time</>
                : <>The pixel runs on these pages and keeps one Meta cookie in your browser. You can stop the measurement at any time</>}{lang === "en" ? <>: <AdConsentReset lang="en" /></> : " with the link above."}
            </En>
            <Ar l={lang}>
            موقع التسويق الخاص بـ Kalmea (الصفحة الرئيسية وصفحة التسجيل وحاسبة المال وصفحات شراء كتاب البروتوكولات فقط، وليس صفحات الحجز الخاصة بالمصالح) يستخدم Meta Pixel لقياس أيّ الإعلانات تجلب تسجيلات واستفسارات ومشتريات. عند شراء الكتاب يُرسَل فقط أنه تمّ شراء، والمبلغ والعملة. لا يُرسَل إلى Meta اسم أو هاتف أو بريد إلكتروني أو أي تفصيل شخصي آخر، وصفحات الحجز والدفع والنماذج الخاصة بالمصالح وبزبائنها لا تُقاس إطلاقًا. {adConsentBarEnabled() ? <>يُحمَّل البكسل فقط بعد الموافقة في الإشعار أسفل الصفحة، ويمكنك التراجع في أي لحظة: </> : <>يعمل البكسل في هذه الصفحات ويحفظ ملف تعريف ارتباط واحدًا من Meta في المتصفّح. يمكنك إيقاف القياس في أي لحظة: </>}<AdConsentReset lang="ar" />
          </Ar>
        </Section>
        )}

        {/* Kalmea's own lead ads (Meta Instant Forms) link here; shown with the pixel section, while Kalmea advertises on Meta. */}
        {metaPixelId() && (
          <Section l={lang} heHeading="טופס פרטים במודעות של קלמיה" arHeading="نموذج التفاصيل في إعلانات Kalmea" enHeading="The Details Form in Kalmea's Ads">
            <He l={lang}>
              מי שמשאירה פרטים בטופס בתוך מודעה של קלמיה בפייסבוק או באינסטגרם מוסרת לנו שם מלא, מספר טלפון ומה מעניין אותה.
              נשתמש בפרטים רק כדי לחזור אלייך בעניין קלמיה וספר הפרוטוקולים, לא נעביר אותם לאף אחד, ואפשר לבקש בכל רגע שנמחק אותם.
            </He>
            <En l={lang}>
              If you leave your details in the form inside a Kalmea ad on Facebook or Instagram, you give us your full name, phone
              number and what you are interested in. We use them only to get back to you about Kalmea and the protocol book, we do
              not pass them to anyone, and you can ask us to delete them at any time.
            </En>
            <Ar l={lang}>
              إذا تركتِ تفاصيلك في النموذج داخل إعلان لـ Kalmea على فيسبوك أو إنستغرام، فأنتِ تعطينا اسمك الكامل ورقم هاتفك وما يهمّك. نستخدم هذه التفاصيل فقط للتواصل معك بخصوص Kalmea وكتاب البروتوكولات، لا ننقلها لأي أحد، ويمكنك أن تطلبي حذفها في أي لحظة.
            </Ar>
          </Section>
        )}

        <Section l={lang} heHeading="אבטחת מידע" arHeading="أمن المعلومات" enHeading="Data Security">
          <He l={lang}>
            אנו נוקטים באמצעים סבירים להגנה על המידע, כולל הצפנה ובקרת גישה מבוססת
            הרשאות, כך שכל משתמש ניגש רק למידע שלו. עם זאת, אף מערכת אינה מאובטחת
            ב-100%.
          </He>
          <En l={lang}>
            We take reasonable measures to protect the information, including
            encryption and permission-based access control, so each user accesses
            only their own data. However, no system is 100% secure.
          </En>
          <Ar l={lang}>
            نتّخذ إجراءات معقولة لحماية المعلومات، بما في ذلك التشفير والتحكّم في الوصول بحسب الصلاحيات، بحيث يصل كل مستخدم إلى معلوماته فقط. ومع ذلك، لا يوجد نظام محميّ بنسبة 100%.
          </Ar>
        </Section>

        <Section l={lang} heHeading="מי רואה את המידע" arHeading="من يرى المعلومات" enHeading="Who Sees the Data">
          <He l={lang}>
            כל עסק במערכת מבודד: את רואה רק את הלקוחות, התורים והלידים של העסק שלך,
            והבידוד נאכף ברמת בסיס הנתונים. אנו נעזרים בספקי משנה לתפעול: אחסון
            ובסיס נתונים (Supabase), אירוח (Vercel), שליחת הודעות WhatsApp
            (Green API), הפקת קבלות וחשבוניות (Morning, רק כשהעסק מחבר את חשבון
            המורנינג שלו והמסמכים מונפקים בחשבון שלו), סליקת תשלומים (Grow, רק כשהעסק מחבר אותה), קבלת לידים (Meta), עיבוד AI (Anthropic), יצירת תמונות (OpenAI) וניטור שגיאות (Sentry). כל ספק מקבל רק את
            המידע הדרוש לתפקידו. מעבר לכך נשתף מידע רק על פי דרישת חוק.
          </He>
          <En l={lang}>
            Every business in the system is isolated: you see only your own clients,
            appointments and leads, enforced at the database level. We use
            sub-processors for operations: storage and database (Supabase), hosting
            (Vercel), WhatsApp messaging (Green API), receipt and invoice issuing (Morning, only when the business connects its own Morning account; documents are issued in that account), card payments (Grow, only when the business connects it), lead delivery (Meta), AI
            processing (Anthropic), image generation (OpenAI) and error monitoring (Sentry). Each provider receives only what its role
            requires. Beyond that, we share data only when required by law.
          </En>
          <Ar l={lang}>
            كل مصلحة في النظام معزولة: ترين فقط الزبائن والمواعيد والاستفسارات الخاصة بمصلحتك، ويُفرض هذا العزل على مستوى قاعدة البيانات. نستعين بمزوّدين فرعيين للتشغيل: التخزين وقاعدة البيانات (Supabase)، الاستضافة (Vercel)، إرسال رسائل WhatsApp (Green API)، إصدار الإيصالات والفواتير (Morning، فقط عندما تربط المصلحة حساب Morning الخاص بها وتُصدَر المستندات في حسابها)، مقاصّة المدفوعات (Grow، فقط عندما تربطها المصلحة)، استقبال الاستفسارات (Meta)، معالجة الذكاء الاصطناعي (Anthropic)، إنشاء الصور (OpenAI) ومراقبة الأخطاء (Sentry). كل مزوّد يتلقّى فقط المعلومات اللازمة لدوره. وفيما عدا ذلك، لن نشارك المعلومات إلا بموجب القانون.
          </Ar>
        </Section>

        {/* 2026-11-16 audit: where the data physically is. The database is AWS ap-southeast-1 (Singapore), the functions run in Vercel
            iad1 (US East; sin1 until 2026-11-18, which Grow refuses); the AI, image, error-monitoring and Meta services are run from abroad, mostly the United States. */}
        <Section l={lang} id="abroad" heHeading="העברת מידע מחוץ לישראל" arHeading="نقل المعلومات خارج إسرائيل" enHeading="Transfer of Data Outside Israel">
          <He l={lang}>
            המידע במערכת נשמר ומעובד בשרתים מחוץ לישראל:
            בסיס הנתונים נמצא בסינגפור, השרתים שמריצים את המערכת נמצאים בארצות הברית, וחלק מספקי המשנה שלמעלה (עיבוד AI,
            יצירת תמונות, ניטור שגיאות ו-Meta) פועלים משרתים בחו&quot;ל, בעיקר
            בארצות הברית. אנו בוחרים ספקים שמחויבים לאבטחת המידע ולשימוש בו רק לצורך
            השירות שהם נותנים לנו, ומעבירים לכל אחד רק את מה שדרוש לתפקידו. השימוש
            במערכת כולל הסכמה להעברה הזו, בהתאם לתקנות הגנת הפרטיות (העברת מידע אל
            מאגרי מידע שמחוץ לגבולות המדינה), התשס&quot;א-2001.
          </He>
          <En l={lang}>
            Data in the system is stored and processed on servers outside Israel: the
            database is in Singapore, the servers that run the system are in the United
            States, and some of
            the sub-processors above (AI processing, image generation, error monitoring
            and Meta) operate from servers abroad, mainly in the United States. We
            choose providers that are committed to securing the data and to using it
            only for the service they give us, and each receives only what its role
            requires. Using the system includes consent to this transfer, under the
            Privacy Protection (Transfer of Data to Databases Abroad) Regulations, 2001.
          </En>
          <Ar l={lang}>
            تُحفظ المعلومات في النظام وتُعالَج في خوادم خارج إسرائيل: قاعدة البيانات موجودة في سنغافورة، والخوادم التي تشغّل النظام موجودة في الولايات المتحدة، وبعض المزوّدين الفرعيين المذكورين أعلاه (معالجة الذكاء الاصطناعي، إنشاء الصور، مراقبة الأخطاء وMeta) يعملون من خوادم في الخارج، معظمها في الولايات المتحدة. نختار مزوّدين ملتزمين بأمن المعلومات وباستخدامها فقط لغرض الخدمة التي يقدّمونها لنا، وننقل لكل واحد منهم فقط ما يلزم لدوره. استخدام النظام يتضمّن الموافقة على هذا النقل، وفقًا لأنظمة حماية الخصوصية (نقل معلومات إلى قواعد بيانات خارج حدود الدولة)، 5761-2001.
          </Ar>
        </Section>

        <Section l={lang} heHeading="כמה זמן נשמר המידע" arHeading="مدّة حفظ المعلومات" enHeading="Data Retention">
          <He l={lang}>
            המידע נשמר כל עוד החשבון שלך קיים, כדי שההיסטוריה העסקית שלך תישאר
            זמינה לך. כשתקופת הניסיון מסתיימת בלי תשלום או כשהמנוי מושהה, המערכת
            נסגרת אבל שום דבר לא נמחק: הכול חוזר כשממשיכים, ואפשר להוריד את הנתונים
            גם בזמן שהמערכת סגורה. מחיקת חשבון נעשית לפי בקשה (ראי &quot;מחיקת מידע&quot;
            למטה) ומבוצעת תוך 30 יום. עותקי גיבוי נמחקים במחזור הגיבוי הרגיל, תוך
            שבועות ספורים. רשומות שאנו מחויבים לשמור על פי דין, כמו תיעוד התשלומים
            שלך לקלמיה, נשמרות 7 שנים. מסמכי מס רשמיים שהעסק מפיק דרך Morning נשמרים
            גם בחשבון ה-Morning של העסק, ונשארים שם גם אם החשבון בקלמיה נמחק.
          </He>
          <En l={lang}>
            Data is kept while your account exists, so your business history remains
            available to you. When a trial ends without payment or a plan is paused,
            the system closes but nothing is deleted: everything returns when you
            continue, and you can download your data while it is closed. Account
            deletion is done on request (see &quot;Data Deletion&quot; below) and is completed
            within 30 days. Backup copies are deleted in the normal backup cycle,
            within a few weeks. Records we must keep by law, such as your payments to
            Kalmea, are kept for 7 years. Official tax documents a business issues through
            Morning are also kept in that business&apos;s own Morning account, and stay there
            even if the Kalmea account is deleted.
          </En>
          <Ar l={lang}>
            تُحفظ المعلومات طالما حسابك موجود، لكي يبقى التاريخ التجاري لمصلحتك متاحًا لكِ. عندما تنتهي فترة التجربة بدون دفع أو عندما يُعلَّق الاشتراك، يُغلَق النظام لكن لا يُحذف أي شيء: كل شيء يعود عند المتابعة، ويمكن تنزيل البيانات حتى عندما يكون النظام مغلقًا. يتمّ حذف الحساب بناءً على طلب (انظري &quot;حذف المعلومات&quot; أدناه) ويُنفَّذ خلال 30 يومًا. تُحذف النسخ الاحتياطية في دورة النسخ الاحتياطي العادية، خلال أسابيع قليلة. السجلّات التي نحن ملزمون بحفظها بموجب القانون، مثل توثيق مدفوعاتك لـ Kalmea، تُحفظ 7 سنوات. المستندات الضريبية الرسمية التي تُصدرها المصلحة عبر Morning تُحفظ أيضًا في حساب Morning الخاص بالمصلحة، وتبقى هناك حتى لو حُذف الحساب في Kalmea.
          </Ar>
        </Section>

        <Section l={lang}
          id="data-deletion"
          heHeading="מחיקת מידע" arHeading="حذف المعلومات"
          enHeading="Data Deletion"
        >
          <He l={lang}>
            <strong>בעלת עסק</strong> יכולה לבקש מחיקה מלאה של החשבון וכל הנתונים —
            שלחי בקשה מהאימייל שאיתו נרשמת אל <Email />{" "}עם הנושא &quot;מחיקת
            חשבון&quot;. המחיקה תבוצע ותאושר בחזרה תוך 30 יום.
          </He>
          <He l={lang}>
            <strong>לקוחה של עסק</strong> (כולל מי שהשאירה פרטים בטופס לידים
            בפייסבוק) יכולה לפנות ישירות לעסק שבו טופלה, או אלינו ב-<Email />, ואנו
            נמחק את פרטיה מהמערכת תוך 30 יום. ציינו את שם העסק ואת מספר הטלפון
            שאיתו נרשמתם, כדי שנוכל לאתר את הרשומה.
          </He>
          <En l={lang}>
            A business owner can request full deletion of the account and all its
            data — email <Email />{" "}from your registration address with the subject
            &quot;Account deletion&quot;. Deletion is completed and confirmed within
            30 days. A client of a business (including anyone who submitted a
            Facebook lead form) can contact the business directly, or us at{" "}
            <Email />, and we will delete their details within 30 days. Include the
            business name and the phone number you signed up with so we can locate
            the record.
          </En>
          <Ar l={lang}>
            <strong>صاحبة المصلحة</strong> يمكنها طلب حذف كامل للحساب ولجميع البيانات: أرسلي طلبًا من البريد الإلكتروني الذي سجّلتِ به إلى <Email />{" "}بعنوان &quot;حذف الحساب&quot;. يُنفَّذ الحذف ويُؤكَّد لكِ خلال 30 يومًا.
          </Ar>
          <Ar l={lang}>
            <strong>زبونة لدى مصلحة</strong> (بما في ذلك من تركت تفاصيلها في نموذج استفسارات في فيسبوك) يمكنها التوجّه مباشرة إلى المصلحة التي عولجت فيها، أو إلينا عبر <Email />، وسنحذف تفاصيلها من النظام خلال 30 يومًا. يُرجى ذكر اسم المصلحة ورقم الهاتف الذي سُجّلتم به، لكي نتمكّن من العثور على السجلّ.
          </Ar>
        </Section>

        <Section l={lang} heHeading="זכויות המשתמש" arHeading="حقوق المستخدم" enHeading="User Rights">
          <He l={lang}>
            יש לך זכות לגשת למידע שלך, לתקנו, או לבקש את מחיקתו, בהתאם לחוק הגנת
            הפרטיות, התשמ&quot;א-1981. לפניות: <Email /> או בוואטסאפ <SupportWhatsApp />.
            אם לא קיבלת מענה, או שנראה לך שהמידע שלך לא טופל כדין, אפשר להגיש תלונה
            לרשות להגנת הפרטיות במשרד המשפטים.
          </He>
          <En l={lang}>
            You have the right to access, correct, or request deletion of your data,
            under the Privacy Protection Law, 5741-1981. Contact: <Email /> or <SupportWhatsApp l={lang} />. If you did
            not get an answer, or you believe your data was not handled lawfully, you
            may file a complaint with the Privacy Protection Authority at Israel&apos;s
            Ministry of Justice.
          </En>
          <Ar l={lang}>
            يحقّ لكِ الوصول إلى معلوماتك، وتصحيحها، أو طلب حذفها، وفقًا لقانون حماية الخصوصية، 5741-1981. للتواصل: <Email /> أو عبر الواتساب <SupportWhatsApp l="ar" />. إذا لم تتلقّي ردًّا، أو بدا لكِ أنّ معلوماتك لم تُعالَج وفق القانون، يمكنك تقديم شكوى إلى سلطة حماية الخصوصية في وزارة القضاء.
          </Ar>
        </Section>

        <Section l={lang} id="governing-language" heHeading="הנוסח הקובע" arHeading="النسخة المعتمدة" enHeading="Governing Language">
          <He l={lang}>
            מדיניות זו מתפרסמת בעברית, בערבית ובאנגלית. אם יש סתירה או אי-התאמה בין הנוסחים, הנוסח העברי הוא הקובע.
          </He>
          <En l={lang}>
            This policy is published in Hebrew, Arabic and English. If the versions conflict or differ, the Hebrew version prevails.
          </En>
          <Ar l={lang}>
            تُنشر هذه السياسة بالعبرية والعربية والإنجليزية. في حال وجود تعارض أو اختلاف بين النسخ، تكون النسخة العبرية هي المعتمدة.
          </Ar>
        </Section>

        <Section l={lang} heHeading="יצירת קשר" arHeading="التواصل" enHeading="Contact">
          <Any>
            <Email />
          </Any>
        </Section>

        <footer style={footerStyle}>
          {lang === "ar" ? "آخر تحديث: نوفمبر 2026" : lang === "en" ? "Last updated: November 2026" : "עודכן לאחרונה: נובמבר 2026 / Last updated: November 2026"}
        </footer>
        <PublicFooterLinks style={{ padding: "6px 0 0" }} lang={lang} />
        <KalmeaLegalFooter style={{ marginTop: 8 }} lang={lang} />
      </article>
    </div>
  );
}

// === Sub-components ===
function Section({
  id,
  l,
  heHeading,
  enHeading,
  arHeading,
  children,
}: {
  id?: string;
  l: Lang;
  heHeading: string;
  enHeading: string;
  arHeading: string;
  children: ReactNode;
}) {
  return (
    <section id={id} style={sectionStyle}>
      <h2 style={h2Style}>{l === "ar" ? arHeading : l === "en" ? enHeading : heHeading}</h2>
      {l === "he" && <p style={enHeadingStyle} dir="ltr">{enHeading}</p>}
      {children}
    </section>
  );
}

function He({ l, children }: { l: Lang; children: ReactNode }) {
  return l === "he" ? <p style={heBodyStyle}>{children}</p> : null;
}

function En({ l, children }: { l: Lang; children: ReactNode }) {
  if (l === "ar") return null;
  return <p style={l === "en" ? enOnlyBodyStyle : enBodyStyle} dir="ltr">{children}</p>;
}

function Ar({ l, children }: { l: Lang; children: ReactNode }) {
  return l === "ar" ? <p style={heBodyStyle}>{children}</p> : null;
}

/** Lines that read the same in every language (email, WhatsApp, the business line). */
function Any({ children }: { children: ReactNode }) {
  return <p style={heBodyStyle}>{children}</p>;
}

function Email() {
  return (
    <a href={`mailto:${CONTACT_EMAIL}`} style={emailStyle} dir="ltr">
      {CONTACT_EMAIL}
    </a>
  );
}

/** Kalmea support is WhatsApp only (no calls): a wa.me link, never tel:. The opening line is in the page's language. */
const WA_HELLO: Record<Lang, string> = { he: "היי, יש לי שאלה על קלמיה", ar: "مرحبا، عندي سؤال عن Kalmea", en: "Hi, I have a question about Kalmea" };
function SupportWhatsApp({ l = "he" }: { l?: Lang }) {
  return (
    <a href={supportWhatsAppUrl(WA_HELLO[l]) || undefined} target="_blank" rel="noopener noreferrer" style={emailStyle} dir="ltr" data-testid="support-whatsapp">
      WhatsApp {KALMEA_SUPPORT_WHATSAPP_DISPLAY}
    </a>
  );
}

// === Styles (quiet-luxury, warm neutrals, serif headings) ===
const pageStyle: CSSProperties = {
  minHeight: "100dvh",
  background: BRAND_WASH_SOFT,
  padding: "48px 18px",
  display: "flex",
  justifyContent: "center",
  fontFamily: "var(--font-heebo), 'Heebo', 'Assistant', sans-serif",
  color: DEEP,
};

const cardStyle: CSSProperties = {
  width: "100%",
  maxWidth: 760,
  background: SURFACE,
  borderRadius:"var(--r-lg)",
  padding: "44px 40px",
  border: `1px solid ${ACCENT_LINE}`,
  boxShadow:"var(--shadow-accent)",
};

const brandStyle: CSSProperties = {
  fontSize:"var(--t-xs)",
  fontWeight: 600,
  letterSpacing: 2,
  color: MUTED,
  marginBottom: 10,
};

const titleStyle: CSSProperties = {
  fontFamily: "var(--font-cormorant), 'Cormorant Garamond', serif",
  fontSize:"var(--t-hero)",
  fontWeight: 600,
  color: DEEP,
  lineHeight: 1.2,
  marginBottom: 4,
};

const enSubtitleStyle: CSSProperties = {
  fontFamily: "var(--font-cormorant), 'Cormorant Garamond', serif",
  fontSize:"var(--t-lg)",
  color: MUTED,
  letterSpacing: 0.5,
};

const sectionStyle: CSSProperties = {
  paddingTop: 24,
  marginTop: 24,
  borderTop: `1px solid ${ACCENT_LINE}`,
};

const h2Style: CSSProperties = {
  fontFamily: "var(--font-cormorant), 'Cormorant Garamond', serif",
  fontSize:"var(--t-2xl)",
  fontWeight: 600,
  color: DEEP,
  marginBottom: 2,
};

const enHeadingStyle: CSSProperties = {
  fontSize:"var(--t-sm)",
  fontWeight: 600,
  letterSpacing: 0.8,
  textTransform: "uppercase",
  color: MUTED,
  marginBottom: 12,
};

const heBodyStyle: CSSProperties = {
  fontSize:"var(--t-md)",
  lineHeight: 1.9,
  color: DEEP,
  marginBottom: 10,
};

// English on its own page: the body colour, not the muted "translation underneath" grey.
const enOnlyBodyStyle: CSSProperties = {
  fontSize: "var(--t-md)",
  lineHeight: 1.85,
  color: DEEP,
  marginBottom: 10,
};

const enBodyStyle: CSSProperties = {
  fontSize:"var(--t-md)",
  lineHeight: 1.85,
  color: MUTED,
  textAlign: "left",
};

const emailStyle: CSSProperties = {
  color: ACCENT,
  fontWeight: 600,
  textDecoration: "none",
  display: "inline-block",
};

const footerStyle: CSSProperties = {
  marginTop: 34,
  paddingTop: 20,
  borderTop: `1px solid ${ACCENT_LINE}`,
  fontSize:"var(--t-sm)",
  color: MUTED,
  textAlign: "center",
};
