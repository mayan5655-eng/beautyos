// app/api/protocol-book/[id]/route.ts
//
// One protocol of "512 פרוטוקולים", for the signed-in business, only when she may read it (lib/protocolBook.ts):
// a paying business reads all of them, the free month reads the 12 sample protocols. The plan is read here, on the server,
// from her own tenants row (business from the session, never from the URL): what the screen shows is only presentation.
//   GET /api/protocol-book/03-01-classic-deep-cleansing?ed=he|en|ar
//   200 { protocol, forms, edition }   403 { locked: true }   401 not signed in   404 no such protocol
import { NextResponse } from 'next/server';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createClient as createSessionClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/adminGuard';
import { resolveViewer } from '@/lib/academyData';
import { bookAccess, protocolOpen, validProtocolId } from '@/lib/protocolBook';
import INDEX from '@/lib/protocolBook/index.json';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };
const IDS = new Set((INDEX as { protocols: Array<{ id: string }> }).protocols.map((p) => p.id));
const DIR = path.join(process.cwd(), 'data', 'protocol-book');
const NO_STORE = { 'Cache-Control': 'private, no-store' };

export async function GET(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  if (!validProtocolId(id) || !IDS.has(id)) return NextResponse.json({ error: 'not found' }, { status: 404 });

  const viewer = await resolveViewer((await createSessionClient()) as never);
  if (!viewer) return NextResponse.json({ error: 'not signed in' }, { status: 401 });

  let row = null;
  try {
    const r = await createAdminClient().from('tenants').select('plan_status, trial_started_at, trial_ends_at').eq('id', viewer.tenantId).maybeSingle();
    row = r.error ? null : r.data;
  } catch { row = null; }
  if (!protocolOpen(id, bookAccess(row))) return NextResponse.json({ locked: true }, { status: 403, headers: NO_STORE });

  const want = new URL(req.url).searchParams.get('ed');
  let edition: 'he' | 'en' | 'ar' = 'he';
  let raw: string | null = null;
  if (want === 'en' || want === 'ar') {
    try { raw = await readFile(path.join(DIR, want, `${id}.json`), 'utf8'); edition = want; } catch { raw = null; }
  }
  if (!raw) raw = await readFile(path.join(DIR, 'he', `${id}.json`), 'utf8');
  const forms = JSON.parse(await readFile(path.join(DIR, 'forms.json'), 'utf8')) as Record<string, { he?: string; en?: string; ar?: string }>;
  return NextResponse.json({ protocol: JSON.parse(raw), forms, edition }, { headers: NO_STORE });
}
