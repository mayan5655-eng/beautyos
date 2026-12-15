'use client';

// app/DepositLinkSheet.jsx
//
// After she saved a booking with "request deposit" on: the Grow payment link, ready to send. A wa.me link opens WhatsApp with the message typed in (she
// presses send herself; nothing is sent from here), and a copy button. The booking is held as pending for the number of minutes shown.
import Sheet from './Sheet';
import { tr, getActiveLang } from "@/lib/i18n/tr";
import { depositHoldMessage } from "@/lib/clientTexts";

const waDigits = (phone) => { const d = String(phone || '').replace(/\D/g, ''); return d.startsWith('0') ? '972' + d.slice(1) : d; };

export default function DepositLinkSheet({ info, onClose, toast, pc, pcTint }) {
  if (!info) return null;
  // To her client, in the business's language (her app runs in it; lib/clientTexts.ts). Hebrew is the text it always was.
  const msg = depositHoldMessage({ lang: getActiveLang(), clientName: info.clientName, minutes: info.minutes, amount: info.amount, url: info.url });
  const wa = `https://wa.me/${waDigits(info.phone)}?text=${encodeURIComponent(msg)}`;
  const copy = async () => { try { await navigator.clipboard.writeText(info.url); toast?.('הקישור הועתק'); } catch { toast?.('ההעתקה נחסמה, סמני והעתיקי ידנית', 'error'); } };
  const btn = { display: 'block', textAlign: 'center', textDecoration: 'none', minHeight: 48, lineHeight: '48px', borderRadius: 'var(--r-md)', fontWeight: 700, fontFamily: 'inherit', border: 'none', cursor: 'pointer', width: '100%', marginTop: 8, padding: 0, fontSize: 'var(--t-md)' };
  return (
    <Sheet open onClose={onClose} width={360} zIndex={1200} className="pop-in" title={tr("בקשת מקדמה")}>
      <div data-testid="deposit-link-sheet" style={{ display: 'flex', flexDirection: 'column' }}>
        <p style={{ fontSize: 'var(--t-md)', color: 'var(--ink)', lineHeight: 1.7, marginBottom: 8 }}>
          {tr("התור נשמר ל")}{info.clientName || tr("לקוחה")} {tr("למשך")} {info.minutes} {tr("דקות. שלחי לה את קישור התשלום של המקדמה (₪")}{info.amount}{tr("). ברגע שהיא משלמת, התור מתאשר. אם לא, הוא משתחרר מעצמו.")}
        </p>
        <a href={wa} target="_blank" rel="noreferrer" data-testid="deposit-wa" style={{ ...btn, background: 'var(--ink)', color: 'var(--surface)' }}>{tr("שליחה בוואטסאפ")}</a>
        <button type="button" onClick={copy} style={{ ...btn, background: pcTint, border: `1px dashed ${pc}`, color: 'var(--pc-text, var(--ink))' }}>{tr("העתקת קישור")}</button>
        <button type="button" onClick={onClose} style={{ ...btn, background: 'var(--surface)', border: '1px solid var(--line-2)', color: 'var(--ink)' }}>{tr("סגירה")}</button>
      </div>
    </Sheet>
  );
}
