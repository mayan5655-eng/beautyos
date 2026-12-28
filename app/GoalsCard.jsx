'use client';

// app/GoalsCard.jsx
//
// This month's goals on the home screen: a quiet progress line per goal (revenue, bookings), with where she
// stands against the calendar. Shown only when she has set a goal; without one it is a single small link, because
// a bar stuck at 0% on a day-one account is noise.
//
// Her colours, not Kalmea's chrome: the bar uses the tenant accent passed in as `accent`.

import { goalProgress, pace, PACE_LABEL } from '@/lib/goals';
import { tr, trv } from "@/lib/i18n/tr";

const money = (n) => `₪${Math.round(n).toLocaleString('he-IL')}`;

function Row({ label, p, value, target, accent, pctLabel }) {
  return (
    <div style={{ marginTop: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13, color: '#5C6B63' }}>
        <span>{trv(label)}</span>
        <span style={{ fontWeight: 700, color: 'var(--ink)' }}>{value} <span style={{ fontWeight: 400, color: 'var(--brand-muted)' }}>{tr("מתוך")} {target}</span></span>
      </div>
      <div style={{ background: 'var(--line)', borderRadius: 999, height: 8, marginTop: 5, overflow: 'hidden' }} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={p.pct} aria-label={trv(label)}>
        <div style={{ background: accent, height: 8, width: `${Math.max(p.pct > 0 ? 3 : 0, p.pct)}%`, borderRadius: 999 }} />
      </div>
      <p style={{ fontSize: 12, color: 'var(--brand-muted)', marginTop: 3 }}>{pctLabel}</p>
    </div>
  );
}

// embedded: a section inside the home screen's one money card (owner decision 2, 2026-12-15), without a card of its own.
export default function GoalsCard({ goals, revenue, bookings, now, accent, onSetGoals, hasActivity = true, embedded = false }) {
  const rev = goalProgress(revenue, goals.revenue);
  const bok = goalProgress(bookings, goals.bookings);
  if (!rev && !bok) {
    // A day-one account has nothing to measure yet: no invitation until there is some activity.
    if (!hasActivity) return null;
    return (
      <div style={embedded ? { textAlign: 'start' } : { maxWidth: 1180, marginInline: 'auto', marginBottom: 12, textAlign: 'start' }}>
        <button type="button" onClick={onSetGoals} style={{ background: 'none', border: 'none', color: 'var(--brand-muted)', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit', padding: 0, textDecoration: 'underline' }}>
          {tr("להגדיר יעד חודשי")}
        </button>
      </div>
    );
  }
  const status = (p) => (p.reached ? 'היעד הושג' : `${p.pct}% · ${trv(PACE_LABEL[pace(p, now)])}`);
  return (
    <div className={embedded ? undefined : 'glass-card card-boxed'} data-testid="goals-card" style={embedded ? undefined : { padding: '14px 17px', marginBottom: 12, maxWidth: 1180, marginInline: 'auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <p style={{ fontSize: 12.5, color: 'var(--brand-muted)' }}>{tr("היעדים של החודש")}</p>
        <button type="button" onClick={onSetGoals} style={{ background: 'none', border: 'none', color: 'var(--brand-muted)', fontSize: 12, cursor: 'pointer', fontFamily: 'inherit', padding: 0 }}>{tr("עריכה")}</button>
      </div>
      {rev && <Row label={tr("הכנסות")} p={rev} value={money(rev.actual)} target={money(rev.target)} accent={accent} pctLabel={status(rev)} />}
      {bok && <Row label={tr("תורים")} p={bok} value={String(bok.actual)} target={String(bok.target)} accent={accent} pctLabel={status(bok)} />}
    </div>
  );
}
