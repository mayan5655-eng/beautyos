// The flipbook reader (owner, Dec 2026): the real book pages turn like a paper book; a double tap opens the page full screen.
// Page pictures come from render_flip.sh, uploaded next to the videos (upload_flip.mjs). page-flip (MIT) has no RTL mode,
// so the pages are given in reverse order and the book opens at the end: turning "back" then looks like a Hebrew book.
export function flipPage({ base, pages, chapters, head }) {
  return `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>התנ״ך של הקוסמטיקאית</title>${head}<script src="page-flip.browser.js"></script><style>
@font-face{font-family:Heebo;src:url(Heebo.ttf);font-weight:100 900}
html,body{margin:0;height:100%;background:#E7E1D4;font-family:Heebo,sans-serif;color:#1F3A30;overflow:hidden;-webkit-tap-highlight-color:transparent}
.top{position:fixed;top:0;left:0;right:0;z-index:5;display:flex;align-items:center;gap:8px;padding:8px 10px calc(8px);background:#1F3A30;color:#FBF8F1}
.top a,.top button,.top select{font:600 14px Heebo,sans-serif;color:#fff;background:rgba(255,255,255,.12);border:0;border-radius:999px;min-height:38px;padding:0 13px;text-decoration:none;display:inline-flex;align-items:center;cursor:pointer}
.top select{max-width:46vw;appearance:none;-webkit-appearance:none}.top select option{color:#1F3A30}
.top .sp{flex:1}
#stage{position:fixed;top:54px;bottom:62px;left:0;right:0;display:flex;align-items:center;justify-content:center}
#book{margin:0 auto}
.pg{background:#FBF8F1;overflow:hidden}.pg img{position:relative;z-index:1;width:100%;height:100%;display:block;object-fit:cover;-webkit-user-drag:none;user-select:none}
.pg .lk{position:absolute;display:block;z-index:2;border-radius:3px}.pg .lk:active,.pg .lk:focus-visible{background:rgba(233,169,161,.35);outline:0}
.pg .ph{position:absolute;inset:0;display:grid;place-items:center;color:#9aa69f;font-size:14px}
.bot{position:fixed;bottom:0;left:0;right:0;z-index:5;display:flex;align-items:center;justify-content:center;gap:10px;padding:10px 10px calc(10px + env(safe-area-inset-bottom));background:#FBF8F1;box-shadow:0 -1px 0 #DED6C6}
.bot button{font:700 15px Heebo,sans-serif;min-height:42px;min-width:84px;border-radius:999px;border:1px solid #DED6C6;background:#fff;color:#1F3A30;cursor:pointer}
.bot form{display:flex;align-items:center;gap:6px;font-size:14px}.bot input{width:64px;min-height:38px;border:1px solid #DED6C6;border-radius:10px;text-align:center;font:600 15px Heebo,sans-serif}
.hint{position:fixed;top:62px;left:50%;transform:translateX(-50%);background:rgba(31,58,48,.92);color:#fff;font-size:13.5px;padding:7px 14px;border-radius:999px;z-index:6;pointer-events:none;transition:opacity .6s}
#full{position:fixed;inset:0;z-index:20;background:#1b2621;display:none;overflow:auto;-webkit-overflow-scrolling:touch;touch-action:pan-x pan-y pinch-zoom}
#full.on{display:block}#full img{display:block;width:100%;max-width:1000px;margin:0 auto;background:#FBF8F1}
#full .x{position:fixed;top:calc(10px + env(safe-area-inset-top));left:10px;z-index:21;font:700 15px Heebo,sans-serif;min-height:42px;padding:0 16px;border-radius:999px;border:0;background:#1F3A30;color:#fff;box-shadow:0 2px 10px rgba(0,0,0,.3);cursor:pointer}
</style></head><body>
<div class="top"><a href="index.html">חיפוש</a><select id="ch" aria-label="מעבר לפרק"><option value="">פרקים</option>${chapters.map(([t, p]) => `<option value="${p}">${t}</option>`).join('')}</select><span class="sp"></span></div>
<div id="stage"><div id="book"></div></div>
<div class="bot"><button type="button" id="nx" aria-label="העמוד הבא">הבא</button><form id="go"><span>עמוד</span><input id="pn" inputmode="numeric" aria-label="מספר עמוד"><span>מתוך ${pages}</span></form><button type="button" id="pv" aria-label="העמוד הקודם">הקודם</button></div>
<div class="hint" id="hint">מדפדפים בגרירה של פינת הדף. לחיצה כפולה פותחת את הדף במסך מלא</div>
<div id="full" role="dialog" aria-label="הדף במסך מלא"><button class="x" type="button" id="fx">סגירה</button><img id="fi" alt=""></div>
<script>(function(){
var N=${pages},B=${JSON.stringify(base)},src=function(p){return B+'p-'+String(p).padStart(4,'0')+'.webp'};
var book=document.getElementById('book'),html='';
// index i shows page N-i (reverse order, see above)
for(var i=0;i<N;i++){var p=N-i;html+='<div class="pg" data-p="'+p+'"'+(p===1||p===N?' data-density="hard"':'')+'><div class="ph">'+p+'</div><img alt="עמוד '+p+'" data-src="'+src(p)+'"></div>'}
book.innerHTML=html;
var els=Array.prototype.slice.call(book.querySelectorAll(".pg")),stage=document.getElementById('stage');
function size(){var h=stage.clientHeight-8,w=stage.clientWidth-8,r=1191/1685,two=w>h*r*1.6;var ph=Math.min(h,(two?w/2:w)/r);return{w:Math.floor(ph*r),h:Math.floor(ph)}}
var s=size();
var pf=new St.PageFlip(book,{width:s.w,height:s.h,size:'fixed',showCover:true,usePortrait:true,mobileScrollSupport:false,clickEventForward:true,maxShadowOpacity:.45,flippingTime:650,startPage:N-1,drawShadow:true});
pf.loadFromHTML(els);
function pageOf(i){return N-i}
var LK=null;fetch('flip-links.json').then(function(r){return r.json()}).then(function(j){LK=j;load(pf.getCurrentPageIndex())}).catch(function(){});
function links(e){if(!LK||e.getAttribute('data-l'))return;e.setAttribute('data-l',1);var rows=LK[e.getAttribute('data-p')]||[],h='';
 rows.forEach(function(r){var st='right:'+(100-r[2]*100)+'%;top:'+(r[1]*100)+'%;width:'+((r[2]-r[0])*100)+'%;height:'+((r[3]-r[1])*100)+'%';
  h+=typeof r[4]==='number'?'<a class="lk" href="#p='+r[4]+'" data-go="'+r[4]+'" style="'+st+'" aria-label="מעבר לעמוד '+r[4]+'"></a>':'<a class="lk" href="'+String(r[4]).replace(/"/g,'&quot;')+'" target="_blank" rel="noopener" style="'+st+'"></a>'});
 e.insertAdjacentHTML('beforeend',h)}
function load(i){for(var k=i-4;k<=i+4;k++){var e=els[k];if(!e)continue;var im=e.querySelector('img');if(im&&!im.src){im.src=im.getAttribute('data-src')}links(e)}}
book.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[data-go]');if(a){e.preventDefault();e.stopPropagation();goTo(+a.getAttribute('data-go'))}},true);
var pn=document.getElementById('pn');
function cur(){var i=pf.getCurrentPageIndex();load(i);var p=pageOf(i);if(pf.getOrientation()==='landscape'&&p>1&&p%2)p--;pn.value=p;try{history.replaceState(null,'','#p='+p)}catch(e){};try{localStorage.setItem('pb-flip',p)}catch(e){}}
pf.on('flip',cur);pf.on('changeOrientation',cur);
function goTo(p){p=Math.max(1,Math.min(N,p|0));var i=N-p;load(i);pf.turnToPage(i);cur()}
var start=+(location.hash.match(/p=(\\d+)/)||[])[1]||0;if(!start){try{start=+localStorage.getItem('pb-flip')||1}catch(e){start=1}}
goTo(start);
// RTL buttons: "next" turns toward the higher page number, which sits at a lower index here
document.getElementById('nx').onclick=function(){pf.flipPrev()};document.getElementById('pv').onclick=function(){pf.flipNext()};
document.getElementById('go').onsubmit=function(e){e.preventDefault();goTo(+pn.value)};
document.getElementById('ch').onchange=function(){if(this.value)goTo(+this.value);this.value=''};
addEventListener('keydown',function(e){if(e.key==='ArrowLeft')pf.flipPrev();if(e.key==='ArrowRight')pf.flipNext();if(e.key==='Escape')closeFull()});
// double click / double tap: the page full screen (pinch to zoom on a phone)
var full=document.getElementById('full'),fi=document.getElementById('fi');
function openFull(p){fi.src=src(p);fi.alt='עמוד '+p;full.classList.add('on');full.scrollTop=0}
function closeFull(){full.classList.remove('on')}
document.getElementById('fx').onclick=closeFull;
var last=0,lastP=0;
book.addEventListener('dblclick',function(e){var pg=e.target.closest&&e.target.closest('.pg');if(pg)openFull(+pg.getAttribute('data-p'))});
book.addEventListener('touchend',function(e){var pg=e.target.closest&&e.target.closest('.pg');if(!pg)return;var now=Date.now(),p=+pg.getAttribute('data-p');if(now-last<320&&p===lastP){e.preventDefault();openFull(p)}last=now;lastP=p},{passive:false});
var t;addEventListener('resize',function(){clearTimeout(t);t=setTimeout(function(){var i=pf.getCurrentPageIndex();var z=size();pf.getSettings().width=z.w;pf.getSettings().height=z.h;pf.update();pf.turnToPage(i)},250)});
setTimeout(function(){document.getElementById('hint').style.opacity=0},5000);
})()</script></body></html>`;
}
