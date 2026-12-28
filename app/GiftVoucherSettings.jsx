'use client';
// app/GiftVoucherSettings.jsx
//
// Settings > העסק שלי: gift vouchers. OPTIONAL: they already work with nothing set (₪200 / ₪300 / ₪500, 12 months, online when
// Grow is connected, the elegant design in her colours). Here she can change the amounts, offer treatments, the validity, a
// personal note, and the DESIGN: a ready template (elegant, floral, minimal, festive, birthday), her colours, a background
// (presets, or her own photo through the same public-bucket upload her branding images use), the headline and the font.
// Stored in automations.gift_vouchers and validated again by the settings save (lib/giftVouchers.ts sanitizeVoucherAutomations).
// Shown only when gift vouchers are on and installed (beautyos.jsx + useVouchersReady).
import { useState } from 'react';
import { voucherConfig, voucherStored, MIN_AMOUNT, MAX_AMOUNT, MAX_NOTE } from '@/lib/giftVouchers';
import {
  TEMPLATES, TEMPLATE_LABELS, BACKGROUNDS, BACKGROUND_LABELS, FONTS, FONT_LABELS, MAX_HEADLINE, voucherLook, templatePreset, storageHostOf,
} from '@/lib/giftVoucherDesign';
import { resizeImage, IMAGE_PRESETS, notUploadable, MAX_SOURCE_BYTES, TOO_LARGE_SOURCE_HE } from '@/lib/imageResize';
import { PUBLIC_BUCKET } from '@/lib/clientImages';
import { supabase } from './supabase';
import VoucherArt from './VoucherArt';
import { useVouchersReady } from './useVouchersReady';
import { useDeployFlags } from './useDeployFlags';
import { tr, trv, getActiveLang } from "@/lib/i18n/tr";

// Selling online needs Grow. While the Grow screens are off for her business, the online switch and every word about paying online
// are hidden (2026-11-09 owner rule). Her stored choice is untouched and comes back with Grow.
export const GV_ON_TEXT = {
  grow: 'השוברים פועלים אצלך: את מוכרת ומממשת בקופה, ואם Grow מחובר אפשר לקנות גם אונליין מהדף שלך. כאן אפשר לשנות סכומים, טיפולים, תוקף ועיצוב, אם רוצים.',
  noGrow: 'השוברים פועלים אצלך: את מוכרת ומממשת בקופה. כאן אפשר לשנות סכומים, טיפולים, תוקף ועיצוב, אם רוצים.',
};

const VALIDITY = [60, 84, 120]; // five years at least (lib/giftVouchers.ts MIN_VALIDITY_MONTHS)
const HOST = storageHostOf(process.env.NEXT_PUBLIC_SUPABASE_URL);

