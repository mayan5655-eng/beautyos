'use client';

// app/CampaignTemplateWizard.jsx
//
// "קמפיין חדש מתבנית" (stage 3 of "המודעות שלי", docs/specs/campaign-templates.md). Shown ONLY when
// campaignTemplatesVisible() is on for her business; the routes answer 404 otherwise.
//
// She picks four things: a template (and the ad's language), a picture or video, the area (city + radius) and a daily
// amount from fixed choices. Then a summary of EXACTLY what will be created, and:
//   1. "צרי את הקמפיין (מושהה)" creates everything PAUSED in her ad account. Nothing spends.
//   2. Only then, a second, separate approval: she ticks "אני מאשרת הוצאה של עד X ₪ ביום" and presses "הפעילי".
//      The server checks the amount she saw against Meta's ad set once more before it switches anything on.
// Leaving after step 1 leaves a paused campaign she can switch on or delete in Ads Manager.

import { useEffect, useMemo, useRef, useState } from 'react';
import Sheet from './Sheet';
import Spinner from './Spinner';
import { supabase } from './supabase';
import { PRIVATE_BUCKET } from '@/lib/clientImages';
import { toInstagramJpeg } from './design/contentMedia';
import { TEMPLATES, BUDGET_CHOICES, DEFAULT_BUDGET, RADIUS_CHOICES, DEFAULT_RADIUS, fillCopy, cleanPrice, MIN_PRICE, MAX_PRICE } from '@/lib/campaignTemplates';
import { tr, uiDir, getActiveLang } from '@/lib/i18n/tr';

const MAX_VIDEO_BYTES = 200 * 1024 * 1024;


// Every code a template route can answer with, as a sentence.
const codeTexts = () => ({
  not_connected: tr('עמוד הפייסבוק לא מחובר. חברי אותו בהגדרות.'),
  token_expired: tr('החיבור לפייסבוק פג. צריך להתחבר מחדש.'),
  needs_create_permission: tr('כדי ליצור קמפיין צריך לאשר לקלמיה הרשאה ליצירת מודעות. התחברי מחדש ואשרי.'),
  no_ad_account: tr('לא מצאנו חשבון מודעות שלך.'),
  account_disabled: tr('חשבון המודעות חסום בפייסבוק.'),
  account_unpaid: tr('יש בחשבון המודעות תשלום שלא עבר.'),
  account_review: tr('חשבון המודעות בבדיקה של פייסבוק.'),
  account_closed: tr('חשבון המודעות סגור.'),
  no_payment_method: tr('אין אמצעי תשלום בחשבון המודעות. צריך להוסיף אחד בפייסבוק קודם.'),
  currency: tr('חשבון המודעות לא מוגדר בשקלים, אז אי אפשר להשתמש כאן בתקציבים בשקלים.'),
  rate_limited: tr('פייסבוק ביקש להאט. נסי שוב בעוד כמה דקות.'),
  video_processing: tr('פייסבוק עדיין מעבד את הסרטון. נסי שוב בעוד דקה.'),
  media_missing: tr('לא מצאנו את הקובץ שהעלית. העלי אותו שוב.'),
  bad_media: tr('הקובץ לא מתאים. צריך תמונה (JPG או PNG) או סרטון (MP4 או MOV).'),
  bad_city: tr('בחרי עיר מהרשימה.'),
  bad_budget: tr('בחרי תקציב יומי מהאפשרויות.'),
  bad_price: tr('המחיר לא תקין. בדקי אותו בצעד הראשון.'),
  bad_whatsapp: tr('לעמוד שלך לא מחובר וואטסאפ, אז המודעה תשתמש בטופס פרטים.'),
  budget_changed: tr('התקציב בפייסבוק שונה מזה שאישרת. לא הפעלנו כלום. בדקי שוב את הסכום.'),
  budget_over_cap: tr('התקציב היומי גבוה מהמותר כאן, אז לא הפעלנו כלום.'),
  not_made_here: tr('אפשר להפעיל מכאן רק קמפיין שנוצר בקלמיה.'),
  not_yours: tr('הקמפיין לא נמצא באף חשבון מודעות שלך.'),
  meta_refused: tr('פייסבוק סירב לבקשה. שום דבר לא הופעל ולא חויב. אפשר לנסות שוב או לבדוק במנהל המודעות.'),
  error: tr('משהו השתבש. נסי שוב.'),
  lead_tos: tr('לפני מודעת לידים ראשונה, פייסבוק מבקש שהעמוד שלך יאשר פעם אחת את תנאי מודעות הלידים. לוקח דקה.'),
});
const codeText = (c) => { const t = codeTexts(); return t[c] || t[String(c || '').startsWith('bad_') ? 'error' : 'meta_refused']; };

