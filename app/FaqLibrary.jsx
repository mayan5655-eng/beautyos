'use client';

// app/FaqLibrary.jsx
//
// "53 ready questions" for the WhatsApp bot (lib/faqLibrary.ts): she ticks the ones that fit her business and they are added to
// her questions and answers (settings.faq) in her business language, to edit or delete like any she wrote herself. Opened from the
// Q&A editor in Settings, which is shown only where the bot runs. Nothing is saved until she saves Settings, as with every row.
import { useMemo, useState } from 'react';
import Sheet from './Sheet';
import { tr, uiDir, getActiveLang } from '@/lib/i18n/tr';
import { FAQ_LIBRARY, FAQ_CATEGORIES, faqLangOf, faqPairFor, alreadyAdded, needsFilling } from '@/lib/faqLibrary';

export default function FaqLibrary({ open, onClose, faq, onAdd, pc }) {
  const lang = faqLangOf(getActiveLang());
  const [picked, setPicked] = useState(() => new Set());
  const groups = useMemo(() => FAQ_CATEGORIES.map((c) => ({ ...c, items: FAQ_LIBRARY.filter((x) => x.cat === c.key) })), []);
  const toggle = (id) => setPicked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const free = FAQ_LIBRARY.filter((x) => !alreadyAdded(x, faq));
  const add = () => {
    onAdd(FAQ_LIBRARY.filter((x) => picked.has(x.id) && !alreadyAdded(x, faq)).map((x) => faqPairFor(x, lang)));
    setPicked(new Set());
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} width={480} zIndex={4000} title={tr('שאלות ותשובות מוכנות')}>
      <div style={{ direction: uiDir() }}>
        <p style={{ fontSize: 'var(--t-sm)', color: 'var(--ink-2)', lineHeight: 1.6, marginBottom: 8 }}>
          {tr('סמני את השאלות שמתאימות לעסק שלך. הן יתווספו לרשימה שלך, ואפשר לערוך או למחוק כל אחת.')}
        </p>
        <p style={{ fontSize: 'var(--t-sm)', color: 'var(--ink-3)', lineHeight: 1.6, marginBottom: 12 }}>
          {tr('בתשובות המסומנות "צריך להשלים" יש פרט בסוגריים מרובעים שרק את יודעת. עד שתשלימי אותו, הבוט לא ישתמש בתשובה הזאת.')}
        </p>
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <button type="button" onClick={() => setPicked(new Set(free.map((x) => x.id)))} style={linkBtn(pc)}>{tr('סימון הכול')}</button>
          {picked.size > 0 && <button type="button" onClick={() => setPicked(new Set())} style={linkBtn(pc)}>{tr('ניקוי הסימון')}</button>}
        </div>
        {groups.map((g) => (
          <div key={g.key} style={{ marginBottom: 14 }}>
            <p style={{ fontSize: 'var(--t-sm)', fontWeight: 700, color: 'var(--ink)', marginBottom: 6 }}>{g[lang]}</p>
            {g.items.map((x) => {
              const added = alreadyAdded(x, faq);
              const pair = faqPairFor(x, lang);
              return (
                <label key={x.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '9px 10px', borderRadius: 'var(--r-sm)', border: '1px solid var(--line-2)', background: picked.has(x.id) ? 'var(--pc-tint, var(--surface-2))' : 'var(--surface)', marginBottom: 6, opacity: added ? 0.55 : 1, cursor: added ? 'default' : 'pointer' }}>
                  <input type="checkbox" disabled={added} checked={added || picked.has(x.id)} onChange={() => toggle(x.id)} style={{ marginTop: 3, accentColor: pc }} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 'var(--t-sm)', fontWeight: 600, color: 'var(--ink)' }}>{pair.q}</span>
                    <span style={{ display: 'block', fontSize: 'var(--t-xs)', color: 'var(--ink-2)', lineHeight: 1.5, marginTop: 2 }}>{pair.a}</span>
                    {(added || needsFilling(pair.a) || x.note) && (
                      <span style={{ display: 'block', fontSize: 'var(--t-xs)', marginTop: 4, color: 'var(--ink-3)' }}>
                        {added ? tr('כבר ברשימה שלך') : [needsFilling(pair.a) ? tr('צריך להשלים') : null, x.note ? x.note[lang] : null].filter(Boolean).join('. ')}
                      </span>
                    )}
                  </span>
                </label>
              );
            })}
          </div>
        ))}
        <div style={{ position: 'sticky', bottom: 0, background: 'var(--surface)', paddingTop: 8, paddingBottom: 4 }}>
          <button type="button" disabled={picked.size === 0} onClick={add}
            style={{ width: '100%', padding: '12px 0', borderRadius: 'var(--r-sm)', border: 'none', background: pc, color: '#fff', fontSize: 'var(--t-sm)', fontWeight: 600, fontFamily: 'inherit', cursor: picked.size ? 'pointer' : 'default', opacity: picked.size ? 1 : 0.5 }}>
            {picked.size ? tr('הוספת {0} שאלות', [picked.size]) : tr('בחרי שאלות להוספה')}
          </button>
        </div>
      </div>
    </Sheet>
  );
}

const linkBtn = (pc) => ({ background: 'none', border: 'none', padding: 0, color: pc, fontSize: 'var(--t-xs)', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'underline' });
