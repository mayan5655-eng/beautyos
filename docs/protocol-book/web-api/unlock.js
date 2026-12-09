// Personal-code gate for the protocol book web edition. Loaded synchronously in <head> of every page,
// only when the site was built with PB_PERSONAL_CODES (the page sets window.PB_PERSONAL = true before this script).
// When the flag is off this file is not shipped and the shared-code gate in gen_web.mjs stays exactly as it is.
//
// Storage: 'pb-tok' = signed device token from /api/check, 'pb-tok-at' = last successful check (ms).
// Offline: a device that already holds a token stays unlocked, and pages it already cached stay readable.
// Re-check: about once a week, when online. Only an explicit 403 from the server removes the token.
// Optional: window.PB_LEGACY_HASH = the old shared-code hash, so phones unlocked before the switch keep working.
(function () {
  if (!window.PB_PERSONAL) return;
  var API = window.PB_API || '/api/check', WEEK = 7 * 864e5;
  var get = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  var set = function (k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} };
  var legacy = !!window.PB_LEGACY_HASH && get('pb-unlock') === window.PB_LEGACY_HASH;
  var unlocked = !!get('pb-tok') || legacy;
  var isHome = /(^|\/)(index\.html)?$/.test(location.pathname);
  window.PBU = { unlocked: unlocked };
  if (!unlocked && !isHome) { location.replace('index.html' + location.hash); return; }
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');

  var en = (document.documentElement.lang || 'he').slice(0, 2) === 'en';
  var T = en ? {
    wrong: 'That code did not work. Check the code from your purchase email and try again.',
    offline: 'No internet connection right now. Try again when you are online; it is needed only the first time.',
    later: 'We could not check the code just now. Please try again in a few minutes.'
  } : {
    wrong: 'הקוד לא נכון. בדקי את הקוד שקיבלת אחרי התשלום, או העתיקי אותו שוב.',
    offline: 'אין כרגע חיבור לאינטרנט. נסי שוב כשיש קליטה, החיבור נדרש רק בפעם הראשונה.',
    later: 'לא הצלחנו לבדוק את הקוד כרגע. נסי שוב בעוד כמה דקות.'
  };

  function post(body) {
    return fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, body: j }; }); });
  }

  // weekly re-check of the stored token (never blocks reading)
  var tok = get('pb-tok'), at = Number(get('pb-tok-at')) || 0;
  if (tok && navigator.onLine !== false && Date.now() - at > WEEK) {
    post({ token: tok }).then(function (r) {
      if (r.status === 200 && r.body.ok && r.body.token) { set('pb-tok', r.body.token); set('pb-tok-at', String(Date.now())); }
      else if (r.status === 403) { set('pb-tok', null); set('pb-tok-at', null); if (!legacy) location.replace('index.html'); }
    }).catch(function () {});
  }

  // home page: the lock form (same #lock, #lf, #lc, #le elements gen_web.mjs already writes)
  function wire() {
    var lock = document.getElementById('lock'), app = document.getElementById('app'), form = document.getElementById('lf');
    if (!lock || !form) return;
    var input = document.getElementById('lc'), msg = document.getElementById('le'), btn = form.querySelector('button');
    if (!unlocked) { if (app) app.hidden = true; lock.hidden = false; var nav = document.querySelector('.pbnav'); if (nav) nav.style.display = 'none'; }
    var say = function (t) { if (msg) { msg.textContent = t; msg.hidden = false; msg.setAttribute('role', 'alert'); } };
    form.onsubmit = function (e) {
      e.preventDefault();
      var code = (input.value || '').trim();
      if (!code) return;
      if (navigator.onLine === false) return say(T.offline);
      if (btn) btn.disabled = true;
      post({ code: code }).then(function (r) {
        if (r.status === 200 && r.body.ok && r.body.token) {
          set('pb-tok', r.body.token); set('pb-tok-at', String(Date.now()));
          location.replace(location.pathname); // drops a #code= prefill from the address bar
        } else say(r.status === 403 || r.status === 400 ? T.wrong : T.later);
      }).catch(function () { say(navigator.onLine === false ? T.offline : T.later); })
        .then(function () { if (btn) btn.disabled = false; });
    };
    // the thank-you page links here with #code=XXXX-XXXX-XXXX so the first unlock is one tap
    var m = /[#&]code=([^&]+)/.exec(location.hash);
    if (m && !unlocked) {
      input.value = decodeURIComponent(m[1]);
      try { history.replaceState(null, '', location.pathname); } catch (e) {}
      form.onsubmit({ preventDefault: function () {} });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
})();
