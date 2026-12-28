'use client';
// app/CloseDaySheet.jsx
//
// "סגירת יום" (stage 9, 2026-12-28): one sheet at the end of her day, opened from "לפני שהולכים הביתה" on Today.
// Everything is counted by lib/closeDay.js from what the dashboard already holds (appointments, live receipts, the manual
// queue) plus the message log (GET /api/messages). The month's value (ROI) is lib/monthValue.ts: the SAME numbers and lines as
// "מה קלמיה עשתה בשבילך החודש", with the freed-slot count from GET /api/month-value. Nothing is estimated, nothing is sent
// from here: every action opens the screen where she does it herself.
import { useEffect, useMemo, useState } from 'react';
import Sheet from './Sheet';
import { buildCloseDay } from '@/lib/closeDay';
import { monthValue, monthOf, monthValueLines } from '@/lib/monthValue';
import { tr, trv } from '@/lib/i18n/tr';

const row = { display: 'flex', alignItems: 'center', gap: 10, padding: '12px 0', borderBottom: '1px solid var(--line)' };
const big = { fontSize: 'var(--t-xl)', fontWeight: 700, color: 'var(--ink)', minWidth: 64, textAlign: 'center' };
const txt = { fontSize: 'var(--t-md)', color: 'var(--ink)', margin: 0, flex: 1, lineHeight: 1.45 };
const sub = { fontSize: 'var(--t-sm)', color: 'var(--ink-2)', margin: '2px 0 0' };
const btn = { padding: '7px 14px', fontSize: 'var(--t-sm)', minHeight: 40 };

export default function CloseDaySheet({ open, onClose, appointments, allAppointments, liveReceipts, pending, clients, now, endMinute, onRecordPayment, onOpenQueue, zIndex = 1100 }) {
  const [log, setLog] = useState(null);        // null = still loading; [] also when unreadable (the line then hides)
  const [logOk, setLogOk] = useState(false);
  const [filled, setFilled] = useState(null);

  useEffect(() => {
    if (!open) return;
    let live = true;
    fetch('/api/messages', { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (!live) return; setLogOk(!!j?.success); setLog(j?.success ? j.messages || [] : []); })
      .catch(() => { if (live) { setLogOk(false); setLog([]); } });
    fetch(`/api/month-value?month=${monthOf(new Date())}`, { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (live && j?.success) setFilled(Number(j.filled) || 0); }).catch(() => {});
    return () => { live = false; };
  }, [open]);

  const day = useMemo(() => buildCloseDay({ appointments, liveReceipts, pending, log: log || [], now, endMinute }), [appointments, liveReceipts, pending, log, now, endMinute]);
  const roi = useMemo(() => {
    const v = monthValue({ appointments: allAppointments || appointments, receipts: liveReceipts, clients, month: monthOf(now) });
    return monthValueLines({ ...v, filled: filled || 0 });
  }, [allAppointments, appointments, liveReceipts, clients, now, filled]);

  if (!open) return null;
  const money = (n) => `₪${Math.round(Number(n) || 0).toLocaleString('he-IL')}`;

  return (
    <Sheet open={open} onClose={onClose} zIndex={zIndex} width={440} ariaLabel="close-day" title={tr('סגירת יום')} subtitle={tr('מה נכנס היום, מה עוד פתוח, ומה מחכה מחר.')}>
      <div data-testid="close-day" style={{ display: 'flex', flexDirection: 'column' }}>
        <div style={row}>
          <span style={big}>{money(day.takings.total)}</span>
          <p style={txt}>{tr('נכנסו היום בקופה')}{day.takings.count > 0 && <span style={sub}>{' · '}{(day.takings.count === 1 ? tr('תשלום אחד') : tr('{0} תשלומים', [day.takings.count]))}</span>}</p>
        </div>

        <div style={row}>
          <span style={big}>{day.unpaid.length}</span>
          <div style={{ flex: 1 }}>
            <p style={txt}>{day.unpaid.length === 0 ? tr('כל הביקורים של היום רשומים בקופה') : tr('ביקורים בלי תשלום רשום')}</p>
            {day.unpaid.length > 0 && <p style={sub}>{day.unpaidNames}</p>}
          </div>
          {day.unpaid.length > 0 && onRecordPayment && <button className="primary-btn" style={btn} onClick={() => onRecordPayment(day.unpaid[0])}>{tr('לרשום תשלום')}</button>}
        </div>

        <div style={row}>
          <span style={big}>{day.tomorrow.count}</span>
          <div style={{ flex: 1 }}>
            <p style={txt}>{tr('תורים מחר')}{day.tomorrow.count > 0 && <span style={sub}>{' · '}{tr('{0} אישרו הגעה', [day.tomorrow.confirmed])}</span>}</p>
            {day.tomorrow.unconfirmed > 0 && <p style={sub}>{tr('עוד לא אישרו: {0}', [day.tomorrow.unconfirmedNames])}</p>}
          </div>
        </div>

        {day.remindersWaiting > 0 && (
          <div style={row}>
            <span style={big}>{day.remindersWaiting}</span>
            <p style={txt}>{tr('תזכורות ואישורי תור שמחכים לשליחה ממך')}</p>
            {onOpenQueue && <button className="primary-btn" style={btn} onClick={onOpenQueue}>{tr('לשליחה')}</button>}
          </div>
        )}

        {log !== null && logOk && (
          <div style={row}>
            <span style={big}>{day.messages.sent}</span>
            <div style={{ flex: 1 }}>
              <p style={txt}>{tr('הודעות ללקוחות נשלחו היום')}</p>
              {(day.messages.failed > 0 || day.messages.waiting > 0) && (
                <p style={sub}>{[day.messages.failed > 0 ? tr('{0} לא נשלחו', [day.messages.failed]) : '', day.messages.waiting > 0 ? tr('{0} מחכות לך', [day.messages.waiting]) : ''].filter(Boolean).join(' · ')}</p>
              )}
            </div>
          </div>
        )}

        {day.allClear && <p style={{ ...txt, padding: '14px 0 4px', color: 'var(--ink-2)' }}>{tr('אין כלום שמחכה לך. אפשר ללכת הביתה.')}</p>}

        {roi.length > 0 && (
          <div data-testid="close-day-roi" style={{ marginTop: 16, padding: '14px 16px', borderRadius: 'var(--r-md)', background: 'var(--pc-tint, var(--surface-2))' }}>
            <p style={{ fontSize: 'var(--t-sm)', fontWeight: 700, color: 'var(--pc-deep, var(--ink))', margin: '0 0 8px' }}>{tr('מה קלמיה עשתה בשבילך החודש')}</p>
            {roi.map((l) => (
              <p key={l.key} style={{ fontSize: 'var(--t-sm)', color: 'var(--ink)', margin: '4px 0' }}><b>{l.big}</b> {trv(l.text)}</p>
            ))}
          </div>
        )}
      </div>
    </Sheet>
  );
}