export default function GiftVoucherSettings({ automations, services, pc, pcTint, onChange, tenantId, brandPrimary, businessName, logoUrl, toast }) {
  const { ready } = useVouchersReady(true);
  const { grow } = useDeployFlags();
  const autos = automations && typeof automations === 'object' ? automations : {};
  const cfg = voucherConfig({ automations: autos }, tenantId, HOST);
  const [add, setAdd] = useState('');
  // What she is typing, as typed: the stored copy is cleaned (spaces collapsed and trimmed), which would eat the space she just typed.
  const [note, setNote] = useState(cfg.note);
  const [headline, setHeadline] = useState(cfg.design.headline);
  const [open, setOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  if (ready !== true) return null;

  const set = (patch) => onChange({ ...autos, gift_vouchers: voucherStored({ ...cfg, ...patch }, tenantId, HOST) });
  const setDesign = (patch) => set({ design: { ...cfg.design, ...patch } });
  const priced = (services || []).filter((s) => s && s.active !== false && Number(s.price) >= MIN_AMOUNT && Number(s.price) <= MAX_AMOUNT);
  const look = voucherLook(cfg.design, brandPrimary, getActiveLang());
  const sample = { title: `₪${cfg.amounts[1] || cfg.amounts[0] || 300}`, recipientName: 'דנה', message: tr("מגיע לך פינוק 💕"), fromName: 'מיכל', code: 'K7M4-X9Q2', businessName, logoUrl };

  const chip = (on) => ({ padding: '8px 12px', minHeight: 40, borderRadius: 'var(--r-full)', border: `1px solid ${on ? pc : 'var(--line-2)'}`, background: on ? pcTint : 'transparent', color: 'var(--ink)', fontWeight: on ? 700 : 500, fontSize: 'var(--t-sm)', cursor: 'pointer', fontFamily: 'inherit' });
  const inp = { boxSizing: 'border-box', border: '1px solid var(--line-2)', borderRadius: 'var(--r-sm)', padding: '10px 12px', fontSize: 16, fontFamily: 'inherit', outline: 'none', background: 'var(--surface-2)', color: 'var(--ink)', minHeight: 44 };
  const label = { fontSize: 'var(--t-sm)', fontWeight: 700, color: 'var(--ink)', margin: '14px 0 6px' };
  const addAmount = () => {
    const n = Math.round(Number(add));
    if (!(n >= MIN_AMOUNT && n <= MAX_AMOUNT)) return;
    set({ amounts: [...cfg.amounts, n] });
    setAdd('');
  };
  // Her own background photo: the branding upload path (public bucket, HER folder), resized in the browser first.
  const upload = async (file) => {
    if (!file || !tenantId) return;
    if (file.size > MAX_SOURCE_BYTES) { toast?.(TOO_LARGE_SOURCE_HE, 'error'); return; }
    setUploading(true);
    try {
      const blob = await resizeImage(file, IMAGE_PRESETS.gallery);
      const why = notUploadable(blob);
      if (why) { toast?.(why, 'error'); return; }
      const path = `${tenantId}/branding/voucher_bg_${Date.now()}.jpg`;
      const { error } = await supabase.storage.from(PUBLIC_BUCKET).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
      if (error) { toast?.('לא הצלחנו להעלות את התמונה, נסי שוב', 'error'); return; }
      const url = supabase.storage.from(PUBLIC_BUCKET).getPublicUrl(path)?.data?.publicUrl || '';
      setDesign({ background: 'image', image: url });
      toast?.('התמונה עלתה. שמרי את ההגדרות כדי שתופיע בשובר.');
    } finally { setUploading(false); }
  };

  return (
    <div className="glass-card" data-testid="gift-voucher-settings" style={{ padding: '14px 16px', marginBottom: 14 }}>
      {/* HER switch (automations.gift_vouchers.enabled, a key the settings save lets her write; the platform flag is separate). */}
      <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 44, cursor: 'pointer' }}>
        <span style={{ fontSize: 'var(--t-md)', fontWeight: 700, color: 'var(--ink)' }}>{tr("שוברי מתנה")}</span>
        <input type="checkbox" role="switch" data-testid="gv-enabled" aria-label={tr("שוברי מתנה")} checked={cfg.enabled} onChange={() => set({ enabled: !cfg.enabled })} style={{ width: 22, height: 22, accentColor: pc }} />
      </label>
      <p style={{ fontSize: 'var(--t-sm)', color: 'var(--ink-2)', lineHeight: 1.65, margin: 0 }}>
        {cfg.enabled
          ? GV_ON_TEXT[grow ? 'grow' : 'noGrow']
          : tr("מכירת שוברים כבויה: אין מכירה בקופה, אין כפתור בדף שלך ואין כרטיס בתוכן. שוברים שכבר נמכרו ממשיכים לעבוד, ומממשים אותם בקופה כרגיל.")}
      </p>
      {!open ? (
        <button type="button" data-testid="gv-edit" style={{ ...chip(false), marginTop: 10 }} onClick={() => setOpen(true)}>{tr("עריכת השוברים והעיצוב")}</button>
      ) : (
        <>
          {grow && (<>
          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 44, marginTop: 10, cursor: 'pointer' }}>
            <span style={{ fontSize: 'var(--t-sm)', fontWeight: 700, color: 'var(--ink)' }}>{tr("מכירה אונליין בדף העסק")}</span>
            <input type="checkbox" role="switch" data-testid="gv-online" aria-label={tr("מכירה אונליין בדף העסק")} checked={cfg.online} onChange={() => set({ online: !cfg.online })} style={{ width: 22, height: 22, accentColor: pc }} />
          </label>
          <p style={{ fontSize: 'var(--t-xs)', color: 'var(--ink-3)', lineHeight: 1.6, margin: 0 }}>{tr("כשזה פועל ו-Grow מחובר, קונים ומשלמים בדף שלך, והשובר נוצר רק אחרי ש-Grow מאשר את התשלום. כבוי: הדף מציע לקנות שובר אצלך בעסק.")}</p>
          </>)}

          {/* ── Design ─────────────────────────────────────────── */}
          <p style={label}>{tr("עיצוב השובר")}</p>
          <div data-testid="gv-templates" role="radiogroup" aria-label={tr("תבנית")} style={{ display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 6 }}>
            {TEMPLATES.map((t) => {
              const on = cfg.design.template === t;
              const preview = voucherLook({ ...templatePreset(t), color: cfg.design.color }, brandPrimary, getActiveLang());
              return (
                <button key={t} type="button" role="radio" aria-checked={on} onClick={() => { setHeadline(''); setDesign({ ...templatePreset(t), color: cfg.design.color, accent: null }); }}
                  style={{ flex: '0 0 auto', background: 'none', border: `2px solid ${on ? pc : 'transparent'}`, borderRadius: 16, padding: 3, cursor: 'pointer', fontFamily: 'inherit' }}>
                  <VoucherArt lang={getActiveLang()} look={preview} width={96} content={{ title: '₪300' }} />
                  <span style={{ display: 'block', fontSize: 'var(--t-xs)', fontWeight: on ? 700 : 500, color: 'var(--ink)', marginTop: 4 }}>{trv(TEMPLATE_LABELS[t])}</span>
                </button>
              );
            })}
          </div>

          <div data-testid="gv-preview" style={{ display: 'flex', justifyContent: 'center', margin: '10px 0 4px' }}>
            <VoucherArt lang={getActiveLang()} look={look} width={260} content={sample} />
          </div>

          <p style={label}>{tr("צבעים")}</p>
          <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 'var(--t-sm)', color: 'var(--ink-2)' }}>
              <input type="color" aria-label={tr("צבע ראשי")} value={cfg.design.color || brandPrimary || '#B5838D'} onChange={(e) => setDesign({ color: e.target.value })} style={{ width: 40, height: 40, border: 'none', background: 'none', padding: 0 }} /> {tr("ראשי")}
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 'var(--t-sm)', color: 'var(--ink-2)' }}>
              <input type="color" aria-label={tr("צבע משני")} value={cfg.design.accent || look.accent} onChange={(e) => setDesign({ accent: e.target.value })} style={{ width: 40, height: 40, border: 'none', background: 'none', padding: 0 }} /> {tr("משני")}
            </label>
            {(cfg.design.color || cfg.design.accent) && <button type="button" style={chip(false)} onClick={() => setDesign({ color: null, accent: null })}>{tr("חזרה לצבעי העסק")}</button>}
          </div>

          <p style={label}>{tr("רקע")}</p>
          <div role="radiogroup" aria-label={tr("רקע")} style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {BACKGROUNDS.filter((b) => b !== 'image' || cfg.design.image).map((b) => (
              <button key={b} type="button" role="radio" aria-checked={cfg.design.background === b} style={chip(cfg.design.background === b)} onClick={() => setDesign({ background: b })}>{trv(BACKGROUND_LABELS[b])}</button>
            ))}
            <label style={{ ...chip(false), display: 'inline-flex', alignItems: 'center', cursor: uploading ? 'wait' : 'pointer' }}>
              {uploading ? tr("מעלה…") : tr("העלאת תמונה")}
              <input type="file" accept="image/jpeg,image/png" aria-label={tr("תמונת רקע")} style={{ display: 'none' }} disabled={uploading} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; upload(f); }} />
            </label>
          </div>

          <p style={label}>{tr("כותרת")}</p>
          <input value={headline} onChange={(e) => { setHeadline(e.target.value); setDesign({ headline: e.target.value }); }} maxLength={MAX_HEADLINE} placeholder={trv(look.headline)} aria-label={tr("כותרת השובר")} style={{ ...inp, width: '100%' }} />

          <p style={label}>{tr("גופן")}</p>
          <div role="radiogroup" aria-label={tr("גופן")} style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {FONTS.map((f) => <button key={f} type="button" role="radio" aria-checked={cfg.design.font === f} style={chip(cfg.design.font === f)} onClick={() => setDesign({ font: f })}>{trv(FONT_LABELS[f])}</button>)}
          </div>

          {/* ── What she sells ─────────────────────────────────── */}
          <p style={label}>{tr("סכומים")}</p>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            {cfg.amounts.map((a) => (
              <button key={a} type="button" aria-label={tr("הסרת ₪{0}", [a])} style={chip(true)} onClick={() => set({ amounts: cfg.amounts.filter((x) => x !== a) })}>₪{a.toLocaleString('he-IL')} ✕</button>
            ))}
            {cfg.amounts.length < 6 && (
              <span style={{ display: 'inline-flex', gap: 6 }}>
                <input value={add} onChange={(e) => setAdd(e.target.value.replace(/\D/g, ''))} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addAmount(); } }} inputMode="numeric" placeholder="₪" aria-label={tr("סכום חדש")} style={{ ...inp, width: 84, direction: 'ltr', textAlign: 'right' }} />
                <button type="button" style={chip(false)} onClick={addAmount}>{tr("הוספה")}</button>
              </span>
            )}
          </div>

          {priced.length > 0 && (
            <>
              <p style={label}>{tr("שובר לטיפול (לא חובה)")}</p>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {priced.slice(0, 30).map((s) => {
                  const id = String(s.id);
                  const on = cfg.services.includes(id);
                  return <button key={id} type="button" role="checkbox" aria-checked={on} style={chip(on)} onClick={() => set({ services: on ? cfg.services.filter((x) => x !== id) : [...cfg.services, id] })}>{s.name} · ₪{Math.round(Number(s.price))}</button>;
                })}
              </div>
            </>
          )}

          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 14 }}>
            <span style={{ fontSize: 'var(--t-sm)', fontWeight: 700, color: 'var(--ink)' }}>{tr("תוקף השובר")}</span>
            <select value={cfg.validityMonths} onChange={(e) => set({ validityMonths: Number(e.target.value) })} aria-label={tr("תוקף השובר")} style={{ ...inp, padding: '0 10px' }}>
              {[...new Set([...VALIDITY, cfg.validityMonths])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m} {tr("חודשים")}</option>)}
            </select>
          </label>

          <p style={label}>{tr("מילה אישית בדף השובר")}</p>
          <textarea value={note} onChange={(e) => { const t = e.target.value.slice(0, MAX_NOTE); setNote(t); set({ note: t }); }} maxLength={MAX_NOTE} rows={2} placeholder={tr("למשל: מחכה לפנק אותך, תאמי איתי תור בוואטסאפ")} aria-label={tr("מילה אישית בדף השובר")} style={{ ...inp, width: '100%', resize: 'vertical' }} />
          <p style={{ fontSize: 'var(--t-xs)', color: 'var(--ink-3)', lineHeight: 1.6, margin: '6px 0 0' }}>
            {tr("שובר שנמכר נספר בהכנסות ביום המכירה. כשמממשים אותו בקופה הוא יורד מהתשלום ולא נספר שוב, ומכירת שובר לא נחשבת ביקור בכרטיסיית הנאמנות.")}
          </p>
        </>
      )}
    </div>
  );
}
