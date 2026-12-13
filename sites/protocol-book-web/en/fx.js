/* Book feel for the web edition (copied to out/web/fx.js by gen_web.mjs).
   - The cover opens like a hardcover once per visit on the home page (about 1 second, a tap skips it).
   - A page turns when moving between pages of the book, and between steps (RTL: the page turns from left to right).
   - A soft paper sound with each turn, made with Web Audio (no file, works offline). OFF until she turns it on.
   - prefers-reduced-motion: no animation and no sound. Nothing here ever waits before a navigation. */
(function () {
  // Owner decision (Dec 2026): pages move normally, no cover, page turn or sound. Kept behind this flag, set true to bring it back.
  var BOOK_FX = false;
  if (!BOOK_FX) return;
  var d = document, h = d.documentElement;
  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } }
  function ss(k, v) { try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch (e) { return null; } }
  var css = '@media (prefers-reduced-motion:no-preference){'
    + 'html.pb-cover body::before{content:"";position:fixed;inset:0;z-index:9999;pointer-events:auto;transform-origin:100% 50%;backface-visibility:hidden;'
    + 'background:url(icon.png) center 38%/62% auto no-repeat,radial-gradient(circle at 70% 30%,#2a4c3f,#1F3A30 70%);box-shadow:inset -14px 0 18px rgba(0,0,0,.35);'
    + 'animation:pbopen 1s cubic-bezier(.45,.05,.35,1) .15s both}'
    + 'html.pb-cover body::after{content:"The Beauty Therapist’s Protocol Book";position:fixed;left:0;right:0;top:58%;z-index:10000;text-align:center;color:#FBF8F1;font:700 26px Heebo,sans-serif;letter-spacing:.02em;pointer-events:none;animation:pbfade .5s ease-in .15s both}'
    + '@keyframes pbopen{0%{transform:perspective(1400px) rotateY(0)}100%{transform:perspective(1400px) rotateY(100deg)}}'
    + '@keyframes pbfade{to{opacity:0}}'
    + 'html.pb-turn body::before{content:"";position:fixed;inset:0;z-index:9998;pointer-events:none;transform-origin:100% 50%;backface-visibility:hidden;'
    + 'background:linear-gradient(to left,#e9e2d3 0,#FBF8F1 6%,#FBF8F1 80%,#efe8da 100%);box-shadow:-10px 0 24px rgba(31,58,48,.18);animation:pbturn .45s cubic-bezier(.4,.1,.4,1) both}'
    + 'html.pb-back body::before{content:"";position:fixed;inset:0;z-index:9998;pointer-events:none;transform-origin:100% 50%;'
    + 'background:linear-gradient(to left,#e9e2d3 0,#FBF8F1 6%,#FBF8F1 80%,#efe8da 100%);animation:pbback .45s cubic-bezier(.4,.1,.4,1) both}'
    + '@keyframes pbturn{0%{transform:perspective(1600px) rotateY(0)}100%{transform:perspective(1600px) rotateY(100deg)}}'
    + '@keyframes pbback{0%{transform:perspective(1600px) rotateY(100deg);opacity:1}70%{transform:perspective(1600px) rotateY(0);opacity:1}100%{transform:none;opacity:0}}'
    + '.pb-flip{animation:pbstep .38s cubic-bezier(.3,.1,.3,1) both;transform-origin:100% 50%}'
    + '@keyframes pbstep{0%{transform:perspective(1000px) rotateY(-28deg);opacity:.35}100%{transform:none;opacity:1}}}'
    + '.pbsnd{flex:none;display:inline-flex;align-items:center;justify-content:center;width:40px;min-height:40px;border:0;border-radius:999px;background:rgba(255,255,255,.12);color:#fff;cursor:pointer;padding:0}'
    + '.pbsnd[aria-pressed="true"]{background:#E9A9A1;color:#1F3A30}';
  var st = d.createElement('style'); st.textContent = css; (d.head || h).appendChild(st);

  // ---- sound: a short filtered noise burst, like a sheet of paper ----
  var ac = null;
  function soundOn() { return !still && ls('pb-sound') === '1'; }
  function flip() {
    if (!soundOn()) return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
      var t = ac.currentTime, len = 0.34, n = Math.floor(ac.sampleRate * len), b = ac.createBuffer(1, n, ac.sampleRate), x = b.getChannelData(0), last = 0;
      for (var i = 0; i < n; i++) { var w = Math.random() * 2 - 1; last = (last + 0.06 * w) / 1.06; x[i] = (w * 0.55 + last * 3) * (0.6 + 0.4 * Math.sin(i / n * 9)); }
      var src = ac.createBufferSource(); src.buffer = b;
      var bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.8;
      bp.frequency.setValueAtTime(2600, t); bp.frequency.exponentialRampToValueAtTime(700, t + len);
      var hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 300;
      var g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.08, t + 0.18); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      src.connect(bp); bp.connect(hp); hp.connect(g); g.connect(ac.destination); src.start(t); src.stop(t + len);
    } catch (e) { /* no audio: silent */ }
  }
  window.pbFlip = function (el) {
    flip();
    if (still || !el) return;
    el.classList.remove('pb-flip'); void el.offsetWidth; el.classList.add('pb-flip');
    setTimeout(function () { el.classList.remove('pb-flip'); }, 450);
  };

  // ---- cover: home page, once per visit, only when the book is unlocked ----
  var home = /(^|\/)(index\.html)?$/.test(location.pathname);
  if (!still && home && ls('pb-unlock') && !ss('pb-cover')) {
    ss('pb-cover', '1'); h.classList.add('pb-cover');
    var end = function () { h.classList.remove('pb-cover'); d.removeEventListener('pointerdown', end, true); };
    d.addEventListener('pointerdown', end, true); setTimeout(end, 1250);
  } else if (!still && ss('pb-turn')) {
    // arrived from a link inside the book: the previous page turns away
    h.classList.add('pb-turn'); setTimeout(function () { h.classList.remove('pb-turn'); }, 500);
  }
  ss('pb-turn', '');
  addEventListener('pageshow', function (e) {
    var nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
    if (still || !(e.persisted || (nav && nav.type === 'back_forward'))) return;
    h.classList.remove('pb-turn'); h.classList.add('pb-back'); setTimeout(function () { h.classList.remove('pb-back'); }, 500);
  });

  // ---- links to another page of the book: sound now, animation on the next page; never delays the navigation ----
  d.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a || e.defaultPrevented || a.target || e.metaKey || e.ctrlKey) return;
    var u; try { u = new URL(a.href, location.href); } catch (x) { return; }
    if (u.origin !== location.origin || !/\.html$/.test(u.pathname) || u.pathname === location.pathname) return;
    ss('pb-turn', '1'); flip();
  });

  // ---- speaker toggle in the top bar (hidden when motion is reduced: no sound then) ----
  function toggle() {
    var nav = d.querySelector('.pbnav'); if (!nav || still || nav.querySelector('.pbsnd')) return;
    var b = d.createElement('button'); b.type = 'button'; b.className = 'pbsnd';
    var paint = function () { var on = ls('pb-sound') === '1'; b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', on ? 'Page-turn sound is on. Tap to turn off' : 'Page-turn sound is off. Tap to turn on'); };
    b.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path class="w" d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>';
    b.onclick = function () { ls('pb-sound', ls('pb-sound') === '1' ? null : '1'); paint(); flip(); };
    paint(); nav.insertBefore(b, nav.firstChild);
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', toggle); else toggle();
})();
