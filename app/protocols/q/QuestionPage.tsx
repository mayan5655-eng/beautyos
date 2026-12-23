// app/protocols/q/QuestionPage.tsx
//
// One public question from the book (lib/bookQuestions.ts), for Google: the question, the short answer in the book's own words,
// what else the full protocol holds (locked), the way to the book and to Kalmea, and more questions. A server component: no
// script, fast, readable by any crawler. Shown only while the book is on sale (the routes 404 otherwise).
import Link from 'next/link';
import { BookFrame, btn, card, ink, small } from '../bookUi';
import { BOOK_QUESTIONS, questionPath, type QLang } from '@/lib/bookQuestions';
import { APP_URL } from '@/lib/appUrl';
import type { QuestionContent } from './content';

const T = {
  he: {
    kicker: 'שאלות מתוך הספר "512 פרוטוקולים"', from: 'התשובה מתוך פרוטוקול', when: 'מתי לא לטפל:', lockedTitle: 'בפרוטוקול המלא בספר:',
    book: 'לספר המלא', kalmea: 'Kalmea: יומן, תזכורות ושיווק לקוסמטיקאיות. חודש ראשון חינם, בלי כרטיס אשראי.', kalmeaBtn: 'להתחיל חודש בחינם',
    more: 'עוד שאלות מהספר', all: 'כל השאלות', note: 'עוצמות וזמנים מדויקים תמיד לפי היצרן וההסמכה שלך. המידע הוא הנחיות מקצועיות לקוסמטיקאיות, ולא ייעוץ רפואי.',
    listTitle: 'שאלות מהספר "512 פרוטוקולים"', listSub: 'שאלות שקוסמטיקאיות שואלות, עם תשובה קצרה מתוך הספר.',
  },
  ar: {
    kicker: 'أسئلة من كتاب "512 بروتوكول"', from: 'الجواب من البروتوكول', when: 'إمتى ما نعالج:', lockedTitle: 'بالبروتوكول الكامل بالكتاب:',
    book: 'للكتاب الكامل', kalmea: 'Kalmea: مواعيد، تذكيرات وتسويق لخبيرات التجميل. أول شهر مجاني، بدون بطاقة اعتماد.', kalmeaBtn: 'ابدئي شهر مجاني',
    more: 'أسئلة كمان من الكتاب', all: 'كل الأسئلة', note: 'الشدّة والأوقات الدقيقة دائماً حسب المصنّع وشهادتك. المعلومات إرشادات مهنية لخبيرات التجميل، مش استشارة طبية.',
    listTitle: 'أسئلة من كتاب "512 بروتوكول"', listSub: 'أسئلة بتسألها خبيرات التجميل، مع جواب قصير من الكتاب.',
  },
} as const;

const bookPath = (lang: QLang) => (lang === 'ar' ? '/protocols/ar' : '/protocols');
const signupPath = (lang: QLang) => `${lang === 'ar' ? '/signup/ar' : '/signup'}?utm_source=book_question`;
const linkStyle = { color: ink, fontWeight: 700, textDecoration: 'underline', textUnderlineOffset: 3 } as const;

