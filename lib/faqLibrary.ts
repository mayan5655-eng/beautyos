// lib/faqLibrary.ts
//
// 50 ready questions and answers for the WhatsApp bot (owner 2026-12-13: "תכין 50 שאלות לתשובות מוכנות שהקוסמטיקאית יכולה
// להוסיף ולערוך"). She picks the ones that fit her in Settings (app/FaqLibrary.jsx); they are copied into settings.faq in her
// business language and are hers from then on to edit or delete. Nothing here reaches a client until she adds it.
//
// [Square brackets] mark a detail only she knows (her address, her payment methods). lib/botPrompt.ts leaves out any answer that
// still holds one, so the bot never sends "[כתובת מלאה]" to a client; the editor marks those rows "צריך להשלים".
// `note` is for her eyes only (shown in the library), never copied into the answer.
//
// Health questions (pregnancy, Roaccutane, injections, a reaction) are answered carefully and always end with "I will check with
// you": the bot never sends those by itself anyway (lib/botAuto.ts sensitiveMessage), they wait for her as a draft.

export type FaqLang = 'he' | 'ar' | 'en';
type QA = { q: string; a: string };
export type FaqTemplate = { id: string; cat: FaqCategory; he: QA; ar: QA; en: QA; note?: { he: string; ar: string; en: string } };
export type FaqCategory = 'booking' | 'price' | 'place' | 'before' | 'after' | 'treatments' | 'policy' | 'gifts' | 'health';

export const FAQ_CATEGORIES: { key: FaqCategory; he: string; ar: string; en: string }[] = [
  { key: 'booking', he: 'קביעת תורים', ar: 'حجز المواعيد', en: 'Booking' },
  { key: 'price', he: 'מחירים ותשלום', ar: 'الأسعار والدفع', en: 'Prices and payment' },
  { key: 'place', he: 'הגעה ומיקום', ar: 'الوصول والموقع', en: 'Getting here' },
  { key: 'before', he: 'לפני הטיפול', ar: 'قبل العلاج', en: 'Before the treatment' },
  { key: 'after', he: 'אחרי הטיפול', ar: 'بعد العلاج', en: 'After the treatment' },
  { key: 'treatments', he: 'טיפולים', ar: 'العلاجات', en: 'Treatments' },
  { key: 'policy', he: 'נהלים', ar: 'السياسات', en: 'Policies' },
  { key: 'gifts', he: 'מתנות והטבות', ar: 'هدايا وعروض', en: 'Gifts and offers' },
  { key: 'health', he: 'בריאות ובטיחות', ar: 'الصحة والأمان', en: 'Health and safety' },
];

const t = (id: string, cat: FaqCategory, he: QA, ar: QA, en: QA, note?: FaqTemplate['note']): FaqTemplate => ({ id, cat, he, ar, en, ...(note ? { note } : {}) });

