// app/api/grow/fees/detect/route.ts
//
// POST { appointmentId, event: 'cancel' | 'no_show' | 'restore' } -> the app calls this right after SHE cancels an appointment, marks a no-show, or
// undoes one. It only ever creates a pending question (or records a deposit being kept, returned or credited); it never charges. A business
// without a policy, or an appointment without a stored consent, is answered with "nothing to do", so the app can call it blindly.
// The client's own cancel link reaches the same logic from app/api/confirm.
import { NextResponse } from 'next/server';
import { detect } from '@/lib/grow/cancelFees';
import { caller } from '../../_shared';
import { cancelDeps } from '../../_cancel';

export async function POST(request: Request) {
  const c = await caller();
  if ('error' in c) return c.error;
  const b = (await request.json().catch(() => ({}))) as { appointmentId?: unknown; event?: unknown };
  const appointmentId = typeof b.appointmentId === 'string' || typeof b.appointmentId === 'number' ? String(b.appointmentId) : '';
  const event = b.event === 'cancel' || b.event === 'no_show' || b.event === 'restore' ? b.event : null;
  if (!appointmentId || !event) return NextResponse.json({ success: false, error: 'בקשה לא תקינה' }, { status: 400 });
  const deps = cancelDeps();
  if (!deps) return NextResponse.json({ success: true, status: 'no-policy' });
  try {
    const r = await detect(deps, { tenantId: c.tenantId, appointmentId, event, actor: 'owner' });
    return NextResponse.json({ success: true, status: r.status });
  } catch (e) {
    // A missing table (migration not run) means there can be no policy: nothing to do. Any OTHER failure is a real error (2026-12-27 audit
    // HI-04): it used to be answered as success, so a deposit was neither returned nor kept and nobody knew. Her cancel itself is already
    // saved; the app retries once and tells her, and the release-holds cron's deposit sweep (sweepPaidDeposits) finishes a paid deposit.
    const msg = (e as Error)?.message || '';
    if (/does not exist|schema cache/i.test(msg)) return NextResponse.json({ success: true, status: 'no-policy' });
    console.error('[grow] fee detection failed:', msg);
    return NextResponse.json({ success: false, error: 'בדיקת דמי הביטול לא הושלמה' }, { status: 500 });
  }
}
