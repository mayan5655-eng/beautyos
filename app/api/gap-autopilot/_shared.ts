// app/api/gap-autopilot/_shared.ts
//
// SERVER ONLY. What the Smart Gap Autopilot's owner routes share: her session, her tenant (get_user_tenant_id, never from the request),
// the service-role client every read is filtered with, and the ids she sent (uuids only, at most 30).
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createClient as createSession } from '@/lib/supabase/server';
import { requireActiveTenant } from '@/lib/planGuard';
import { checkTenantLimit, type PolicyName } from '@/lib/rateLimit';

export const admin = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The ids of a request body: uuids only, no repeats, at most 30. */
export function idsOf(body: unknown): string[] {
  const raw = body && typeof body === 'object' ? (body as { ids?: unknown }).ids : null;
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.map((x) => String(x)).filter((x) => UUID.test(x)))].slice(0, 30);
}

type Session = Awaited<ReturnType<typeof createSession>>;
export type Caller = { session: Session; tenantId: string; userId: string } | { error: Response };

/** Her session and business. `active`: refuse a closed business (the plan guard), for the routes that write. */
export async function ownerCaller({ active = false, limit }: { active?: boolean; limit?: PolicyName } = {}): Promise<Caller> {
  const session = await createSession();
  const { data: { user } } = await session.auth.getUser();
  if (!user) return { error: NextResponse.json({ success: false, error: 'לא מחובר' }, { status: 401 }) };
  const { data: tenantId } = await session.rpc('get_user_tenant_id');
  if (!tenantId) return { error: NextResponse.json({ success: false, error: 'לא זוהה עסק' }, { status: 400 }) };
  if (active) {
    const guard = await requireActiveTenant(session);
    if (!guard.ok) return { error: guard.response };
  }
  if (limit) {
    const limited = checkTenantLimit(String(tenantId), limit);
    if (limited) return { error: limited };
  }
  return { session, tenantId: String(tenantId), userId: user.id };
}
