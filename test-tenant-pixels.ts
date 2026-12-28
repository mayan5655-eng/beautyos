// test-tenant-pixels.ts
// A business's own ad pixels: strict id shapes, consent before anything loads, only on her public/booking pages, and the CSP opens the
// ad hosts only for those pages (never the dashboard, payment page or Kalmea's own pages).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { checkPixelId } from './lib/pixels/ids.ts';
import { buildCsp, TENANT_PIXEL_SCRIPT_ORIGINS } from './lib/securityHeaders.ts';

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name); };

ok('ids: good shapes pass, anything script-like is refused', () => {
  assert.equal(checkPixelId('meta_pixel_id', '123456789012345').value, '123456789012345');
  assert.equal(checkPixelId('tiktok_pixel_id', 'C1ABCDEF2GHIJKL3MNOP').value, 'C1ABCDEF2GHIJKL3MNOP');
  assert.equal(checkPixelId('google_tag_id', 'G-ABC123XYZ').value, 'G-ABC123XYZ');
  for (const bad of ['");alert(1)//', '</script><script>alert(1)</script>', '12345', 'g-abc', "AW-1'+x"]) {
    assert.ok(checkPixelId('meta_pixel_id', bad).error);
    assert.ok(checkPixelId('google_tag_id', bad).error);
  }
});

ok('CSP: ad hosts only with tenantPixels', () => {
  const plain = buildCsp({ env: {} });
  const tenant = buildCsp({ env: {}, tenantPixels: true });
  for (const o of TENANT_PIXEL_SCRIPT_ORIGINS) { assert.ok(!plain.includes(o), `plain page never names ${o}`); assert.ok(tenant.includes(o)); }
});

ok('next.config: tenant rule for /book and a business slug, app folders excluded, before /pay', () => {
  const s = fs.readFileSync('next.config.ts', 'utf8');
  assert.ok(s.includes('source: TENANT_SLUG_SOURCE') && s.includes('source: "/book", headers: securityHeaders({ dev: process.env.NODE_ENV !== "production", tenantPixels: true })'));
  assert.ok(s.indexOf('source: TENANT_SLUG_SOURCE') < s.indexOf('source: "/pay/:token*"'));
  assert.ok(s.includes('readdirSync(join(process.cwd(), "app")'));
});

ok('consent first, in three languages; only her pages mount it', () => {
  const s = fs.readFileSync('app/PixelScripts.tsx', 'utf8');
  assert.ok(s.includes("if (consent === undefined || consent === 'no') return null"));
  for (const l of ['he:', 'ar:', 'en:']) assert.ok(s.includes(l));
  const users = ['app/[slug]/page.tsx', 'app/book/page.jsx'];
  for (const u of users) assert.ok(fs.readFileSync(u, 'utf8').includes('<TenantPixels'), u);
  for (const f of ['app/layout.tsx', 'app/dashboard/page.tsx', 'app/page.tsx', 'app/signup/page.tsx']) {
    if (fs.existsSync(f)) assert.ok(!fs.readFileSync(f, 'utf8').includes('TenantPixels'), `${f} never loads a business pixel`);
  }
});

console.log(`tenant pixels: ${n} ok`);