const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json().catch(() => ({ ok: false, code: 'error' })));

export default function CampaignTemplateWizard({ open, onClose, tenantId, adAccountId, pc, pcDeep, pcTint, pcGrad, onChanged }) {
  const [step, setStep] = useState(1);
  const [check, setCheck] = useState(null);          // /check answer
  const [checkErr, setCheckErr] = useState('');
  const [templateId, setTemplateId] = useState(TEMPLATES[0].id);
  const [lang, setLang] = useState(getActiveLang() === 'ar' ? 'ar' : 'he');
  const [media, setMedia] = useState(null);           // { kind, path, previewUrl }
  const [uploading, setUploading] = useState(false);
  const [mediaErr, setMediaErr] = useState('');
  const [q, setQ] = useState('');
  const [cities, setCities] = useState([]);
  const [city, setCity] = useState(null);
  const [radius, setRadius] = useState(DEFAULT_RADIUS);
  const [budget, setBudget] = useState(DEFAULT_BUDGET);
  const [price, setPrice] = useState('');            // her intro price, optional (only templates with a priced version)
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [tosUrl, setTosUrl] = useState('');           // set when Meta asks her Page to accept the Lead Ads terms
  const [created, setCreated] = useState(null);       // { campaignId, adAccountId, dailyBudget }
  const [agree, setAgree] = useState(false);
  const [active, setActive] = useState(false);
  const fileRef = useRef(null);
  // Which of HER ad accounts pays: starts as the one chosen in "המודעות שלי", and she can change it here (the server only
  // accepts an account that is hers).
  const [acct, setAcct] = useState(adAccountId || '');
  const [pageId, setPageId] = useState('');
  useEffect(() => { if (open) setAcct(adAccountId || ''); }, [open, adAccountId]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setCheck(null); setCheckErr('');
    const qs = new URLSearchParams();
    if (acct) qs.set('adAccountId', acct);
    if (pageId) qs.set('pageId', pageId);
    fetch(`/api/ads/templates/check?${qs.toString()}`)
      .then((r) => r.json()).then((d) => { if (!alive) return; if (d.ok) setCheck(d); else setCheckErr(d.code || 'error'); })
      .catch(() => alive && setCheckErr('error'));
    return () => { alive = false; };
  }, [open, acct, pageId]);

  // City search, a little after she stops typing.
  useEffect(() => {
    if (city || q.trim().length < 2) { setCities([]); return; }
    const t = setTimeout(() => {
      fetch(`/api/ads/templates/cities?q=${encodeURIComponent(q.trim())}&lang=${lang}`).then((r) => r.json())
        .then((d) => setCities(d.ok ? d.cities : [])).catch(() => setCities([]));
    }, 350);
    return () => clearTimeout(t);
  }, [q, city, lang]);

  const template = TEMPLATES.find((t) => t.id === templateId);
  const priceNum = template.priced ? cleanPrice(price) : null;
  const priceBad = !!template.priced && String(price).trim() !== '' && priceNum === null;
  const copy = useMemo(() => fillCopy(template, lang, check?.businessName || '', city?.name || q || '…', priceNum), [template, lang, check, city, q, priceNum]);
  const blocked = check && check.blocker;
  const adDir = lang === 'en' ? 'ltr' : 'rtl';

  async function pickFile(file) {
    setMediaErr('');
    if (!file || !tenantId) return;
    const isVideo = /^video\/(mp4|quicktime)$/.test(file.type) || /\.(mp4|mov)$/i.test(file.name);
    const isImage = /^image\/(jpeg|png)$/.test(file.type);
    if (!isVideo && !isImage) { setMediaErr(tr('צריך תמונה (JPG או PNG) או סרטון (MP4 או MOV).')); return; }
    if (isVideo && file.size > MAX_VIDEO_BYTES) { setMediaErr(tr('הסרטון גדול מדי (עד 200MB).')); return; }
    setUploading(true);
    try {
      const id = `t${Date.now()}`;
      let blob = file, ext = 'jpg', contentType = 'image/jpeg';
      if (isImage) blob = await toInstagramJpeg(file);
      else { ext = /\.mov$/i.test(file.name) || file.type === 'video/quicktime' ? 'mov' : 'mp4'; contentType = ext === 'mov' ? 'video/quicktime' : 'video/mp4'; }
      const path = `${tenantId}/ads/${id}.${ext}`;
      const { error } = await supabase.storage.from(PRIVATE_BUCKET).upload(path, blob, { contentType });
      if (error) throw new Error('upload');
      setMedia({ kind: isVideo ? 'video' : 'image', path, previewUrl: URL.createObjectURL(blob) });
    } catch (e) {
      setMediaErr(e && e.message && e.message !== 'upload' ? e.message : tr('לא הצלחנו לשמור את הקובץ. נסי שוב.'));
    } finally { setUploading(false); }
  }

  async function createPaused() {
    setBusy(true); setErr('');
    const r = await post('/api/ads/templates/create', {
      adAccountId: check.adAccountId, pageId: check.page?.id, templateId, lang, dailyBudget: budget, radiusKm: radius,
      city: city && { key: city.key, name: city.name }, objective: 'leads', media: media && { kind: media.kind, path: media.path }, price: priceNum,
    });
    setBusy(false);
    if (!r.ok) { setErr(codeText(r.code) + (r.metaMessage ? ` ${tr('פייסבוק כתב:')} "${r.metaMessage}"` : '')); setTosUrl(r.code === 'lead_tos' ? r.leadTosUrl || '' : ''); return; }
    setCreated({ campaignId: r.campaignId, adAccountId: r.adAccountId, dailyBudget: r.dailyBudget });
    onChanged && onChanged();
  }

  async function activate() {
    if (!agree || !created) return;
    setBusy(true); setErr('');
    const r = await post('/api/ads/templates/activate', { campaignId: created.campaignId, dailyBudget: created.dailyBudget, confirm: true });
    setBusy(false);
    if (!r.ok) { setErr(codeText(r.code)); return; }
    setActive(true);
    onChanged && onChanged();
  }

  const close = () => { if (!busy && !uploading) { setStep(1); setCreated(null); setAgree(false); setActive(false); setErr(''); onClose && onClose(); } };
  const chip = (on) => ({ padding: '8px 14px', borderRadius: 'var(--r-lg)', border: `1px solid ${on ? pc : 'var(--line-2)'}`, background: on ? pcTint : 'var(--surface)', color: on ? pcDeep : 'var(--ink-2)', fontSize: 'var(--t-sm)', fontWeight: on ? 700 : 500, cursor: 'pointer', fontFamily: 'inherit' });
  const primary = { background: pcGrad, color: 'var(--pc-contrast)', padding: '11px 18px', fontSize: 'var(--t-sm)' };
  const back = { background: 'var(--surface)', color: 'var(--ink-2)', border: '1px solid var(--line-2)', padding: '11px 18px', fontSize: 'var(--t-sm)' };
  const box = { background: 'var(--surface-2)', border: '1px solid var(--line)', borderRadius: 'var(--r-md)', padding: '12px 14px', marginBottom: 12 };

  if (!open) return null;
  return (
    <Sheet open onClose={close} width={620} zIndex={5100} busy={busy || uploading} title={tr('קמפיין חדש מתבנית')} subtitle={created ? null : tr('שלב {0} מתוך 4', [step])}>
      <div data-testid="campaign-wizard" style={{ direction: uiDir() }}>
        {!check && !checkErr && <Spinner label={tr('בודקת את חשבון המודעות')} />}
        {checkErr && <p role="alert" style={{ color: '#B3261E', fontSize: 'var(--t-sm)' }}>{codeText(checkErr)}</p>}
        {['needs_create_permission', 'token_expired', 'not_connected'].includes(checkErr) && (
          <button className="primary-btn" data-testid="wizard-reconnect" onClick={() => { window.location.href = '/api/facebook/oauth/start?create=1'; }} style={{ marginTop: 8, padding: '9px 16px', background: '#1877F2', color: '#fff', fontSize: 'var(--t-sm)' }}>{tr('התחברי לפייסבוק ואשרי יצירת מודעות')}</button>
        )}
        {check && !created && (
          <div data-testid="wizard-account" style={{ background: 'var(--surface-2)', border: '1px solid var(--line)', borderRadius: 'var(--r-md)', padding: '10px 14px', marginBottom: 14, fontSize: 'var(--t-sm)', color: 'var(--ink-2)' }}>
            {(check.pages || []).length > 1 ? (
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                {tr('עמוד הפייסבוק שהמודעה תצא ממנו:')}
                <select data-testid="wizard-page" value={check.page?.id || ''} disabled={busy || step > 1} onChange={(e) => setPageId(e.target.value)}
                  style={{ border: '1px solid var(--line-2)', borderRadius: 'var(--r-md)', padding: '6px 10px', fontSize: 'var(--t-sm)', fontFamily: 'inherit', background: 'var(--surface)', color: 'var(--ink)', maxWidth: 280 }}>
                  {check.pages.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
            ) : <p style={{ margin: '0 0 6px' }}>{tr('עמוד הפייסבוק שהמודעה תצא ממנו: {0}', [check.page?.name || ''])}</p>}
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {tr('חשבון המודעות שישלם:')}
              <select data-testid="wizard-ad-account" value={check.adAccountId || ''} disabled={busy || step > 1} onChange={(e) => setAcct(e.target.value)}
                style={{ border: '1px solid var(--line-2)', borderRadius: 'var(--r-md)', padding: '6px 10px', fontSize: 'var(--t-sm)', fontFamily: 'inherit', background: 'var(--surface)', color: 'var(--ink)', maxWidth: 280 }}>
                {(check.adAccounts || []).map((a) => <option key={a.account_id} value={a.account_id}>{a.name} · {a.account_id}</option>)}
              </select>
            </label>
          </div>
        )}
        {blocked && <p role="alert" data-testid="wizard-blocker" style={{ color: '#B3261E', fontSize: 'var(--t-sm)' }}>{codeText(check.blocker)}</p>}
        {check && !blocked && !created && (check.leadTosAccepted === false || tosUrl) && (
          <div data-testid="wizard-lead-tos" role="status" style={{ background: 'var(--surface-2)', border: '1px solid var(--line-2)', borderInlineStart: '3px solid var(--warning)', borderRadius: 'var(--r-sm)', padding: '11px 14px', marginBottom: 14 }}>
            <p style={{ fontSize: 'var(--t-sm)', color: 'var(--ink)', margin: '0 0 8px', lineHeight: 1.6 }}>{codeText('lead_tos')}</p>
            <a href={tosUrl || check.leadTosUrl} target="_blank" rel="noopener noreferrer" className="primary-btn" style={{ display: 'inline-block', padding: '9px 16px', background: '#1877F2', color: '#fff', fontSize: 'var(--t-sm)', textDecoration: 'none' }}>{tr('לאישור התנאים בפייסבוק')}</a>
            <p style={{ fontSize: 'var(--t-xs)', color: 'var(--ink-3)', margin: '8px 0 0' }}>{tr('אחרי האישור חזרי לכאן ולחצי שוב על יצירת הקמפיין.')}</p>
          </div>
        )}

        {check && !blocked && !created && step === 1 && (
          <div>
            <p style={{ fontSize: 'var(--t-sm)', color: 'var(--ink-2)', marginBottom: 10 }}>{tr('מה תרצי לפרסם?')}</p>
            <div style={{ display: 'grid', gap: 8, marginBottom: 16 }}>
              {TEMPLATES.map((t) => (
                <button key={t.id} type="button" data-testid={`tpl-${t.id}`} onClick={() => setTemplateId(t.id)} style={{ ...chip(templateId === t.id), textAlign: 'start', padding: '12px 14px' }}>
                  {t.title[getActiveLang()] || t.title.he}
                </button>
              ))}
            </div>
            <p style={{ fontSize: 'var(--t-sm)', color: 'var(--ink-2)', marginBottom: 8 }}>{tr('באיזו שפה המודעה?')}</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 18 }}>
              {[['he', tr('עברית')], ['ar', tr('ערבית')], ['en', tr('אנגלית')]].map(([k, label]) => <button key={k} type="button" onClick={() => setLang(k)} style={chip(lang === k)}>{label}</button>)}
            </div>
            {template.priced && (
              <label style={{ display: 'block', fontSize: 'var(--t-sm)', color: 'var(--ink-2)', marginBottom: 18 }}>
                {tr('מחיר היכרות (לא חובה)')}
                <span style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
                  <span style={{ fontWeight: 700 }}>₪</span>
                  <input data-testid="wizard-price" inputMode="numeric" value={price} maxLength={4} placeholder="249"
                    onChange={(e) => setPrice(e.target.value.replace(/[^0-9]/g, ''))}
                    style={{ width: 110, boxSizing: 'border-box', border: `1px solid ${priceBad ? '#B3261E' : 'var(--line-2)'}`, borderRadius: 'var(--r-md)', padding: '8px 12px', fontSize: 'var(--t-sm)', fontFamily: 'inherit', direction: 'ltr' }} />
                </span>
                <span style={{ display: 'block', fontSize: 'var(--t-xs)', color: priceBad ? '#B3261E' : 'var(--ink-3)', marginTop: 4 }}>
                  {priceBad ? tr('מחיר בין {0} ל-{1} ₪, במספר שלם.', [MIN_PRICE, MAX_PRICE]) : tr('המחיר יופיע במודעה, כמו "טיפול פנים עכשיו ב־₪249 בלבד". השאירי ריק כדי לכתוב רק "מחיר היכרות".')}
                </span>
              </label>
            )}
            <button className="primary-btn" style={primary} disabled={priceBad} onClick={() => setStep(2)}>{tr('המשך')}</button>
          </div>
        )}

        {check && !blocked && !created && step === 2 && (
          <div>
            <p style={{ fontSize: 'var(--t-sm)', color: 'var(--ink-2)', marginBottom: 6 }}>{tr('העלי תמונה או סרטון מהעבודה שלך. סרטון קצר עובד הכי טוב.')}</p>
            <p style={{ fontSize: 'var(--t-xs)', color: 'var(--ink-3)', marginBottom: 10 }}>{tr('בלי תמונות "לפני ואחרי": פייסבוק לא מאשר אותן במודעות יופי.')}</p>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,video/mp4,video/quicktime" style={{ display: 'none' }} onChange={(e) => pickFile(e.target.files && e.target.files[0])} />
            <button type="button" className="primary-btn" data-testid="wizard-upload" style={back} disabled={uploading} onClick={() => fileRef.current && fileRef.current.click()}>
              {uploading ? <Spinner inline label={tr('מעלה')} /> : media ? tr('החליפי קובץ') : tr('בחרי קובץ')}
            </button>
            {mediaErr && <p role="alert" style={{ color: '#B3261E', fontSize: 'var(--t-sm)', marginTop: 8 }}>{mediaErr}</p>}
            {media && (
              <div style={{ marginTop: 12 }}>
                {media.kind === 'video'
                  ? <video src={media.previewUrl} controls muted style={{ maxWidth: '100%', maxHeight: 260, borderRadius: 'var(--r-md)' }} />
                  : <img src={media.previewUrl} alt="" style={{ maxWidth: '100%', maxHeight: 260, borderRadius: 'var(--r-md)' }} />}
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
              <button className="primary-btn" style={back} onClick={() => setStep(1)}>{tr('חזרה')}</button>
              <button className="primary-btn" style={primary} disabled={!media || uploading} onClick={() => setStep(3)}>{tr('המשך')}</button>
            </div>
          </div>
        )}

        {check && !blocked && !created && step === 3 && (
          <div>
            <label style={{ display: 'block', fontSize: 'var(--t-sm)', color: 'var(--ink-2)', marginBottom: 6 }}>{tr('באיזו עיר העסק?')}</label>
            <input data-testid="wizard-city" value={q} onChange={(e) => { setQ(e.target.value); setCity(null); }} placeholder={tr('למשל: רמת גן')}
              style={{ width: '100%', boxSizing: 'border-box', border: '1px solid var(--line-2)', borderRadius: 'var(--r-md)', padding: '10px 12px', fontSize: 'var(--t-sm)', fontFamily: 'inherit', direction: uiDir() }} />
            {cities.length > 0 && !city && (
              <div style={{ border: '1px solid var(--line)', borderRadius: 'var(--r-md)', marginTop: 4, background: 'var(--surface)' }}>
                {cities.map((c) => (
                  <button key={c.key} type="button" onClick={() => { setCity(c); setQ(c.name); setCities([]); }} style={{ display: 'block', width: '100%', textAlign: 'start', padding: '9px 12px', background: 'none', border: 'none', borderBottom: '1px solid var(--line)', cursor: 'pointer', fontFamily: 'inherit', fontSize: 'var(--t-sm)' }}>
                    {c.name}{c.region ? ` · ${c.region}` : ''}
                  </button>
                ))}
              </div>
            )}
            {city && (
              <label style={{ display: 'block', fontSize: 'var(--t-xs)', color: 'var(--ink-3)', marginTop: 10 }}>
                {tr('כך יופיע שם העיר במודעה (אפשר לתקן):')}
                <input data-testid="wizard-city-name" value={city.name} maxLength={40} onChange={(e) => setCity({ ...city, name: e.target.value })}
                  style={{ display: 'block', width: '100%', boxSizing: 'border-box', marginTop: 4, border: '1px solid var(--line-2)', borderRadius: 'var(--r-md)', padding: '8px 12px', fontSize: 'var(--t-sm)', fontFamily: 'inherit', direction: adDir }} />
              </label>
            )}
            <p style={{ fontSize: 'var(--t-sm)', color: 'var(--ink-2)', margin: '16px 0 8px' }}>{tr('כמה רחוק מהעיר?')}</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {RADIUS_CHOICES.map((r) => <button key={r} type="button" onClick={() => setRadius(r)} style={chip(radius === r)}>{tr('{0} ק״מ', [r])}</button>)}
            </div>
            <p style={{ fontSize: 'var(--t-sm)', color: 'var(--ink-2)', margin: '16px 0 8px' }}>{tr('תקציב ליום')}</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {BUDGET_CHOICES.map((b) => <button key={b} type="button" data-testid={`budget-${b}`} onClick={() => setBudget(b)} style={chip(budget === b)}>{tr('{0} ₪ ביום', [b])}</button>)}
            </div>
            <p style={{ fontSize: 'var(--t-xs)', color: 'var(--ink-3)', marginTop: 6 }}>{tr('{0} ₪ ביום הם עד {1} ₪ בחודש. אפשר לעצור בכל רגע.', [budget, budget * 30])}</p>
            <div style={{ display: 'flex', gap: 8, marginTop: 18 }}>
              <button className="primary-btn" style={back} onClick={() => setStep(2)}>{tr('חזרה')}</button>
              <button className="primary-btn" style={primary} disabled={!city || !city.name.trim()} onClick={() => setStep(4)}>{tr('לסיכום')}</button>
            </div>
          </div>
        )}

        {check && !blocked && !created && step === 4 && (
          <div data-testid="wizard-summary">
            <div style={box}>
              <p style={{ fontSize: 'var(--t-xs)', color: 'var(--ink-3)', marginBottom: 6 }}>{tr('כך תיראה המודעה')}</p>
              <p style={{ fontWeight: 700, fontSize: 'var(--t-sm)', color: 'var(--ink)', direction: adDir, marginBottom: 6 }}>{copy.headline}</p>
              <p style={{ whiteSpace: 'pre-line', fontSize: 'var(--t-sm)', color: 'var(--ink-2)', lineHeight: 1.6, direction: adDir }}>{copy.primary}</p>
            </div>
            <ul style={{ ...box, listStyle: 'none', fontSize: 'var(--t-sm)', color: 'var(--ink-2)', lineHeight: 1.9 }}>
              <li>{tr('עמוד: {0}', [check.page?.name || ''])}</li>
              <li>{tr('חשבון מודעות: {0}', [(check.adAccounts || []).find((a) => a.account_id === check.adAccountId)?.name || check.adAccountId])}</li>
              <li>{tr('קהל: נשים בגילאי {0} עד {1}, ב{2} ועד {3} ק״מ ממנה', [template.ageMin, template.ageMax, city?.name || '', radius])}</li>
              <li>{tr('מי שמתעניינת ממלאת שם, טלפון ומתי נוח לה. הפרטים מגיעים ללידים בקלמיה.')}</li>
              <li style={{ fontWeight: 700, color: 'var(--ink)' }}>{tr('תקציב: {0} ₪ ביום (עד {1} ₪ בחודש)', [budget, budget * 30])}</li>
              {priceNum && <li>{tr('המחיר במודעה: ₪{0}. לקוחה שתגיע מהמודעה תצפה למחיר הזה.', [priceNum])}</li>}
            </ul>
            <p style={{ fontSize: 'var(--t-sm)', color: 'var(--ink-2)', marginBottom: 12 }}>{tr('הקמפיין ייווצר מושהה. הוא לא יעלה ולא יחייב עד שתאשרי ותפעילי אותו.')}</p>
            {err && <p role="alert" style={{ color: '#B3261E', fontSize: 'var(--t-sm)', marginBottom: 10 }}>{err}</p>}
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="primary-btn" style={back} disabled={busy} onClick={() => setStep(3)}>{tr('חזרה')}</button>
              <button className="primary-btn" data-testid="wizard-create" style={primary} disabled={busy} onClick={createPaused}>{busy ? <Spinner inline label={tr('יוצרת')} /> : tr('צרי את הקמפיין (מושהה)')}</button>
            </div>
          </div>
        )}

        {created && !active && (
          <div data-testid="wizard-created">
            <p style={{ fontSize: 'var(--t-md)', fontWeight: 700, color: 'var(--ink)', marginBottom: 6 }}>{tr('הקמפיין נוצר והוא מושהה')}</p>
            <p style={{ fontSize: 'var(--t-sm)', color: 'var(--ink-2)', marginBottom: 14 }}>{tr('עד עכשיו לא יצא שקל. אפשר להשאיר אותו מושהה ולהפעיל אחר כך, או להפעיל עכשיו.')}</p>
            <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 'var(--t-sm)', color: 'var(--ink)', marginBottom: 14, cursor: 'pointer' }}>
              <input type="checkbox" data-testid="wizard-agree" checked={agree} onChange={(e) => setAgree(e.target.checked)} style={{ marginTop: 3 }} />
              <span>{tr('אני מאשרת הוצאה של עד {0} ₪ ביום מחשבון המודעות שלי, עד שאעצור את הקמפיין.', [created.dailyBudget])}</span>
            </label>
            {err && <p role="alert" style={{ color: '#B3261E', fontSize: 'var(--t-sm)', marginBottom: 10 }}>{err}</p>}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="primary-btn" data-testid="wizard-activate" style={{ ...primary, opacity: agree ? 1 : 0.5 }} disabled={!agree || busy} onClick={activate}>{busy ? <Spinner inline label={tr('מפעילה')} /> : tr('הפעילי את הקמפיין')}</button>
              <button className="primary-btn" style={back} disabled={busy} onClick={close}>{tr('השאירי מושהה')}</button>
            </div>
          </div>
        )}

        {active && (
          <div data-testid="wizard-active">
            <p style={{ fontSize: 'var(--t-md)', fontWeight: 700, color: 'var(--ink)', marginBottom: 6 }}>{tr('הקמפיין הופעל')}</p>
            <p style={{ fontSize: 'var(--t-sm)', color: 'var(--ink-2)', marginBottom: 14 }}>{tr('פייסבוק בודק את המודעה לפני שהיא עולה, בדרך כלל עד יום. אפשר לעצור אותה בכל רגע מ"המודעות שלי".')}</p>
            <button className="primary-btn" style={primary} onClick={close}>{tr('סגירה')}</button>
          </div>
        )}
      </div>
    </Sheet>
  );
}