export function QuestionPage({ lang, c }: { lang: QLang; c: QuestionContent }) {
  const t = T[lang];
  const others = BOOK_QUESTIONS.filter((q) => q.slug !== c.slug);
  const start = Math.max(0, others.findIndex((q) => q.slug > c.slug));
  const related = [...others.slice(start), ...others.slice(0, start)].slice(0, 5);
  const jsonLd = {
    '@context': 'https://schema.org', '@type': 'FAQPage', inLanguage: lang,
    mainEntity: [{ '@type': 'Question', name: c.question, acceptedAnswer: { '@type': 'Answer', text: [c.answer, c.contraLine].filter(Boolean).join(' ') } }],
    url: `${APP_URL}${questionPath(lang, c.slug)}`,
  };
  return (
    <BookFrame lang={lang}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <p style={{ ...small, margin: 0 }}><Link href={questionPath(lang)} style={{ color: 'inherit' }}>{t.kicker}</Link></p>
      <h1 style={{ fontSize: 28, lineHeight: 1.3, margin: '10px 0 14px', fontWeight: 800 }}>{c.question}</h1>
      <section data-testid="q-answer" style={card}>
        <p style={{ ...small, margin: '0 0 8px' }}>{t.from} {c.number}: <b>{c.title}</b></p>
        <p style={{ fontSize: 17, lineHeight: 1.7, margin: 0 }}>{c.answer}</p>
        {c.contraLine && <p style={{ fontSize: 16, lineHeight: 1.7, margin: '10px 0 0' }}><b>{t.when}</b> {c.contraLine}</p>}
      </section>
      <section data-testid="q-locked" style={{ ...card, background: '#F6F1E7' }}>
        <p style={{ fontWeight: 800, margin: '0 0 8px' }}>{t.lockedTitle}</p>
        <ul style={{ margin: 0, paddingInlineStart: 20, listStyle: 'disc', lineHeight: 1.8, fontSize: 15 }}>
          {c.locked.map((x) => <li key={x}>{x}</li>)}
        </ul>
        <Link href={bookPath(lang)} data-testid="q-book" style={{ ...btn, display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none', marginTop: 14 }}>{t.book}</Link>
      </section>
      <section style={card}>
        <p style={{ fontSize: 15, lineHeight: 1.7, margin: '0 0 10px' }}>{t.kalmea}</p>
        <Link href={signupPath(lang)} data-testid="q-signup" style={linkStyle}>{t.kalmeaBtn}</Link>
      </section>
      <section>
        <h2 style={{ fontSize: 18, margin: '22px 0 8px' }}>{t.more}</h2>
        <ul style={{ margin: 0, padding: 0, listStyle: 'none', lineHeight: 2 }}>
          {related.map((q) => <li key={q.slug}><Link href={questionPath(lang, q.slug)} style={{ color: ink }}>{q.q[lang]}</Link></li>)}
        </ul>
        <p style={{ margin: '8px 0 0' }}><Link href={questionPath(lang)} style={linkStyle}>{t.all}</Link></p>
      </section>
      <p style={{ ...small, marginTop: 22 }}>{t.note}</p>
    </BookFrame>
  );
}

export function QuestionList({ lang }: { lang: QLang }) {
  const t = T[lang];
  return (
    <BookFrame lang={lang}>
      <h1 style={{ fontSize: 28, lineHeight: 1.3, margin: '0 0 8px', fontWeight: 800 }}>{t.listTitle}</h1>
      <p style={{ ...small, fontSize: 15 }}>{t.listSub}</p>
      <ul data-testid="q-list" style={{ margin: '16px 0 0', padding: 0, listStyle: 'none', lineHeight: 2.1, fontSize: 16 }}>
        {BOOK_QUESTIONS.map((q) => <li key={q.slug}><Link href={questionPath(lang, q.slug)} style={{ color: ink }}>{q.q[lang]}</Link></li>)}
      </ul>
      <Link href={bookPath(lang)} style={{ ...btn, display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none', marginTop: 20 }}>{t.book}</Link>
      <p style={{ ...small, marginTop: 22 }}>{t.note}</p>
    </BookFrame>
  );
}

export const questionMeta = (lang: QLang, c: QuestionContent) => ({
  title: `${c.question} · Kalmea`,
  description: [c.answer, c.contraLine].filter(Boolean).join(' ').slice(0, 155),
  alternates: { canonical: questionPath(lang, c.slug), languages: { he: questionPath('he', c.slug), ar: questionPath('ar', c.slug) } },
});
export const listMeta = (lang: QLang) => ({
  title: `${T[lang].listTitle} · Kalmea`, description: T[lang].listSub,
  alternates: { canonical: questionPath(lang), languages: { he: questionPath('he'), ar: questionPath('ar') } },
});
