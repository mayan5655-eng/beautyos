// Small Hebrew RTL page for the buy and thank-you endpoints, in the Kalmea palette.
export const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function page(title, body, { status = 200, headers = {}, refresh = 0 } = {}) {
  const html = `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer">${refresh ? `<meta http-equiv="refresh" content="${refresh}">` : ''}<title>${esc(title)}</title>
<style>@font-face{font-family:Heebo;src:url(/Heebo.ttf)}:root{color-scheme:light}
*{box-sizing:border-box}body{margin:0;background:#FBF8F1;color:#1F3A30;font:17px/1.6 Heebo,system-ui,-apple-system,"Segoe UI",Arial,sans-serif}
main{max-width:520px;margin:0 auto;padding:32px 16px 48px}h1{font-size:26px;line-height:1.3;margin:0 0 12px}p{margin:0 0 14px}
.card{background:#fff;border:1px solid #DCE4D5;border-radius:18px;padding:20px 18px;margin:18px 0}
.code{direction:ltr;text-align:center;font:700 30px/1.2 ui-monospace,Menlo,Consolas,monospace;letter-spacing:2px;background:#FBEDE9;border-radius:14px;padding:16px 8px;margin:8px 0 14px;user-select:all;word-break:break-all}
button,.btn{display:block;width:100%;border:0;border-radius:999px;background:#1F3A30;color:#fff;font:600 18px Heebo,system-ui,sans-serif;padding:14px;text-align:center;text-decoration:none;cursor:pointer;margin:10px 0}
.btn.soft{background:#E9A9A1;color:#1F3A30}label{display:block;font-weight:600;margin:12px 0 4px}
input{width:100%;font:18px Heebo,system-ui,sans-serif;padding:12px 14px;border:1px solid #c9d3c2;border-radius:12px;background:#fff;color:#1F3A30}
input:focus,button:focus-visible,.btn:focus-visible{outline:3px solid #E9A9A1;outline-offset:2px}.note{font-size:15px;color:#3d5a4e}.err{color:#8a2d22;font-weight:600}
.ltr{direction:ltr;unicode-bidi:isolate}</style></head><body><main>${body}</main></body></html>`;
  return new Response(html, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', ...headers } });
}

export function siteUrl(request, env) {
  const fixed = String(env.PB_SITE_URL || '').replace(/\/+$/, '');
  return fixed || new URL(request.url).origin;
}

export function cookie(request, name) {
  const h = request.headers.get('cookie') || '';
  for (const part of h.split(/;\s*/)) { const i = part.indexOf('='); if (i > 0 && part.slice(0, i) === name) return decodeURIComponent(part.slice(i + 1)); }
  return null;
}
