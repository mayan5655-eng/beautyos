// app/api/facebook/oauth/callback/route.ts
// Handles the OAuth callback from Facebook

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '../../../../../lib/supabase/server';
import { createClient as createServiceClient } from '@supabase/supabase-js';
import { FacebookClient, mergePages } from '../../../../../lib/facebook/client';
import { encryptToken } from '../../../../../lib/facebook/encryption';
import { APP_URL } from '../../../../../lib/appUrl';
import { isDemoTenantId } from '../../../../../lib/demoTenants';

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const errorParam = searchParams.get('error');
  const errorReason = searchParams.get('error_reason');

  // Was `|| ''`, which is worse than no fallback: every redirect below became a
  // bare path like "/dashboard?fb_error=...", and NextResponse.redirect needs an
  // absolute URL, so the error paths threw instead of redirecting. Line 67 also
  // feeds the token exchange, where this must match /oauth/start exactly - hence
  // the shared resolver rather than a second literal.
  const appUrl = APP_URL;

  if (errorParam) {
    console.error('Facebook OAuth error:', errorParam, errorReason);
    return NextResponse.redirect(
      `${appUrl}/dashboard?fb_error=${encodeURIComponent(errorReason || errorParam)}`
    );
  }

  if (!code || !state) {
    return NextResponse.redirect(
      `${appUrl}/dashboard?fb_error=missing_parameters`
    );
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.redirect(
        `${appUrl}/login?fb_error=not_authenticated`
      );
    }

    // State verification, two layers. The cookie is the fast path; the
    // facebook_oauth_states row written by /oauth/start is the fallback for
    // round-trips where a sameSite=lax cookie does not survive (popups,
    // browser-context switches). The row must belong to THIS user and be
    // fresh; it is consumed (deleted) whichever path validated, so a state
    // can never be replayed.
    const cookieState = request.cookies.get('fb_oauth_state')?.value;
    const svc = createServiceClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    let stateValid = !!cookieState && cookieState === state;
    if (!stateValid) {
      const { data: stateRow, error: stateReadError } = await svc
        .from('facebook_oauth_states')
        .select('user_id, created_at')
        .eq('state', state)
        .maybeSingle();
      if (stateReadError) {
        console.error('[fb-oauth] state row read FAILED:', stateReadError.message);
      }
      stateValid =
        !!stateRow &&
        stateRow.user_id === user.id &&
        Date.now() - new Date(stateRow.created_at).getTime() < 10 * 60 * 1000;
    }

    // Consume the row regardless of which layer validated (or neither).
    await svc.from('facebook_oauth_states').delete().eq('state', state);

    if (!stateValid) {
      console.error('[fb-oauth] state invalid: no matching cookie and no fresh row for this user');
      return NextResponse.redirect(
        `${appUrl}/dashboard?fb_error=invalid_state`
      );
    }

    const { data: tenantData, error: tenantError } = await supabase.rpc(
      'get_user_tenant_id'
    );

    if (tenantError || !tenantData) {
      console.error('Failed to get tenant ID:', tenantError);
      return NextResponse.redirect(
        `${appUrl}/dashboard?fb_error=no_tenant`
      );
    }

    const tenantId = tenantData;

    // A demo tenant (lib/demoTenants.ts) has no real Facebook page to connect,
    // and must never subscribe a real page's lead-ad webhook to this account.
    // Checked before the token exchange even starts - there is nothing
    // legitimate this flow can do for a demo tenant.
    if (isDemoTenantId(tenantId)) {
      return NextResponse.redirect(`${appUrl}/dashboard?fb_error=demo_blocked`);
    }

    // The Page rows are written with the service role (the token columns are not writable or readable by a session,
    // revoke_secret_columns_from_browser_2026-12-28.sql, audit LO-10), which skips the table's policies. So their two
    // conditions are checked here, before anything is exchanged with Meta: she is an owner or admin of this business
    // (tenants_manage_own_pages), and the business is active (facebook_pages_require_active_insert). Unknown is "no".
    const { data: canManage, error: roleError } = await supabase.rpc('is_tenant_admin_or_owner', { target_tenant_id: tenantId });
    if (roleError || canManage !== true) {
      console.error('[fb-oauth] not an owner/admin of the business, or the check failed:', roleError?.message || canManage);
      return NextResponse.redirect(`${appUrl}/dashboard?fb_error=not_allowed`);
    }
    const { data: active, error: activeError } = await supabase.rpc('is_tenant_active');
    if (activeError || active !== true) {
      console.error('[fb-oauth] business not active, or the check failed:', activeError?.message || active);
      return NextResponse.redirect(`${appUrl}/dashboard?fb_error=plan_inactive`);
    }

    const tokenResponse = await FacebookClient.exchangeCodeForToken(
      code,
      `${appUrl}/api/facebook/oauth/callback`
    );

    const longLivedToken = await FacebookClient.exchangeForLongLivedToken(
      tokenResponse.access_token
    );

    const fbClient = new FacebookClient(longLivedToken.access_token);
    // Her profile's Pages, plus the Pages she reaches only through a business portfolio (owned or client): a Page
    // owned by her business with full access there never comes back from /me/accounts. Best effort: getBusinessPages
    // never throws, and needs business_management, which is asked only when she connects for publishing.
    const profilePages = await fbClient.getUserPages();
    const businessPages = await fbClient.getBusinessPages();
    const pages = mergePages(profilePages, businessPages);
    console.log(`[fb-oauth] pages: ${profilePages.length} from the profile, ${businessPages.length} through a business, ${pages.length} in all`);

    // Who this Facebook user is (Meta's deauthorize / data-deletion callbacks name her by this id), which
    // permissions she actually granted, and her long-lived USER token, which is what the ad account is read
    // with (the Page token cannot list ad accounts). All best-effort: a failure here never blocks the connection.
    let fbUserId: string | null = null;
    let grantedScopes: string | null = null;
    try {
      fbUserId = await fbClient.getMyId();
      grantedScopes = (await fbClient.getGrantedPermissions()).join(',') || null;
    } catch (e) {
      console.error('Facebook /me lookup failed (connection continues):', e instanceof Error ? e.message : e);
    }
    const encryptedUserToken = encryptToken(longLivedToken.access_token);

    if (!pages || pages.length === 0) {
      return NextResponse.redirect(
        `${appUrl}/dashboard?fb_error=no_pages`
      );
    }

    const expiresAt = new Date();
    expiresAt.setSeconds(
      expiresAt.getSeconds() + (longLivedToken.expires_in || 5184000)
    );

    let savedCount = 0;
    let upsertFailed = false;
    let subscribeFailed = false;

    // A Page can belong to ONE business in Kalmea (leads are routed by page_id). Facebook returns every Page she manages;
    // the ones already connected to another of her businesses are skipped quietly, not counted as a failure.
    const { data: owned } = await svc.from('facebook_pages').select('page_id, tenant_id').in('page_id', pages.map((p: any) => String(p.id)));
    const takenElsewhere = new Set((owned || []).filter((r: any) => r.tenant_id !== tenantId).map((r: any) => String(r.page_id)));
    let skippedOther = 0;

    for (const page of pages) {
      if (takenElsewhere.has(String(page.id))) { skippedOther++; continue; }
      const encryptedPageToken = encryptToken(page.access_token);

      const baseRow = {
        tenant_id: tenantId,
        page_id: page.id,
        page_name: page.name,
        page_category: page.category,
        instagram_business_id: page.instagram_business_account?.id ?? null,
        page_access_token_encrypted: encryptedPageToken,
        long_lived_token_expires_at: expiresAt.toISOString(),
        connected_by_user_id: user.id,
        // Connecting again is an explicit act: a Page she had paused (Settings > connections) is turned back on.
        is_active: true,
      };
      // The user-level columns come from add_facebook_user_token.sql; until it is run the row is saved without them.
      let { error: upsertError } = await svc
        .from('facebook_pages')
        .upsert(
          { ...baseRow, fb_user_id: fbUserId, user_access_token_encrypted: encryptedUserToken, granted_scopes: grantedScopes },
          { onConflict: 'tenant_id,page_id' }
        );
      if (upsertError && /fb_user_id|user_access_token_encrypted|granted_scopes|schema cache|column/i.test(upsertError.message || '')) {
        ({ error: upsertError } = await svc.from('facebook_pages').upsert(baseRow, { onConflict: 'tenant_id,page_id' }));
      }

      if (upsertError && (upsertError as any).code === '23505') {
        skippedOther++; // connected to another business meanwhile
      } else if (upsertError) {
        console.error('Failed to save page:', page.id, upsertError);
        upsertFailed = true;
      } else {
        savedCount++;

        // Subscribe the page to the app's leadgen webhook. Without this call
        // Meta never sends a single event - saving the token alone connects
        // nothing. This was the missing link that kept the webhook route from
        // ever receiving a real lead.
        try {
          const ok = await fbClient.subscribePageToWebhook(page.id, page.access_token);
          if (!ok) {
            console.error('Webhook subscribe returned success=false for page:', page.id);
            subscribeFailed = true;
          } else {
            console.log('Page subscribed to leadgen webhook:', page.id);
          }
        } catch (subscribeError) {
          // Typically a missing pages_manage_metadata grant. The page row is
          // saved either way; the redirect below surfaces the failure instead
          // of claiming a working connection.
          console.error('Webhook subscribe failed for page:', page.id, subscribeError);
          subscribeFailed = true;
        }
      }
    }

    if (savedCount === 0 && skippedOther > 0 && !upsertFailed) {
      const response = NextResponse.redirect(`${appUrl}/dashboard?fb_error=page_taken`);
      response.cookies.delete('fb_oauth_state');
      return response;
    }

    // Surface failures instead of falsely reporting success.
    if (upsertFailed) {
      const response = NextResponse.redirect(
        `${appUrl}/dashboard?fb_error=save_failed`
      );
      response.cookies.delete('fb_oauth_state');
      return response;
    }

    // Saved but not subscribed is NOT success: leads will not arrive. Tell her.
    if (subscribeFailed) {
      const response = NextResponse.redirect(
        `${appUrl}/dashboard?fb_error=subscribe_failed`
      );
      response.cookies.delete('fb_oauth_state');
      return response;
    }

    const response = NextResponse.redirect(
      `${appUrl}/dashboard?fb_success=true&pages=${savedCount}`
    );
    response.cookies.delete('fb_oauth_state');

    return response;
  } catch (error) {
    console.error('Facebook OAuth callback error:', error);
    // Carry the real reason to the toast instead of a generic "failed". The
    // message is our own or Meta's error text, truncated; it contains no
    // token or secret (those never appear in thrown messages here), and
    // hiding it produced exactly the silent-failure loop this flow is
    // supposed to be rid of.
    const reason =
      error instanceof Error ? error.message : String(error);
    return NextResponse.redirect(
      `${appUrl}/dashboard?fb_error=callback_failed&fb_reason=${encodeURIComponent(reason.slice(0, 300))}`
    );
  }
}