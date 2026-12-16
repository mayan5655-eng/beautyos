// app/terms/TermsDoc.tsx
// The document itself, shared by /terms (Hebrew + English), /terms/en and /terms/ar. Moved here from page.tsx on
// 2026-12-16; the Hebrew page renders exactly as before.
// Public Terms of Service page — no auth required (single top-level segment is
// treated as public by lib/supabase/middleware.ts). Server component: no
// session/tenant access, so Facebook reviewers and anyone can view it.

import type { CSSProperties, ReactNode } from "react";
import PublicFooterLinks from "../PublicFooterLinks";
import { dirOf, type Lang } from "@/lib/i18n/core";
import { sitePath } from "@/lib/i18n/siteTr";
import { supportWhatsAppUrl, KALMEA_SUPPORT_WHATSAPP_DISPLAY } from "@/lib/support";
import KalmeaLegalFooter from "../KalmeaLegalFooter";
import { footerBusinessLine } from "@/lib/kalmeaBusiness";
import { PLAN_PRICES, priceHe, annualPlanEnabled, annualPriceOf, ANNUAL_MONTHS_PAID } from "@/lib/pricing";
import { referralsEnabled, REFERRAL_HOLD_DAYS } from "@/lib/referral";

// Legal pages are Kalmea documents, not a tenant's: brand tier, never --pc-*.
import { ACCENT, DEEP, SURFACE, MUTED, ACCENT_LINE, DEEP_SHADOW, BRAND_WASH_SOFT } from '@/lib/brand';


const CONTACT_EMAIL = "kalmea.app@gmail.com";

