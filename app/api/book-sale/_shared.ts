// app/api/book-sale/_shared.ts
//
// SERVER ONLY. What every "512 פרוטוקולים" sale route needs (lib/bookSale.ts): the service-role client, the repo, and the origin the
// buyer's links point at. On Vercel the links always use the public address (APP_URL); a local server uses its own origin, so a
// sandbox test on localhost never sends Grow's callback to production.
import { createClient } from '@supabase/supabase-js';
import { APP_URL } from '@/lib/appUrl';
import { supabaseBookRepo, supabaseBookAccounts } from '@/lib/bookSaleServer';

export const admin = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
export const repo = () => supabaseBookRepo(admin());
export const accounts = () => supabaseBookAccounts(admin());
export const originOf = (request: Request): string => (process.env.VERCEL ? APP_URL : new URL(request.url).origin);
export const NO_STORE = { 'Cache-Control': 'private, no-store' };
