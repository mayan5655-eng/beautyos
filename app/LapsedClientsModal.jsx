'use client';

// app/LapsedClientsModal.jsx
//
// "לקוחות שמזמן לא הגיעו" - the clients who have not been in for a while,
// longest-absent first, so she can pick who is actually worth contacting.
//
// ── Why this exists ────────────────────────────────────────────────────────
// The automated winback used to decide this on its own, and it decided badly:
// it messaged everyone 90+ days absent, forever, including people who moved
// away, people who had one bad experience, and people she would never chase.
// The system knows the dates. She knows the people. So the automation is
// suppressed for anyone she handles here, and the list is hers to triage.
//
// ── She sends, from her own WhatsApp ───────────────────────────────────────
// This is a marketing message, and marketing leaves from HER number through
// wa.me - the rule the comeback and gap-fill compose windows already follow
// (lib/whatsapp.js explains why: a personal number connected to an API got
// restricted; a wa.me link carries no such risk, and the message arrives from
// a number the client knows). The modal used to POST to a server route that
// sent through GreenAPI and gated on a per-tenant connection that could no
// longer exist, so it refused every time. Now: pick, write, then one tap per
// client opens the conversation with the message ready. Each tap also tells
// the server to mark that client, so the automation stays quiet for her, and
// only for the ones actually tapped.
//
// ── "no data" and "couldn't load" are different screens ────────────────────
// A failed fetch renders an error with a retry, never an empty list. An empty
// list says so plainly. Reading "no lapsed clients" when the request actually
// failed is how you conclude your retention is fine when you simply cannot see.

import { useCallback, useEffect, useMemo, useState } from 'react';
import Spinner from "./Spinner";
import Sheet from "./Sheet";
import { toWhatsAppNumber } from '@/lib/phone';
import { withMarketingFooter, MARKETING_FOOTER } from '@/lib/marketingConsent';
import { personaliseWinback, splitByPhone } from '@/lib/winback';
import { tr, trv, getActiveLang } from "@/lib/i18n/tr";
import { promo } from "@/lib/promoText";

const PRESETS = [
  { days: 90, label: '3 חודשים' },
  { days: 180, label: 'חצי שנה' },
  { days: 365, label: 'שנה' },
];

const DEFAULT_MESSAGE =
  'שלום! 💗\nמזמן לא ראינו אותך, נשמח לפנק אותך בטיפול ✨\nרוצה לקבוע תור? פשוט כתבי לנו 😊\n\n' + MARKETING_FOOTER;
// In the business's language; Hebrew stays the text above.
const defaultMessage = () => { const l = getActiveLang(); return l === 'ar' || l === 'en' ? promo.missYou(l, '') + '\n\n' + MARKETING_FOOTER : DEFAULT_MESSAGE; };

function waLink(phone, text) {
  const digits = toWhatsAppNumber(phone);
  if (!digits) return null;
  // Every promotional message carries the removal line, even if she edited it out of the box (Israeli law, section 30A).
  return `https://wa.me/${digits}?text=${encodeURIComponent(withMarketingFooter(text, getActiveLang()))}`;
}