// lang: "he" is the page as it always was (Hebrew with the English under each section). "en" shows only the English, left to
// right; "ar" only the Arabic, translated from the Hebrew. Owner, 2026-12-16: same legal meaning in all three.
export default function TermsDoc({ lang = "he" }: { lang?: Lang }) {
  const privacyHref = sitePath("/privacy", lang);
  return (
    <div dir={dirOf(lang)} lang={lang} style={pageStyle}>
      <article style={cardStyle}>
        <header style={{ marginBottom: 10 }}>
          <p style={brandStyle}>Kalmea</p>
          <h1 style={titleStyle}>{lang === "ar" ? "شروط الاستخدام" : lang === "en" ? "Terms of Service" : "תנאי שימוש"}</h1>
          {lang === "he" && <p style={enSubtitleStyle} dir="ltr">Terms of Service</p>}
        </header>

        <Section l={lang} heHeading="כללי" arHeading="عام" enHeading="General">
          <He l={lang}>השימוש בקלמיה כפוף לתנאים אלה. השימוש בשירות מהווה הסכמה להם.</He>
          <En l={lang}>
            Use of Kalmea is subject to these terms. Using the Service constitutes
            agreement to them.
          </En>
          <Ar l={lang}>
            استخدام Kalmea خاضع لهذه الشروط. استخدام الخدمة يُعدّ موافقة عليها.
          </Ar>
        </Section>

        <Section l={lang} heHeading="השימוש בשירות" arHeading="استخدام الخدمة" enHeading="Use of Service">
          <He l={lang}>
            השירות מיועד לניהול עסק קוסמטי. את אחראית לנכונות המידע שאת מזינה ולשימוש
            חוקי בשירות, כולל קבלת הסכמת לקוחותיך להעלאת תמונות ומידע.
          </He>
          <En l={lang}>
            The Service is intended for managing a cosmetics business. You are
            responsible for the accuracy of the information you enter and for lawful
            use, including obtaining your clients&apos; consent to upload photos and
            information.
          </En>
          <Ar l={lang}>
            الخدمة مخصّصة لإدارة مصلحة تجميل. أنتِ مسؤولة عن صحّة المعلومات التي تُدخلينها وعن الاستخدام القانوني للخدمة، بما في ذلك الحصول على موافقة زبائنك على رفع الصور والمعلومات.
          </Ar>
        </Section>

        <Section l={lang} heHeading="מידע על לקוחותיך" arHeading="معلومات زبائنك" enHeading="Your Clients' Data">
          <He l={lang}>
            המידע על לקוחותיך — כולל הערות בריאות, אלרגיות ותמונות — מוזן על ידך
            ובאחריותך. את בעלת המידע; אנו מעבדים אותו עבורך בלבד, בהתאם{" "}
            <a href={privacyHref} style={{ color: "inherit" }}>למדיניות הפרטיות</a>.
            באחריותך ליידע את לקוחותיך שפרטיהם נשמרים במערכת ולקבל את הסכמתם ככל
            שנדרש, בפרט למידע בריאותי ולתמונות.
          </He>
          <En l={lang}>
            Your clients&apos; data — including health notes, allergies and photos —
            is entered by you and under your responsibility. You own it; we process
            it solely for you, per the <a href={privacyHref} style={{ color: "inherit" }}>Privacy
            Policy</a>. It is your responsibility to inform your clients that their
            details are stored in the system and to obtain consent where required,
            particularly for health information and photos.
          </En>
          <Ar l={lang}>
            المعلومات عن زبائنك، بما فيها الملاحظات الصحية والحساسية والصور، تُدخَل من قِبلك وتحت مسؤوليتك. أنتِ صاحبة المعلومات؛ ونحن نعالجها من أجلك فقط، وفقًا{" "}<a href={privacyHref} style={{ color: "inherit" }}>لسياسة الخصوصية</a>. من مسؤوليتك إبلاغ زبائنك بأنّ تفاصيلهم محفوظة في النظام والحصول على موافقتهم بالقدر المطلوب، ولا سيّما للمعلومات الصحية والصور.
          </Ar>
        </Section>

        <Section l={lang} heHeading="הודעות ולידים" arHeading="الرسائل والاستفسارات (Leads)" enHeading="Messaging and Leads">
          <He l={lang}>
            הודעות שירות ב-WhatsApp (תזכורות, אישורי תור, אישורי תשלום) מוכנות
            מראש על ידי המערכת ונשלחות בלחיצה שלך, או אוטומטית בשמך כשהאפשרות הזו
            מופעלת. הודעות שיווק ומעקב (הצעות תור, חזרה ללקוחות, הודעות לפניות)
            מוכנות על ידי המערכת ונשלחות בלחיצה שלך מהוואטסאפ האישי שלך. בכל מקרה, את
            אחראית לתוכן ההודעות ולעמידה בדיני הספאם והפרטיות, כולל כיבוד בקשות
            הסרה. חיבור דף פייסבוק וקליטת לידים כפופים גם לתנאי Meta.
          </He>
          <En l={lang}>
            Service messages on WhatsApp (reminders, booking confirmations,
            payment confirmations) are prepared in advance by the system and sent
            with a tap from you, or automatically on your behalf when that option
            is turned on. Marketing and follow-up messages (open-slot offers,
            win-back messages, lead replies) are prepared by the system and sent
            with a tap from your own WhatsApp. Either way, you are responsible
            for their content and for compliance with spam and privacy laws,
            including honoring opt-out requests. Connecting a Facebook page
            and receiving leads is additionally subject to Meta&apos;s terms.
          </En>
          <Ar l={lang}>
            رسائل الخدمة عبر WhatsApp (تذكيرات، تأكيدات مواعيد، تأكيدات دفع) يُحضّرها النظام مسبقًا وتُرسَل بضغطة منكِ، أو تلقائيًا باسمك عندما يكون هذا الخيار مفعّلًا. رسائل التسويق والمتابعة (عروض المواعيد، العودة إلى الزبائن، الردّ على الاستفسارات) يُحضّرها النظام وتُرسَل بضغطة منكِ من الواتساب الشخصي الخاص بك. وفي كل الأحوال، أنتِ مسؤولة عن محتوى الرسائل وعن الالتزام بقوانين الرسائل المزعجة (السبام) والخصوصية، بما في ذلك احترام طلبات الإزالة. ربط صفحة فيسبوك واستقبال الاستفسارات يخضعان أيضًا لشروط Meta.
          </Ar>
        </Section>

        <Section l={lang} heHeading="אחריות" arHeading="المسؤولية" enHeading="Liability">
          <He l={lang}>
            השירות ניתן &quot;כפי שהוא&quot;. ככל שהדין מתיר, קלמיה ו/או מי מטעמה
            לא יהיו אחראים לנזק ישיר ו/או עקיף שייגרם כתוצאה משימוש בשירות או
            מהסתמכות עליו. את אחראית לגיבוי ולציות לחוקי המס והפרטיות החלים על עסקך.
          </He>
          <En l={lang}>
            The Service is provided &quot;as is&quot;. To the extent permitted by law,
            Kalmea and anyone on its behalf are not liable for any direct or indirect
            damage arising from use of the Service or reliance on it. You are
            responsible for backups and compliance with tax and privacy laws
            applicable to your business.
          </En>
          <Ar l={lang}>
            تُقدَّم الخدمة &quot;كما هي&quot;. بالقدر الذي يسمح به القانون، لن تكون Kalmea و/أو أيّ جهة من طرفها مسؤولة عن أيّ ضرر مباشر و/أو غير مباشر ينتج عن استخدام الخدمة أو عن الاعتماد عليها. أنتِ مسؤولة عن النسخ الاحتياطي وعن الالتزام بقوانين الضرائب والخصوصية السارية على مصلحتك.
          </Ar>
        </Section>

        <Section l={lang} heHeading="קניין רוחני" arHeading="الملكية الفكرية" enHeading="Intellectual Property">
          <He l={lang}>כל הזכויות בשירות שמורות לנו. המידע שאת מזינה נשאר בבעלותך.</He>
          <En l={lang}>
            All rights in the Service are reserved to us. The data you enter remains
            yours.
          </En>
          <Ar l={lang}>
            جميع الحقوق في الخدمة محفوظة لنا. المعلومات التي تُدخلينها تبقى ملكًا لكِ.
          </Ar>
        </Section>

        <Section l={lang} heHeading="מחיר וחודש ראשון" arHeading="السعر والشهر الأول" enHeading="Price and First Month">
          <He l={lang}>
            מחיר ההשקה הוא {priceHe(PLAN_PRICES.launch)} לחודש. החודש הראשון חינם, בלי כרטיס אשראי.
          </He>
          <En l={lang}>
            The launch price is NIS {PLAN_PRICES.launch} per month. The first month is free, with
            no credit card.
          </En>
          <Ar l={lang}>
            سعر الإطلاق هو {priceHe(PLAN_PRICES.launch)} في الشهر. الشهر الأول مجاني، بدون بطاقة ائتمان.
          </Ar>
        </Section>

        <Section l={lang} heHeading="שינוי מחיר" arHeading="تغيير السعر" enHeading="Price Changes">
          <He l={lang}>
            מחיר ההשקה עשוי להשתנות בעתיד, ובמקרה
            כזה תישלח הודעה מראש למנויות הקיימות.
          </He>
          <En l={lang}>
            The launch price may change
            in the future, in which case existing subscribers will be given
            advance notice.
          </En>
          <Ar l={lang}>
            قد يتغيّر سعر الإطلاق في المستقبل، وفي هذه الحالة يُرسَل إشعار مسبق إلى المشتركات الحاليات.
          </Ar>
        </Section>

        {/* Both only with their flags on (lib/pricing.ts, lib/referral.ts); while off the terms read exactly as before. */}
        {annualPlanEnabled() && (
          <Section l={lang} heHeading="תשלום שנתי" arHeading="الدفع السنوي" enHeading="Annual Plan">
            <He l={lang}>
              אפשר לבחור תשלום שנתי: חיוב אחד של {priceHe(annualPriceOf(PLAN_PRICES.launch))} לשנה: משלמים על {ANNUAL_MONTHS_PAID} חודשים ומקבלים 12.
              המעבר נכנס לתוקף בחידוש הבא של המנוי, בלי חיוב כפול. ביטול באמצע שנה ששולמה משאיר את המנוי פעיל עד סוף אותה שנה.
            </He>
            <En l={lang}>
              You may choose to pay yearly: one charge of NIS {annualPriceOf(PLAN_PRICES.launch)} per year: you pay for {ANNUAL_MONTHS_PAID} months and get 12. The switch takes effect at your next renewal, never as a double charge.
              Cancelling during a paid year keeps the subscription active until the end of that year.
            </En>
            <Ar l={lang}>
            يمكن اختيار الدفع السنوي: خصم واحد بقيمة {priceHe(annualPriceOf(PLAN_PRICES.launch))} في السنة: تدفعين ثمن {ANNUAL_MONTHS_PAID} أشهر وتحصلين على 12 شهرًا. يسري الانتقال عند التجديد القادم للاشتراك، بدون خصم مزدوج. الإلغاء خلال سنة مدفوعة يُبقي الاشتراك فعّالًا حتى نهاية تلك السنة.
          </Ar>
        </Section>
        )}
        {referralsEnabled() && (
          <Section l={lang} heHeading="חברה מביאה חברה" arHeading="صديقة تُحضر صديقة" enHeading="Referrals">
            <He l={lang}>
              עסק שמצטרף דרך קישור ההזמנה האישי שלך ומשלם את התשלום הראשון שלו, מזכה את שני העסקים בחודש מנוי אחד במתנה, פעם אחת לכל עסק שמצטרף.
              החודש נכנס לתוקף {REFERRAL_HOLD_DAYS} ימים אחרי התשלום, במקום החיוב הבא. תשלום שהוחזר או בוטל אינו מזכה בחודש. הזמנה של עצמך או של עסק של אותה בעלת עסק אינה מזכה.
            </He>
            <En l={lang}>
              When a business joins through your personal invite link and makes its first payment, both businesses receive one free month, once per
              joining business. The month applies {REFERRAL_HOLD_DAYS} days after that payment, in place of the next charge. A refunded or voided
              payment earns nothing, and neither does inviting yourself or another business of the same owner.
            </En>
            <Ar l={lang}>
            مصلحة تنضمّ عبر رابط الدعوة الشخصي الخاص بك وتدفع دفعتها الأولى، تمنح كلتا المصلحتين شهر اشتراك واحدًا هديةً، مرة واحدة لكل مصلحة تنضمّ. يسري الشهر بعد {REFERRAL_HOLD_DAYS} أيام من الدفع، بدلًا من الخصم التالي. الدفعة التي أُعيدت أو أُلغيت لا تمنح شهرًا. ودعوة نفسك أو دعوة مصلحة لصاحبة المصلحة نفسها لا تمنح شهرًا.
          </Ar>
        </Section>
        )}

        <Section l={lang} heHeading="ביטול" arHeading="إنهاء الاستخدام" enHeading="Termination">
          <He l={lang}>
            ניתן להפסיק את השימוש בכל עת. אנו רשאים להשעות חשבון המפר תנאים אלה.
            עם סגירת חשבון, הנתונים נמחקים תוך 30 יום כמפורט במדיניות הפרטיות.
          </He>
          <En l={lang}>
            You may stop using the Service at any time. We may suspend an account
            that violates these terms. When an account is closed, data is deleted
            within 30 days as described in the Privacy Policy.
          </En>
          <Ar l={lang}>
            يمكن التوقّف عن الاستخدام في أي وقت. يحقّ لنا تعليق حساب يخالف هذه الشروط. عند إغلاق الحساب، تُحذف البيانات خلال 30 يومًا كما هو مفصّل في سياسة الخصوصية.
          </Ar>
        </Section>

        <Section l={lang} heHeading="ביטול עסקה" arHeading="إلغاء الصفقة" enHeading="Cancelling a Purchase">
          <He l={lang}>
            ביטול עסקה יתבצע על פי חוק הגנת הצרכן, התשמ&quot;א-1981 ותקנותיו. אפשר
            לבטל את המנוי בכל עת בהגדרות, או בהודעה במייל או בוואטסאפ. ביטול נכנס
            לתוקף בסוף החודש שכבר שולם, ומאותו רגע לא יבוצעו חיובים נוספים. ביטול
            בתוך 14 ימים מיום העסקה: יוחזר הסכום ששולם, בניכוי דמי ביטול של 5%
            מהסכום או 100 ₪, הנמוך מביניהם, תוך 14 ימים מקבלת הודעת הביטול.
          </He>
          <En l={lang}>
            Cancellation is governed by the Israeli Consumer Protection Law,
            5741-1981, and its regulations. You may cancel the subscription at
            any time in Settings, or by email or WhatsApp. Cancellation takes
            effect at the end of the month already paid, and no further charges
            are made. Cancelling within 14 days of the purchase: the amount paid
            is refunded within 14 days, less a cancellation fee of 5% or NIS 100,
            whichever is lower.
          </En>
          <Ar l={lang}>
            يتمّ إلغاء الصفقة وفقًا لقانون حماية المستهلك، 5741-1981، وأنظمته. يمكن إلغاء الاشتراك في أي وقت من الإعدادات، أو برسالة عبر البريد الإلكتروني أو الواتساب. يسري الإلغاء في نهاية الشهر الذي دُفع مسبقًا، ومن تلك اللحظة لن تُنفَّذ خصومات إضافية. الإلغاء خلال 14 يومًا من يوم الصفقة: يُعاد المبلغ المدفوع، بعد خصم رسوم إلغاء بنسبة 5% من المبلغ أو 100 ₪، أيّهما أقل، خلال 14 يومًا من استلام إشعار الإلغاء.
          </Ar>
        </Section>

        <Section l={lang} heHeading="אספקת השירות" arHeading="تقديم الخدمة" enHeading="Delivery of the Service">
          <He l={lang}>
            קלמיה היא שירות דיגיטלי ואין בו משלוח פיזי. הגישה למערכת ניתנת מיד עם
            ההרשמה, באתר kalmea.app מכל טלפון או מחשב. מנוי בתשלום מופעל מיד עם
            אישור החיוב, ולכל המאוחר תוך יום עסקים אחד. קבלה על כל חיוב נשלחת
            במייל. תמיכה ניתנת בוואטסאפ ובמייל, עם מענה תוך יום עסקים אחד.
          </He>
          <En l={lang}>
            Kalmea is a digital service with no physical shipping. Access is given
            immediately on sign-up, at kalmea.app from any phone or computer. A paid
            subscription is activated as soon as the charge is approved, and at the
            latest within one business day. A receipt for every charge is sent by
            email. Support is by WhatsApp and email, answered within one business day.
          </En>
          <Ar l={lang}>
            Kalmea خدمة رقمية ولا يوجد فيها شحن مادي. يُتاح الدخول إلى النظام فور التسجيل، في موقع kalmea.app من أي هاتف أو حاسوب. يُفعَّل الاشتراك المدفوع فور الموافقة على الخصم، وفي موعد أقصاه يوم عمل واحد. يُرسَل إيصال عن كل خصم عبر البريد الإلكتروني. يُقدَّم الدعم عبر الواتساب والبريد الإلكتروني، مع ردّ خلال يوم عمل واحد.
          </Ar>
        </Section>

        <Section l={lang} heHeading="הגבלת גיל" arHeading="تقييد العمر" enHeading="Age Limit">
          <He l={lang}>
            רכישה באתר (מנוי לקלמיה, וכן תשלום לעסק דרך דף תשלום של קלמיה) מותרת
            רק למי שמלאו לו 18 שנים, ובכרטיס אשראי שהוא רשאי להשתמש בו. ההגבלה
            חלה על ביצוע רכישה באשראי ולא על עצם השימוש באתר.
          </He>
          <En l={lang}>
            Purchases on the site (a Kalmea subscription, or a payment to a business
            through a Kalmea payment page) are allowed only to persons aged 18 or
            over, with a credit card they are entitled to use. The limit applies to
            purchasing by credit card, not to using the site itself.
          </En>
          <Ar l={lang}>
            الشراء في الموقع (اشتراك في Kalmea، وكذلك الدفع لمصلحة عبر صفحة دفع تابعة لـ Kalmea) مسموح فقط لمن بلغ 18 عامًا، وببطاقة ائتمان يحقّ له استخدامها. يسري هذا التقييد على تنفيذ الشراء ببطاقة الائتمان، وليس على مجرّد استخدام الموقع.
          </Ar>
        </Section>

        <Section l={lang} heHeading="פרטיות" arHeading="الخصوصية" enHeading="Privacy">
          <He l={lang}>
            אנו משתמשים בפרטים שנמסרים באתר רק לצורך מתן השירות, החיוב ומשלוח
            הקבלות, ולא מעבירים אותם לצד שלישי מלבד הספקים הדרושים לכך. פרטי כרטיס
            האשראי מוקלדים בדף המאובטח של חברת הסליקה Grow. כשמאשרים לשמור כרטיס
            לחיובים עתידיים, נשמר במערכת שלנו מזהה מאובטח (טוקן) של הכרטיס, ולא
            מספר הכרטיס עצמו. המידע נשמר בשרתים מאובטחים, כמפורט{" "}
            <a href={privacyHref} style={{ color: "inherit" }}>במדיניות הפרטיות</a>.
          </He>
          <En l={lang}>
            We use the details given on the site only to provide the Service, to
            charge and to send receipts, and do not pass them to third parties other
            than the providers needed for that. Card details are typed on the secure page
            of the payment company Grow. When a card is saved for future charges, our
            system keeps a secure reference to it (a token), never the card number itself. Data is kept on secure servers, as described in the{" "}
            <a href={privacyHref} style={{ color: "inherit" }}>Privacy Policy</a>.
          </En>
          <Ar l={lang}>
            نستخدم التفاصيل التي تُقدَّم في الموقع فقط لغرض تقديم الخدمة، والخصم، وإرسال الإيصالات، ولا ننقلها إلى طرف ثالث باستثناء المزوّدين اللازمين لذلك. تُكتب تفاصيل بطاقة الائتمان في الصفحة الآمنة لشركة المقاصّة Grow. عند الموافقة على حفظ بطاقة لخصومات مستقبلية، يُحفظ في نظامنا معرّف آمن (توكن) للبطاقة، وليس رقم البطاقة نفسه. تُحفظ المعلومات في خوادم آمنة، كما هو مفصّل{" "}<a href={privacyHref} style={{ color: "inherit" }}>في سياسة الخصوصية</a>.
          </Ar>
        </Section>

        <Section l={lang} id="payments" heHeading="תשלום לעסק דרך קלמיה" arHeading="الدفع لمصلحة عبر Kalmea" enHeading="Paying a Business Through Kalmea">
          <He l={lang}>
            כשלקוחה משלמת לעסק דרך קישור תשלום או דף הזמנת תור של קלמיה, המוכר
            הוא העסק, וקלמיה מספקת לו את הטכנולוגיה בלבד. הסליקה מתבצעת בדף מאובטח
            של חברת Grow, והקבלה מונפקת על ידי העסק. השירות (הטיפול) ניתן על ידי
            העסק במועד התור שנקבע ובמקום העסק. ביטול וזיכוי: לפי מדיניות הביטולים
            של העסק שמוצגת לפני התשלום, ולפי חוק הגנת הצרכן, התשמ&quot;א-1981.
            תור שנקבע אונליין אפשר לבטל תוך 14 יום מהקביעה, אם הביטול נעשה לפחות
            שני ימי עבודה לפני מועד התור, ודמי הביטול במקרה כזה לא יעלו על 5% מהמחיר
            או 100 ₪, הנמוך מביניהם. טיפ שנרשם בתשלום שייך לעסק ונכלל במסמך
            התשלום שלו, והדיווח עליו לרשויות המס הוא באחריות העסק.
            שאלות על תשלום או על טיפול יש להפנות לעסק, ואפשר לפנות גם אלינו.
          </He>
          <En l={lang}>
            When a client pays a business through a Kalmea payment link or booking
            page, the seller is the business; Kalmea only provides the technology.
            Payment is processed on Grow&apos;s secure page and the receipt is issued by
            the business. The service (the treatment) is given by the business at
            the booked time and at its premises. Cancellations and refunds follow the
            business&apos;s cancellation policy shown before payment, and the Consumer
            Protection Law, 5741-1981. An appointment booked online may be cancelled
            within 14 days of booking, if the cancellation is made at least two working
            days before the appointment; the cancellation fee in that case is no more
            than 5% of the price or ILS 100, whichever is lower. A tip added to a payment
            belongs to the business and is included in its payment document; reporting
            it to the tax authorities is the business&apos;s responsibility. Questions about
            a payment or a treatment go to the business, and you may also contact us.
          </En>
          <Ar l={lang}>
            عندما تدفع زبونة لمصلحة عبر رابط دفع أو صفحة حجز موعد تابعة لـ Kalmea، يكون البائع هو المصلحة، وتوفّر لها Kalmea التكنولوجيا فقط. تتمّ المقاصّة في صفحة آمنة لشركة Grow، ويصدر الإيصال عن المصلحة. تُقدَّم الخدمة (العلاج) من قِبل المصلحة في موعد الدور المحدّد وفي مكان المصلحة. الإلغاء والاسترداد: وفقًا لسياسة الإلغاء الخاصة بالمصلحة التي تُعرض قبل الدفع، ووفقًا لقانون حماية المستهلك، 5741-1981. الموعد الذي حُجز عبر الإنترنت يمكن إلغاؤه خلال 14 يومًا من الحجز، إذا تمّ الإلغاء قبل يومَي عمل على الأقل من موعد الدور، ورسوم الإلغاء في هذه الحالة لا تتجاوز 5% من السعر أو 100 ₪، أيّهما أقل. الإكرامية (البقشيش) التي تُسجَّل في الدفع تعود للمصلحة وتُدرج في مستند الدفع الخاص بها، والإبلاغ عنها لسلطات الضرائب من مسؤولية المصلحة. الأسئلة حول دفع أو علاج تُوجَّه إلى المصلحة، ويمكن التوجّه إلينا أيضًا.
          </Ar>
        </Section>

        <Section l={lang} id="governing-language" heHeading="הנוסח הקובע" arHeading="النسخة المعتمدة" enHeading="Governing Language">
          <He l={lang}>
            תנאים אלה מתפרסמים בעברית, בערבית ובאנגלית. אם יש סתירה או אי-התאמה בין הנוסחים, הנוסח העברי הוא הקובע.
          </He>
          <En l={lang}>
            These terms are published in Hebrew, Arabic and English. If the versions conflict or differ, the Hebrew version prevails.
          </En>
          <Ar l={lang}>
            تُنشر هذه الشروط بالعبرية والعربية والإنجليزية. في حال وجود تعارض أو اختلاف بين النسخ، تكون النسخة العبرية هي المعتمدة.
          </Ar>
        </Section>

        <Section l={lang} heHeading="יצירת קשר ופרטי העסק" arHeading="التواصل وتفاصيل المصلحة" enHeading="Contact and Business Details">
          <Any>
            <Email /> · <SupportWhatsApp l={lang} />
          </Any>
          <Any>{footerBusinessLine()}</Any>
        </Section>

        <footer style={footerStyle}>
          {lang === "ar" ? "آخر تحديث: أكتوبر 2026" : lang === "en" ? "Last updated: October 2026" : "עודכן לאחרונה: אוקטובר 2026 / Last updated: October 2026"}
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