export const FAQ_LIBRARY: FaqTemplate[] = [
  // ── Booking ──
  t('book-how', 'booking',
    { q: 'איך קובעים תור?', a: 'אפשר לקבוע תור בקלות בדף ההזמנה שלי: בוחרים טיפול ושעה שנוחה לך. אם לא מצאת שעה מתאימה, כתבי לי ואנסה למצוא.' },
    { q: 'كيف أحجز موعدًا؟', a: 'يمكنك الحجز بسهولة من صفحة الحجز: اختاري العلاج والوقت المناسب لك. إذا لم تجدي وقتًا مناسبًا، اكتبي لي وسأحاول أن أجد لك.' },
    { q: 'How do I book?', a: 'You can book easily on my booking page: pick a treatment and a time that suits you. If nothing fits, message me and I will try to find one.' }),
  t('book-today', 'booking',
    { q: 'אפשר לקבוע תור להיום?', a: 'אם יש שעה פנויה היום היא תופיע בדף ההזמנה. אפשר גם לכתוב לי ואבדוק.' },
    { q: 'هل يمكن الحجز لليوم؟', a: 'إذا كان هناك وقت متاح اليوم فسيظهر في صفحة الحجز. ويمكنك أيضًا أن تكتبي لي وسأتحقق.' },
    { q: 'Can I book for today?', a: 'If there is a free time today it will show on the booking page. You can also message me and I will check.' }),
  t('book-ahead', 'booking',
    { q: 'כמה זמן מראש כדאי לקבוע?', a: 'מומלץ לקבוע שבוע עד שבועיים מראש, ולפני חגים ואירועים מוקדם יותר.' },
    { q: 'كم من الوقت مسبقًا يجب أن أحجز؟', a: 'يُفضّل الحجز قبل أسبوع إلى أسبوعين، وقبل الأعياد والمناسبات بوقت أبكر.' },
    { q: 'How far ahead should I book?', a: 'One to two weeks ahead is best, and earlier before holidays and events.' }),
  t('book-friend', 'booking',
    { q: 'אפשר לקבוע תור לשתיים יחד?', a: 'בטח. כתבי לי את השמות ואת הטיפולים, ואמצא לכן שעות צמודות.' },
    { q: 'هل يمكن حجز موعد لاثنتين معًا؟', a: 'بالتأكيد. اكتبي لي الأسماء والعلاجات، وسأجد لكما أوقاتًا متتالية.' },
    { q: 'Can two of us book together?', a: 'Of course. Send me the names and treatments and I will find back to back times for you.' }),
  t('book-waitlist', 'booking',
    { q: 'יש רשימת המתנה?', a: 'כן. אם אין שעה שמתאימה לך, אפשר להירשם לרשימת ההמתנה ואעדכן אותך כשמתפנה תור.' },
    { q: 'هل توجد قائمة انتظار؟', a: 'نعم. إذا لم يكن هناك وقت يناسبك، يمكنك التسجيل في قائمة الانتظار وسأبلغك عندما يتوفر موعد.' },
    { q: 'Is there a waiting list?', a: 'Yes. If no time suits you, you can join the waiting list and I will let you know when a slot opens.' }),
  t('book-move', 'booking',
    { q: 'איך מזיזים תור?', a: 'אפשר להזיז דרך הקישור שקיבלת באישור התור, או לכתוב לי ונמצא שעה אחרת.' },
    { q: 'كيف أغيّر موعدي؟', a: 'يمكنك تغييره من الرابط الذي وصلك في تأكيد الموعد، أو اكتبي لي ونجد وقتًا آخر.' },
    { q: 'How do I move my appointment?', a: 'Use the link in your booking confirmation, or message me and we will find another time.' }),
  t('book-cancel', 'booking',
    { q: 'איך מבטלים תור?', a: 'אפשר לבטל דרך הקישור באישור התור. אשמח אם תודיעי לפחות 24 שעות מראש, כדי שאוכל לתת את התור למישהי אחרת.' },
    { q: 'كيف ألغي موعدي؟', a: 'يمكنك الإلغاء من الرابط في تأكيد الموعد. أرجو أن تبلغيني قبل 24 ساعة على الأقل، لكي أعطي الموعد لزبونة أخرى.' },
    { q: 'How do I cancel?', a: 'Use the link in your booking confirmation. Please let me know at least 24 hours ahead so I can offer the time to someone else.' },
    { he: 'אם מדיניות הביטול שלך שונה מ-24 שעות, עדכני את המספר.', ar: 'إذا كانت سياسة الإلغاء لديك مختلفة عن 24 ساعة، عدّلي الرقم.', en: 'If your cancellation window is not 24 hours, change the number.' }),
  t('book-late', 'booking',
    { q: 'אני מאחרת, מה עושים?', a: 'כתבי לי בכמה זמן את מאחרת. אם התור שאחרייך מאפשר, נעשה את הטיפול המלא, ואם לא, ייתכן שהטיפול יתקצר.' },
    { q: 'أنا متأخرة، ماذا أفعل؟', a: 'اكتبي لي كم ستتأخرين. إذا سمح الموعد الذي بعدك سنقوم بالعلاج كاملًا، وإلا فقد يكون العلاج أقصر.' },
    { q: 'I am running late, what now?', a: 'Tell me how late you will be. If the next appointment allows, you get the full treatment; if not, it may be a little shorter.' }),

  // ── Prices and payment ──
  t('price-how-much', 'price',
    { q: 'כמה עולה טיפול?', a: 'המחירים של כל הטיפולים מופיעים בדף ההזמנה. כתבי לי איזה טיפול מעניין אותך ואשלח לך את המחיר.' },
    { q: 'كم سعر العلاج؟', a: 'أسعار كل العلاجات موجودة في صفحة الحجز. اكتبي لي أي علاج يهمك وسأرسل لك السعر.' },
    { q: 'How much is a treatment?', a: 'All prices are on my booking page. Tell me which treatment interests you and I will send the price.' }),
  t('price-methods', 'price',
    { q: 'איך אפשר לשלם?', a: 'אפשר לשלם [במזומן, באשראי, בביט או בפייבוקס].' },
    { q: 'كيف يمكنني الدفع؟', a: 'يمكن الدفع [نقدًا، ببطاقة ائتمان، عبر Bit أو PayBox].' },
    { q: 'How can I pay?', a: 'You can pay [in cash, by card, with Bit or PayBox].' },
    { he: 'השאירי רק את דרכי התשלום שיש אצלך.', ar: 'أبقي فقط طرق الدفع المتوفرة لديك.', en: 'Keep only the payment methods you accept.' }),
  t('price-deposit', 'price',
    { q: 'צריך לשלם מקדמה?', a: 'כדי לשמור את התור יש מקדמה של [סכום] ₪, והיא יורדת מהמחיר של הטיפול.' },
    { q: 'هل يجب دفع عربون؟', a: 'لحجز الموعد هناك عربون بقيمة [المبلغ] ₪، ويُخصم من سعر العلاج.' },
    { q: 'Do I need to pay a deposit?', a: 'To hold the time there is a deposit of [amount] ₪, taken off the treatment price.' },
    { he: 'מתאים רק אם את גובה מקדמה.', ar: 'مناسب فقط إذا كنتِ تأخذين عربونًا.', en: 'Only if you take a deposit.' }),
  t('price-packages', 'price',
    { q: 'יש חבילות או כרטיסיות?', a: 'כן, יש חבילות לסדרת טיפולים במחיר משתלם יותר. כתבי לי איזה טיפול ואשלח פרטים.' },
    { q: 'هل توجد باقات أو بطاقات؟', a: 'نعم، هناك باقات لسلسلة علاجات بسعر أوفر. اكتبي لي أي علاج وسأرسل التفاصيل.' },
    { q: 'Do you have packages?', a: 'Yes, there are packages for a series of treatments at a better price. Tell me which treatment and I will send the details.' },
    { he: 'מתאים רק אם יש לך חבילות.', ar: 'مناسب فقط إذا كانت لديك باقات.', en: 'Only if you offer packages.' }),
  t('price-deals', 'price',
    { q: 'יש מבצעים?', a: 'מדי פעם יש מבצעים ללקוחות קבועות. מי שרשומה לעדכונים מקבלת אותם ראשונה.' },
    { q: 'هل توجد عروض؟', a: 'من حين لآخر توجد عروض للزبونات الدائمات. من تشترك في التحديثات تحصل عليها أولًا.' },
    { q: 'Do you have offers?', a: 'From time to time there are offers for regular clients. Those signed up for updates hear first.' }),
  t('price-receipt', 'price',
    { q: 'אפשר לקבל קבלה?', a: 'כן, אחרי התשלום תקבלי קבלה בוואטסאפ או במייל.' },
    { q: 'هل يمكنني الحصول على إيصال؟', a: 'نعم، بعد الدفع يصلك إيصال عبر الواتساب أو البريد الإلكتروني.' },
    { q: 'Can I get a receipt?', a: 'Yes, after payment you get a receipt by WhatsApp or email.' }),
  t('price-includes', 'price',
    { q: 'מה המחיר כולל?', a: 'המחיר כולל את כל הטיפול והחומרים, בלי תוספות מפתיעות. אם אמליץ על משהו נוסף, אגיד לך מראש ותחליטי.' },
    { q: 'ماذا يشمل السعر؟', a: 'السعر يشمل العلاج كاملًا والمواد، بدون إضافات مفاجئة. إذا أوصيت بشيء إضافي سأخبرك مسبقًا وتقررين.' },
    { q: 'What does the price include?', a: 'The whole treatment and the products, with no surprise extras. If I suggest anything more, I will tell you first and you decide.' }),

  // ── Getting here ──
  t('place-address', 'place',
    { q: 'איפה הקליניקה?', a: 'הכתובת היא [כתובת מלאה]. לפני התור אשלח לך גם מיקום.' },
    { q: 'أين العيادة؟', a: 'العنوان هو [العنوان الكامل]. قبل الموعد سأرسل لك الموقع أيضًا.' },
    { q: 'Where is the clinic?', a: 'The address is [full address]. I will also send you the location before your appointment.' }),
  t('place-parking', 'place',
    { q: 'יש חניה?', a: '[יש חניה חינם ליד הבניין].' },
    { q: 'هل يوجد موقف سيارات؟', a: '[يوجد موقف مجاني قرب المبنى].' },
    { q: 'Is there parking?', a: '[There is free parking by the building].' }),
  t('place-transit', 'place',
    { q: 'איך מגיעים בתחבורה ציבורית?', a: '[קווי האוטובוס או התחנה הקרובה].' },
    { q: 'كيف أصل بالمواصلات العامة؟', a: '[خطوط الحافلات أو أقرب محطة].' },
    { q: 'How do I get there by public transport?', a: '[Bus lines or the nearest stop].' }),
  t('place-access', 'place',
    { q: 'המקום נגיש?', a: '[קומה, מעלית או מדרגות].' },
    { q: 'هل المكان مهيأ لذوي الإعاقة؟', a: '[الطابق، مصعد أو درج].' },
    { q: 'Is the place accessible?', a: '[Floor, lift or stairs].' }),

  // ── Before ──
  t('before-bring', 'before',
    { q: 'מה להביא לטיפול?', a: 'לא צריך להביא כלום. אם את משתמשת בקביעות בתרופות או במוצרים לעור, כדאי לספר לי.' },
    { q: 'ماذا أحضر للعلاج؟', a: 'لا حاجة لإحضار شيء. إذا كنتِ تستعملين أدوية أو منتجات للبشرة بانتظام، من المهم أن تخبريني.' },
    { q: 'What should I bring?', a: 'Nothing at all. If you use any medication or skin products regularly, please tell me.' }),
  t('before-makeup', 'before',
    { q: 'להגיע עם איפור?', a: 'עדיף להגיע בלי איפור. אם אין ברירה, אסיר אותו בעדינות בתחילת הטיפול.' },
    { q: 'هل آتي بالمكياج؟', a: 'الأفضل أن تأتي بدون مكياج. إذا لم يكن ممكنًا، سأزيله بلطف في بداية العلاج.' },
    { q: 'Should I come with make up?', a: 'Better without. If you must, I will gently remove it at the start.' }),
  t('before-arrive', 'before',
    { q: 'כמה זמן לפני להגיע?', a: 'כדאי להגיע 5 דקות לפני השעה. בפעם הראשונה ממלאים הצהרת בריאות קצרה, ואפשר למלא אותה מראש מהטלפון.' },
    { q: 'كم من الوقت قبل الموعد أصل؟', a: 'يُفضّل الوصول قبل 5 دقائق. في المرة الأولى تُعبّأ استمارة صحية قصيرة، ويمكن تعبئتها مسبقًا من الهاتف.' },
    { q: 'How early should I arrive?', a: 'About 5 minutes early. The first time there is a short health form, which you can fill in on your phone beforehand.' }),
  t('before-form', 'before',
    { q: 'מה זו הצהרת הבריאות?', a: 'טופס קצר על מצב העור והבריאות, כדי שאתאים לך את הטיפול בצורה בטוחה. הוא נשאר רק אצלי.' },
    { q: 'ما هي الاستمارة الصحية؟', a: 'استمارة قصيرة عن حالة البشرة والصحة، لكي أُلائم العلاج لك بأمان. تبقى عندي فقط.' },
    { q: 'What is the health form?', a: 'A short form about your skin and health so I can tailor the treatment safely. It stays with me only.' }),
  t('before-sun', 'before',
    { q: 'אפשר לבוא לטיפול אחרי שמש או ים?', a: 'אחרי חשיפה חזקה לשמש עדיף לחכות כמה ימים. ספרי לי ואבדוק מה מתאים לך.' },
    { q: 'هل يمكن العلاج بعد الشمس أو البحر؟', a: 'بعد تعرض قوي للشمس يُفضّل الانتظار بضعة أيام. أخبريني وسأتحقق مما يناسبك.' },
    { q: 'Can I come after sun or the beach?', a: 'After strong sun it is better to wait a few days. Tell me and I will check what suits you.' }),
  t('before-retinol', 'before',
    { q: 'צריך להפסיק קרמים לפני הטיפול?', a: 'לפני חלק מהטיפולים כדאי להפסיק רטינול וחומצות כמה ימים לפני. כתבי לי איזה טיפול ואגיד לך בדיוק.' },
    { q: 'هل يجب إيقاف الكريمات قبل العلاج؟', a: 'قبل بعض العلاجات يُفضّل إيقاف الريتينول والأحماض قبل بضعة أيام. اكتبي لي أي علاج وسأخبرك بالضبط.' },
    { q: 'Should I stop my creams before?', a: 'For some treatments it is best to stop retinol and acids a few days before. Tell me which treatment and I will tell you exactly.' }),

  // ── After ──
  t('after-facial', 'after',
    { q: 'מה עושים אחרי טיפול פנים?', a: 'ב-24 השעות הראשונות עדיף בלי איפור, בלי סאונה ובלי שמש ישירה, ולמרוח קרם הגנה.' },
    { q: 'ماذا أفعل بعد علاج الوجه؟', a: 'في أول 24 ساعة يُفضّل بدون مكياج، بدون ساونا وبدون شمس مباشرة، مع وضع واقي الشمس.' },
    { q: 'What should I do after a facial?', a: 'For the first 24 hours: no make up, no sauna, no direct sun, and wear sunscreen.' }),
  t('after-redness', 'after',
    { q: 'זה בסדר שיש קצת אדמומיות?', a: 'אדמומיות קלה אחרי טיפול היא דבר רגיל, ובדרך כלל עוברת תוך כמה שעות. אם היא לא עוברת, כתבי לי ואבדוק איתך.' },
    { q: 'هل الاحمرار الخفيف طبيعي؟', a: 'الاحمرار الخفيف بعد العلاج أمر عادي، ويزول عادة خلال ساعات. إذا لم يزل، اكتبي لي وسأتابع معك.' },
    { q: 'Is a little redness normal?', a: 'Mild redness after a treatment is normal and usually fades within hours. If it does not, message me and I will check with you.' }),
  t('after-makeup', 'after',
    { q: 'מתי אפשר להתאפר?', a: 'בדרך כלל אחרי 24 שעות. אחרי טיפולים עמוקים יותר אגיד לך אישית.' },
    { q: 'متى يمكنني وضع المكياج؟', a: 'عادة بعد 24 ساعة. بعد العلاجات الأعمق سأخبرك شخصيًا.' },
    { q: 'When can I wear make up?', a: 'Usually after 24 hours. After deeper treatments I will tell you personally.' }),
  t('after-howoften', 'after',
    { q: 'כל כמה זמן כדאי לחזור?', a: 'לטיפול פנים בדרך כלל כל 4 עד 6 שבועות, לפי קצב ההתחדשות של העור. אשמח להמליץ לך אישית.' },
    { q: 'كل كم من الوقت أعود؟', a: 'لعلاج الوجه عادة كل 4 إلى 6 أسابيع، حسب تجدد البشرة. يسعدني أن أنصحك شخصيًا.' },
    { q: 'How often should I come back?', a: 'For facials usually every 4 to 6 weeks, in line with skin renewal. Happy to advise you personally.' }),
  t('after-products', 'after',
    { q: 'באילו מוצרים להשתמש בבית?', a: 'אחרי הטיפול אמליץ לך על שגרה שמתאימה לעור שלך, ואפשר גם לקנות אצלי את המוצרים.' },
    { q: 'ما المنتجات التي أستعملها في البيت؟', a: 'بعد العلاج سأوصيك بروتين يناسب بشرتك، ويمكنك أيضًا شراء المنتجات مني.' },
    { q: 'Which products should I use at home?', a: 'After the treatment I will suggest a routine for your skin, and you can buy the products from me.' }),
  t('after-lasts', 'after',
    { q: 'כמה זמן מחזיקה התוצאה?', a: 'זה תלוי בטיפול: [למשל ריסים כ-3 עד 4 שבועות, לק ג\'ל כ-3 שבועות].' },
    { q: 'كم تدوم النتيجة؟', a: 'هذا يعتمد على العلاج: [مثلًا الرموش 3 إلى 4 أسابيع، الجل حوالي 3 أسابيع].' },
    { q: 'How long does it last?', a: 'It depends on the treatment: [for example lashes 3 to 4 weeks, gel polish about 3 weeks].' }),

  // ── Treatments ──
  t('tr-which', 'treatments',
    { q: 'איזה טיפול מתאים לי?', a: 'הכי טוב להתחיל בייעוץ קצר. ספרי לי מה מפריע לך בעור ואמליץ על הטיפול המתאים.' },
    { q: 'أي علاج يناسبني؟', a: 'الأفضل أن نبدأ باستشارة قصيرة. أخبريني ما الذي يزعجك في بشرتك وسأوصي بالعلاج المناسب.' },
    { q: 'Which treatment is right for me?', a: 'A short consultation is the best start. Tell me what bothers you about your skin and I will suggest the right treatment.' }),
  t('tr-length', 'treatments',
    { q: 'כמה זמן לוקח הטיפול?', a: 'משך כל טיפול מופיע בדף ההזמנה, ליד המחיר.' },
    { q: 'كم يستغرق العلاج؟', a: 'مدة كل علاج مذكورة في صفحة الحجز بجانب السعر.' },
    { q: 'How long does a treatment take?', a: 'Each treatment\'s length is on the booking page, next to the price.' }),
  t('tr-pain', 'treatments',
    { q: 'הטיפול כואב?', a: 'רוב הטיפולים נעימים ומרגיעים. בחלק מהם יש רגעים פחות נעימים, ואני תמיד עובדת בעדינות ובקצב שלך.' },
    { q: 'هل العلاج مؤلم؟', a: 'معظم العلاجات مريحة ومهدئة. في بعضها لحظات أقل راحة، وأنا أعمل دائمًا بلطف وبالوتيرة التي تناسبك.' },
    { q: 'Does it hurt?', a: 'Most treatments are pleasant and relaxing. Some have less comfortable moments, and I always work gently and at your pace.' }),
  t('tr-acne', 'treatments',
    { q: 'יש טיפול לאקנה?', a: 'כן, יש טיפולים לעור עם אקנה ופצעונים. כדאי להתחיל בייעוץ כדי להתאים את הטיפול לעור שלך.' },
    { q: 'هل يوجد علاج لحب الشباب؟', a: 'نعم، هناك علاجات للبشرة مع حب الشباب والبثور. يُفضّل البدء باستشارة لملاءمة العلاج لبشرتك.' },
    { q: 'Do you treat acne?', a: 'Yes, there are treatments for skin with acne and breakouts. A consultation first helps match it to your skin.' }),
  t('tr-pigment', 'treatments',
    { q: 'יש טיפול לכתמים ולפיגמנטציה?', a: 'כן. בדרך כלל זו סדרה של כמה טיפולים יחד עם הגנה מהשמש בבית. בייעוץ נבנה לך תוכנית.' },
    { q: 'هل يوجد علاج للبقع والتصبغات؟', a: 'نعم. عادة هي سلسلة من عدة علاجات مع الحماية من الشمس في البيت. في الاستشارة نبني لك خطة.' },
    { q: 'Do you treat pigmentation?', a: 'Yes. It is usually a series of treatments plus sun protection at home. We will plan it together at a consultation.' }),
  t('tr-men', 'treatments',
    { q: 'יש טיפולים לגברים?', a: '[כן, הטיפולים מתאימים גם לגברים].' },
    { q: 'هل توجد علاجات للرجال؟', a: '[نعم، العلاجات مناسبة للرجال أيضًا].' },
    { q: 'Do you treat men?', a: '[Yes, the treatments suit men too].' },
    { he: 'אם את עובדת רק עם נשים, כתבי זאת כאן.', ar: 'إذا كنتِ تعملين مع النساء فقط، اكتبي ذلك هنا.', en: 'If you work with women only, say so here.' }),
  t('tr-age', 'treatments',
    { q: 'מאיזה גיל אפשר לבוא לטיפול?', a: 'אפשר מגיל [14]. עד גיל 18 צריך אישור של הורה.' },
    { q: 'من أي عمر يمكن العلاج؟', a: 'من عمر [14]. حتى عمر 18 يلزم إذن أحد الوالدين.' },
    { q: 'From what age can I come?', a: 'From age [14]. Under 18 a parent must agree.' }),
  t('tr-brand', 'treatments',
    { q: 'באילו מוצרים את עובדת?', a: 'אני עובדת עם [שם הסדרה או המותג], מוצרים מקצועיים שמתאימים לכל סוגי העור.' },
    { q: 'بأي منتجات تعملين؟', a: 'أعمل مع [اسم السلسلة أو الماركة]، منتجات مهنية تناسب كل أنواع البشرة.' },
    { q: 'Which products do you use?', a: 'I work with [brand name], professional products for every skin type.' }),
  t('tr-consult', 'treatments',
    { q: 'אפשר לבוא רק לייעוץ?', a: 'כן, אפשר לקבוע ייעוץ ולבנות יחד תוכנית טיפול, בלי התחייבות.' },
    { q: 'هل يمكن القدوم للاستشارة فقط؟', a: 'نعم، يمكن حجز استشارة ونبني معًا خطة علاج، بدون التزام.' },
    { q: 'Can I come just for a consultation?', a: 'Yes, you can book a consultation and we will build a plan together, with no commitment.' }),

  // ── Policies ──
  t('pol-noshow', 'policy',
    { q: 'מה קורה אם לא מגיעים לתור?', a: 'אי הגעה בלי הודעה פוגעת בלקוחות שחיכו לתור. [אם יש חיוב על אי הגעה, כתבי אותו כאן].' },
    { q: 'ماذا يحدث إذا لم آتِ للموعد؟', a: 'عدم الحضور بدون إبلاغ يضر بزبونات انتظرن موعدًا. [إذا كانت هناك رسوم على عدم الحضور، اكتبيها هنا].' },
    { q: 'What if I miss my appointment?', a: 'A no show without notice takes the time from clients who were waiting. [If you charge for no shows, say so here].' }),
  t('pol-kids', 'policy',
    { q: 'אפשר להגיע עם ילדים?', a: 'כדי לשמור על אווירה רגועה ובטוחה, עדיף להגיע בלי ילדים.' },
    { q: 'هل يمكن الحضور مع الأطفال؟', a: 'للحفاظ على أجواء هادئة وآمنة، يُفضّل الحضور بدون أطفال.' },
    { q: 'Can I bring my children?', a: 'To keep things calm and safe, it is better to come without children.' }),
  t('pol-hygiene', 'policy',
    { q: 'איך שומרים על היגיינה?', a: 'כל הכלים מחוטאים או חד פעמיים, והמצעים מוחלפים אחרי כל לקוחה.' },
    { q: 'كيف تحافظين على النظافة؟', a: 'كل الأدوات معقّمة أو تُستعمل مرة واحدة، والأغطية تُبدّل بعد كل زبونة.' },
    { q: 'How do you keep things hygienic?', a: 'All tools are sterilised or single use, and the linen is changed after every client.' }),
  t('pol-privacy', 'policy',
    { q: 'הפרטים שלי נשמרים בפרטיות?', a: 'כן. הפרטים והצהרת הבריאות שלך נשמרים רק אצלי ולא מועברים לאף אחד.' },
    { q: 'هل تبقى معلوماتي خاصة؟', a: 'نعم. معلوماتك واستمارتك الصحية تبقى عندي فقط ولا تُنقل لأحد.' },
    { q: 'Is my information kept private?', a: 'Yes. Your details and health form stay with me and are never passed on.' }),
  t('pol-hours', 'policy',
    { q: 'מתי אפשר לכתוב לך?', a: 'אפשר לכתוב בכל שעה. אני עונה בשעות העבודה, ותורים אפשר לקבוע בדף ההזמנה גם בלילה.' },
    { q: 'متى يمكنني مراسلتك؟', a: 'يمكنك الكتابة في أي وقت. أرد في ساعات العمل، والحجز ممكن من صفحة الحجز حتى في الليل.' },
    { q: 'When can I message you?', a: 'Any time. I reply during working hours, and you can book on the booking page even at night.' }),

  // ── Gifts and offers ──
  t('gift-voucher', 'gifts',
    { q: 'יש שוברי מתנה?', a: 'כן, אפשר לקנות שובר מתנה לטיפול או לסכום. כתבי לי ואכין לך אותו.' },
    { q: 'هل توجد قسائم هدايا؟', a: 'نعم، يمكن شراء قسيمة هدية لعلاج أو لمبلغ معين. اكتبي لي وسأجهزها لك.' },
    { q: 'Do you have gift vouchers?', a: 'Yes, you can buy a voucher for a treatment or an amount. Message me and I will prepare it.' }),
  t('gift-birthday', 'gifts',
    { q: 'יש הטבה ליום הולדת?', a: 'כן, ללקוחות שלי יש הטבה ביום ההולדת. אשלח לך אותה כשיגיע היום.' },
    { q: 'هل يوجد عرض لعيد الميلاد؟', a: 'نعم، لزبوناتي عرض في عيد الميلاد. سأرسله لك عندما يحين اليوم.' },
    { q: 'Is there a birthday treat?', a: 'Yes, my clients get a birthday treat. I will send it to you on the day.' }),
  t('gift-friend', 'gifts',
    { q: 'יש הטבה על הבאת חברה?', a: '[ההטבה שמקבלת מי שמביאה חברה].' },
    { q: 'هل يوجد عرض لمن تحضر صديقة؟', a: '[العرض لمن تحضر صديقة].' },
    { q: 'Is there a reward for bringing a friend?', a: '[The reward for bringing a friend].' }),
  t('gift-bridal', 'gifts',
    { q: 'יש טיפולים לכלה או לפני אירוע?', a: 'כן. כדאי להתחיל כמה שבועות לפני האירוע, כדי שהעור יגיע במיטבו. כתבי לי את התאריך ונבנה תוכנית.' },
    { q: 'هل توجد علاجات للعروس أو قبل مناسبة؟', a: 'نعم. يُفضّل البدء قبل المناسبة ببضعة أسابيع لتكون البشرة في أفضل حال. اكتبي لي التاريخ ونبني خطة.' },
    { q: 'Do you do bridal or pre event treatments?', a: 'Yes. Start a few weeks before so your skin is at its best. Send me the date and we will plan it.' }),

  // ── Health and safety (these always wait for her as a draft) ──
  t('health-pregnancy', 'health',
    { q: 'אפשר לעשות טיפול בהריון?', a: 'חלק מהטיפולים מתאימים גם בהריון וחלק לא. ספרי לי באיזה שבוע את, ואבדוק איתך אישית מה בטוח.' },
    { q: 'هل يمكن العلاج أثناء الحمل؟', a: 'بعض العلاجات مناسبة أثناء الحمل وبعضها لا. أخبريني في أي أسبوع أنتِ، وسأتحقق معك شخصيًا مما هو آمن.' },
    { q: 'Can I have a treatment while pregnant?', a: 'Some treatments are fine in pregnancy and some are not. Tell me how far along you are and I will check personally what is safe.' }),
  t('health-roaccutane', 'health',
    { q: 'אני לוקחת רואקוטן, אפשר לבוא?', a: 'בזמן רואקוטן ובחצי השנה שאחריו יש טיפולים שאסור לעשות. כתבי לי ואבדוק איתך מה מתאים.' },
    { q: 'أنا أتناول روكتان، هل يمكنني القدوم؟', a: 'أثناء الروكتان وفي الأشهر الستة بعده هناك علاجات ممنوعة. اكتبي لي وسأتحقق معك مما يناسبك.' },
    { q: 'I am on Roaccutane, can I come?', a: 'During Roaccutane and for six months after, some treatments are not allowed. Message me and I will check what suits you.' }),
  t('health-sensitive', 'health',
    { q: 'יש לי עור רגיש, זה מתאים לי?', a: 'כן, אני מתאימה את החומרים לעור רגיש. חשוב לספר לי על רגישויות ואלרגיות לפני הטיפול.' },
    { q: 'بشرتي حساسة، هل يناسبني؟', a: 'نعم، أختار المواد المناسبة للبشرة الحساسة. من المهم أن تخبريني عن أي حساسية قبل العلاج.' },
    { q: 'I have sensitive skin, is that OK?', a: 'Yes, I adapt the products for sensitive skin. Please tell me about any sensitivities or allergies before the treatment.' }),
  t('health-injections', 'health',
    { q: 'אפשר טיפול פנים אחרי בוטוקס או חומצה היאלורונית?', a: 'בדרך כלל מחכים כשבועיים אחרי הזרקות לפני טיפול פנים. ספרי לי מתי עשית ואגיד לך.' },
    { q: 'هل يمكن علاج الوجه بعد البوتوكس أو الفيلر؟', a: 'عادة ننتظر حوالي أسبوعين بعد الحقن قبل علاج الوجه. أخبريني متى قمتِ بها وسأقول لك.' },
    { q: 'Can I have a facial after Botox or fillers?', a: 'Usually we wait about two weeks after injections. Tell me when you had them and I will advise.' }),
];

/** A detail only she can fill: [כתובת מלאה]. */
export const PLACEHOLDER_RE = /\[[^\]\n]{1,80}\]/;
export const needsFilling = (text: unknown): boolean => PLACEHOLDER_RE.test(String(text ?? ''));

export const faqLangOf = (lang: unknown): FaqLang => (lang === 'ar' || lang === 'en' ? lang : 'he');

/** The pair to copy into settings.faq, in her business language. */
export function faqPairFor(tpl: FaqTemplate, lang: unknown): { q: string; a: string } {
  const l = faqLangOf(lang);
  return { q: tpl[l].q, a: tpl[l].a };
}

/** Is this template already in her list (same question, in any of the three languages)? */
export function alreadyAdded(tpl: FaqTemplate, faq: unknown): boolean {
  const qs = new Set((Array.isArray(faq) ? faq : []).map((f) => String((f as { q?: unknown })?.q ?? '').trim()));
  return qs.has(tpl.he.q) || qs.has(tpl.ar.q) || qs.has(tpl.en.q);
}