export default function LapsedClientsModal({ open, onClose, pc, pcGrad, pcShadow, initialDays = 90 }) {
  // Opens on her own win-back period (Settings > automations), so the list matches the home card's count. A period
  // that is not one of the presets gets its own chip first.
  const startDays = Number(initialDays) >= 30 && Number(initialDays) <= 365 ? Number(initialDays) : 90;
  const presets = PRESETS.some((p) => p.days === startDays) ? PRESETS : [{ days: startDays, label: tr("{0} יום", [startDays]) }, ...PRESETS];
  const [days, setDays] = useState(startDays);
  const [loadError, setLoadError] = useState('');
  const [data, setData] = useState(null);
  // Bumped to force a refetch on "try again" without touching `days`.
  const [reloadToken, setReloadToken] = useState(0);
  const [selected, setSelected] = useState(() => new Set());
  const [message, setMessage] = useState(defaultMessage);
  // 'list' -> 'compose'
  const [stage, setStage] = useState('list');
  // Clients she has tapped in the compose stage, and marks that failed.
  const [done, setDone] = useState(() => new Set());
  const [markFailed, setMarkFailed] = useState(0);

  // Every setState here happens in a promise callback, never synchronously in
  // the effect body - and the AbortController is not decoration. Without it,
  // tapping 3 חודשים then שנה quickly lets the slower first response land last
  // and show the wrong list under the right button.
  useEffect(() => {
    if (!open) return undefined;
    const controller = new AbortController();
    fetch(`/api/clients/lapsed?days=${days}`, { signal: controller.signal })
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (controller.signal.aborted) return;
        if (!res.ok || !json || !json.success) {
          // An error is an error. It must not render as "nobody is lapsed".
          setLoadError((json && json.error) || tr("לא הצלחנו לטעון את הרשימה"));
          return;
        }
        setData(json);
      })
      .catch((e) => {
        if (e && e.name === 'AbortError') return;
        setLoadError(tr("לא הצלחנו לטעון את הרשימה. בדקי את החיבור ונסי שוב."));
      });
    return () => controller.abort();
  }, [open, days, reloadToken]);

  // Derived, not stored: with the fetch above owning data/loadError, a separate
  // `loading` flag is a third source of truth that can disagree with them.
  const loading = open && !data && !loadError;

  // Only people she can actually reach are listed; those with no phone number are counted in one quiet line instead.
  const { reachable: rows, noPhone } = useMemo(() => splitByPhone(data?.clients ?? []), [data]);
  const selectable = rows;
  const allSelected = selectable.length > 0 && selected.size === selectable.length;
  const chosen = useMemo(() => rows.filter((r) => selected.has(r.id)), [rows, selected]);

  const toggle = (id) => setSelected((s) => {
    const next = new Set(s);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(selectable.map((r) => r.id)));

  const close = useCallback(() => {
    setStage('list'); setSelected(new Set()); setDone(new Set()); setMarkFailed(0);
    setData(null); setLoadError('');
    onClose();
  }, [onClose]);

  // One tap: the link opens WhatsApp (the anchor does that on its own); this
  // records the tap and asks the server to suppress the automation for her.
  // A failed mark is counted and shown, never hidden - the cost of a hidden
  // failure is the client hearing from her twice.
  const tapped = useCallback((client) => {
    setDone((d) => new Set(d).add(client.id));
    fetch('/api/clients/lapsed/mark', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientIds: [client.id] }),
    })
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (!res.ok || !json || !json.success) setMarkFailed((n) => n + 1);
      })
      .catch(() => setMarkFailed((n) => n + 1));
  }, []);

  if (!open) return null;

  const th = { textAlign: 'right', fontSize:"var(--t-sm)", fontWeight: 700, color: 'var(--ink-3)', padding: '7px 9px', whiteSpace: 'nowrap', borderBottom: '1px solid var(--line-2)' };
  const td = { fontSize:"var(--t-sm)", color: 'var(--ink)', padding: '8px 9px', borderBottom: '1px solid var(--line)', whiteSpace: 'nowrap' };

  return (
    <Sheet open onClose={close} width={880} zIndex={5100} ariaLabel={tr("לקוחות שמזמן לא הגיעו")}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 4 }}>
          <div>
            <h3 className="serif" style={{ fontSize:"var(--t-xl)", fontWeight: 600, color: 'var(--ink)' }}>{tr("לקוחות שמזמן לא הגיעו")}</h3>
            <p style={{ fontSize:"var(--t-sm)", color: 'var(--ink-3)', marginTop: 3, lineHeight: 1.6 }}>
              {stage === 'compose'
                ? tr("לחיצה על לקוחה פותחת את השיחה בוואטסאפ שלך עם ההודעה מוכנה. את רק שולחת.")
                : tr("הרשימה מסודרת לפי משך ההיעדרות. את בוחרת למי לפנות.")}
            </p>
          </div>
          <button type="button" onClick={close} aria-label={tr("סגירה")}
            style={{ background: 'none', border: 'none', fontSize:"var(--t-xl)", color: 'var(--ink-3)', cursor: 'pointer', lineHeight: 1, padding: 4 }}>×</button>
        </div>

        {/* ── threshold ── */}
        {stage === 'list' && (
          <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', margin: '14px 0 10px', alignItems: 'center' }}>
            <span style={{ fontSize:"var(--t-sm)", fontWeight: 700, color: 'var(--ink)' }}>{tr("לא הגיעו מעל")}</span>
            {presets.map((p) => (
              <button key={p.days} type="button" onClick={() => { if (p.days === days) return; setData(null); setLoadError(''); setSelected(new Set()); setDays(p.days); }}
                style={{
                  fontSize:"var(--t-sm)", padding: '6px 13px', borderRadius:"var(--r-lg)", cursor: 'pointer',
                  border: `1px solid ${days === p.days ? pc : 'var(--line-2)'}`,
                  background: days === p.days ? pc : 'var(--surface)',
                  color: days === p.days ? 'var(--surface)' : 'var(--ink-2)',
                  fontWeight: days === p.days ? 700 : 400, fontFamily: 'inherit',
                }}>
                {trv(p.label)}
              </button>
            ))}
          </div>
        )}

        {loading && <p style={{ fontSize:"var(--t-sm)", color: 'var(--ink-2)', marginTop: 12 }}><Spinner inline label={tr("טוענת")}/></p>}

        {/* couldn't load - NOT the same as an empty list */}
        {loadError && (
          <div style={{ marginTop: 12, padding: '11px 13px', borderRadius:"var(--r-sm)", background: 'var(--brand-cream, #FBF8F1)', border: '1px solid var(--line-2)' }}>
            <p style={{ fontSize:"var(--t-sm)", fontWeight: 700, color: 'var(--danger)', marginBottom: 3 }}>{tr("לא הצלחנו לטעון")}</p>
            <p style={{ fontSize:"var(--t-sm)", color: 'var(--ink-2)', lineHeight: 1.6, marginBottom: 9 }}>{loadError}</p>
            <button type="button" onClick={() => { setLoadError(''); setData(null); setReloadToken((t) => t + 1); }}
              style={{ fontSize:"var(--t-sm)", padding: '7px 15px', borderRadius:"var(--r-lg)", border: `1px solid ${pc}`, background: 'var(--surface)', color: pc, cursor: 'pointer', fontFamily: 'inherit', fontWeight: 700 }}>
              {tr("נסי שוב")}
            </button>
          </div>
        )}

        {/* genuinely empty */}
        {!loading && !loadError && data && rows.length === 0 && (
          <div style={{ marginTop: 14, padding: '15px 16px', borderRadius:"var(--r-md)", background: 'var(--surface-2)', border: '1px solid var(--line-2)' }}>
            <p style={{ fontSize:"var(--t-md)", color: 'var(--ink-2)', lineHeight: 1.7 }}>
              {noPhone > 0 && data.noConsent === 0
                ? tr("יש {0} לקוחות שלא הגיעו מעל {1} ימים, אבל אין להן מספר טלפון בכרטיס, ולכן אין למי לשלוח מכאן.", [noPhone, days])
                : data.noConsent > 0
                ? tr("אין כרגע לקוחות להצעה: {0} לקוחות שלא הגיעו מעל {1} ימים עוד לא הסכימו לקבל עדכונים ומבצעים (או ביקשו הסרה).", [data.noConsent, days])
                : <>{tr("אין לקוחות שלא הגיעו מעל")} {days} {tr("ימים. 🎉")}</>}
            </p>
          </div>
        )}

        {!loading && !loadError && data && rows.length > 0 && stage === 'list' && (
          <>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '4px 0 10px' }}>
              <Stat label={tr("לא הגיעו")} value={data.total} />
              <Stat label={tr("עם טלפון")} value={data.withPhone} tone={data.withPhone ? 'ok' : 'warn'} />
              <Stat label={tr("כבר נשלחה פנייה")} value={data.alreadyMessaged} />
              <Stat label={tr("נבחרו")} value={selected.size} tone={selected.size ? 'ok' : undefined} />
            </div>
            {noPhone > 0 && (
              <p style={{ fontSize: 'var(--t-xs)', color: 'var(--ink-3)', lineHeight: 1.6, margin: '0 0 10px' }}>
                {noPhone} {tr("לקוחות נוספות לא ברשימה: אין להן מספר טלפון בכרטיס.")}
              </p>
            )}
            {data.noConsent > 0 && (
              <p style={{ fontSize: 'var(--t-xs)', color: 'var(--ink-3)', lineHeight: 1.6, margin: '0 0 10px' }}>
                {data.noConsent} {tr("לקוחות נוספות לא ברשימה: הן לא הסכימו לקבל עדכונים ומבצעים, או ביקשו הסרה.")}
                {' '}{tr("כדי שיופיעו כאן, אפשר לבקש מהן הסכמה בביקור הבא ולסמן אותה בכרטיס הלקוחה.")}
              </p>
            )}

            <div style={{ maxHeight: 300, overflowY: 'auto', border: '1px solid var(--line-2)', borderRadius:"var(--r-sm)", marginBottom: 12 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead style={{ position: 'sticky', top: 0, background: 'var(--surface)' }}>
                  <tr>
                    <th style={{ ...th, width: 34 }}>
                      <input type="checkbox" checked={allSelected} onChange={toggleAll} aria-label={tr("בחירת הכל")} />
                    </th>
                    <th style={th}>{tr("שם")}</th>
                    <th style={th}>{tr("ביקור אחרון")}</th>
                    <th style={th}>{tr("לפני")}</th>
                    <th style={th}>{tr("סטטוס")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} style={{ opacity: r.hasPhone ? 1 : 0.55 }}>
                      <td style={td}>
                        <input
                          type="checkbox"
                          checked={selected.has(r.id)}
                          disabled={!r.hasPhone}
                          onChange={() => toggle(r.id)}
                          aria-label={tr("בחירת {0}", [r.name])}
                        />
                      </td>
                      <td style={td}>{r.name || '—'}</td>
                      <td style={td}>{r.lastVisit}</td>
                      <td style={td}>{formatGap(r.daysSince)}</td>
                      <td style={{ ...td, fontSize:"var(--t-xs)", color: 'var(--ink-3)' }}>
                        {!r.hasPhone ? tr("אין טלפון") : r.alreadyMessaged ? tr("כבר נשלחה פנייה") : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <label htmlFor="lapsed-msg" style={{ fontSize:"var(--t-sm)", fontWeight: 700, color: 'var(--ink)', display: 'block', marginBottom: 6 }}>
              {tr("ההודעה")}
            </label>
            <textarea
              id="lapsed-msg"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={4}
              style={{ width: '100%', border: '1px solid var(--line-2)', borderRadius:"var(--r-sm)", padding: '10px 12px', fontSize:"var(--t-sm)", fontFamily: 'inherit', lineHeight: 1.7, color: 'var(--ink)', background: 'var(--surface-2)', resize: 'vertical', outline: 'none' }}
            />
            {(chosen[0] || rows[0]) && (
              <p data-testid="winback-preview" style={{ fontSize:"var(--t-xs)", color: 'var(--ink-2)', background: 'var(--surface-2)', border: '1px solid var(--line)', borderRadius:"var(--r-sm)", padding: '8px 10px', marginTop: 8, lineHeight: 1.7, whiteSpace: 'pre-line' }}>
                {'כך זה ייראה אצל ' + ((chosen[0] || rows[0]).name || 'הלקוחה') + ':\n'}{personaliseWinback(message.trim(), (chosen[0] || rows[0]).name)}
              </p>
            )}
            <p style={{ fontSize:"var(--t-xs)", color: 'var(--ink-3)', marginTop: 6, lineHeight: 1.6 }}>
              {tr("ההודעה נשלחת מהוואטסאפ שלך, לקוחה אחת בכל לחיצה. פתיחה ב\"שלום!\" מקבלת את שם הלקוחה. מי שתשלחי לה כאן לא תקבל גם את הפנייה האוטומטית.")}
            </p>
          </>
        )}

        {/* ── compose: one tap per client ── */}
        {stage === 'compose' && (
          <div style={{ marginTop: 10 }}>
            <p style={{ fontSize:"var(--t-xs)", color: 'var(--ink-3)', fontWeight: 600, marginBottom: 6 }}>
              {chosen.length} {tr("לקוחות")}{done.size > 0 ? tr(" · נשלחו {0}", [done.size]) : ''}
            </p>
            <div style={{ border: '1px solid var(--line-2)', borderRadius:"var(--r-sm)", marginBottom: 12, maxHeight: 360, overflowY: 'auto' }}>
              {chosen.map((c, i) => {
                const href = waLink(c.phone, personaliseWinback(message.trim(), c.name));
                const isDone = done.has(c.id);
                return (
                  <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 12px', borderTop: i === 0 ? 'none' : '1px solid var(--line)' }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize:"var(--t-sm)", fontWeight: 600, color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name || tr("(ללא שם)")}</p>
                      <p style={{ fontSize:"var(--t-xs)", color: 'var(--ink-3)', direction: 'ltr', textAlign: 'right' }}>{c.phone}</p>
                    </div>
                    {href ? (
                      <a href={href} target="_blank" rel="noreferrer" onClick={() => tapped(c)} className="primary-btn"
                        style={{ background: isDone ? 'var(--surface-2)' : '#25D366', color: isDone ? 'var(--ink-3)' : '#fff', padding: '8px 14px', fontSize:"var(--t-sm)", textDecoration: 'none', whiteSpace: 'nowrap', borderRadius:"var(--r-sm)" }}>
                        {isDone ? tr("✓ נשלח") : tr("שליחה בוואטסאפ")}
                      </a>
                    ) : (
                      <span style={{ fontSize:"var(--t-xs)", color: 'var(--danger)' }}>{tr("מספר לא תקין")}</span>
                    )}
                  </div>
                );
              })}
            </div>
            {markFailed > 0 && (
              <p style={{ fontSize:"var(--t-sm)", color: 'var(--danger)', lineHeight: 1.6, marginBottom: 8 }}>
                {tr("שימי לב: לא הצלחנו לסמן")} {markFailed} {tr("לקוחות, וייתכן שיקבלו גם את הפנייה האוטומטית.")}
              </p>
            )}
          </div>
        )}

        {/* ── actions ── */}
        <div style={{ display: 'flex', gap: 9, justifyContent: 'flex-start', marginTop: 4, flexWrap: 'wrap' }}>
          <button type="button" onClick={stage === 'compose' ? () => setStage('list') : close}
            style={{ fontSize:"var(--t-sm)", padding: '9px 17px', borderRadius:"var(--r-lg)", border: '1px solid var(--line-2)', background: 'var(--surface)', color: 'var(--ink-2)', cursor: 'pointer', fontFamily: 'inherit' }}>
            {stage === 'compose' ? tr("חזרה לרשימה") : tr("סגירה")}
          </button>

          {stage === 'list' && rows.length > 0 && (
            <button
              type="button"
              disabled={selected.size === 0 || !message.trim()}
              onClick={() => setStage('compose')}
              className="primary-btn"
              style={{ fontSize:"var(--t-sm)", padding: '9px 20px', borderRadius:"var(--r-lg)", border: 'none', background: selected.size ? pcGrad : 'var(--line-2)', color: 'var(--surface)', cursor: selected.size ? 'pointer' : 'default', fontFamily: 'inherit', fontWeight: 700, boxShadow: selected.size ? "var(--shadow-accent)" : 'none' }}>
              {tr("המשיכי לשליחה (")}{selected.size})
            </button>
          )}

          {stage === 'compose' && (
            <button type="button" onClick={close} className="primary-btn"
              style={{ fontSize:"var(--t-sm)", padding: '9px 20px', borderRadius:"var(--r-lg)", border: 'none', background: pcGrad, color: 'var(--surface)', cursor: 'pointer', fontFamily: 'inherit', fontWeight: 700, boxShadow:"var(--shadow-accent)" }}>
              {tr("סיימתי")}
            </button>
          )}
        </div>
    </Sheet>
  );
}

function formatGap(days) {
  if (days >= 365) {
    const y = Math.floor(days / 365);
    const m = Math.floor((days % 365) / 30);
    return m ? `${y} שנים ו־${m} חודשים` : y === 1 ? 'שנה' : `${y} שנים`;
  }
  if (days >= 60) return `${Math.floor(days / 30)} חודשים`;
  return `${days} ימים`;
}

function Stat({ label, value, tone }) {
  const color = tone === 'ok' ? 'var(--ok, #2E7D5B)' : tone === 'warn' ? 'var(--danger)' : 'var(--ink)';
  return (
    <div style={{ border: '1px solid var(--line-2)', borderRadius:"var(--r-sm)", padding: '7px 12px', background: 'var(--surface-2)', minWidth: 86 }}>
      <div style={{ fontSize:"var(--t-sm)", color: 'var(--ink-3)', fontWeight: 700 }}>{trv(label)}</div>
      <div style={{ fontSize:"var(--t-lg)", fontWeight: 700, color }}>{value}</div>
    </div>
  );
}
