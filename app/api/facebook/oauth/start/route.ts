// app/api/facebook/oauth/start/route.ts
// Initiates Facebook OAuth flow

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '../../../../../lib/supabase/server';
import { createClient as createServiceClient } from '@supabase/supabase-js';
import { APP_URL, APP_URL_IS_CONFIGURED } from '../../../../../lib/appUrl';
import crypto from 'crypto';
import { campaignTemplatesVisible, fbConnectVisible, fbConnectEnabled, contentPublishVisible } from '../../../../../lib/featureFlags';

// Service-role client for the state row. facebook_oauth_states has RLS with no
// policies (REVOKE ALL), which is correct: only these two OAuth routes may
// touch it, and they authenticate the user themselves before doing so.
function admin() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

// The full set the lead pipeline needs:
//   pages_show_list        - enumerate the user's pages (getUserPages)
//   pages_manage_metadata  - subscribe the page to the app's leadgen webhook
//   pages_read_engagement  - read page content the token is scoped to
//   leads_retrieval        - fetch lead field data from the Graph API
//
// These require App Review before a user WITHOUT a role on the app can grant
// them. While the app is in Development Mode they work for admins/developers/
// testers of the app - which is how the flow is tested end-to-end before
// review. (They were temporarily reduced to public_profile alone; that made
// the OAuth dance completable but the resulting tokens useless for leads.)
//   ads_read               - the campaign dashboard and the daily ad-spend pull read her ad account. It needs a USER
//                            token (the Page token cannot list ad accounts), which the callback now stores. Until Meta
//                            approves it, a person without a role on the app simply is not granted it and the dashboard
//                            says so. Set FACEBOOK_REQUEST_ADS_READ=false to stop asking for it.
const FACEBOOK_SCOPES = [
  'public_profile',
  'pages_show_list',
  'pages_manage_metadata',
  'pages_read_engagement',
  'leads_retrieval',
  ...(process.env.FACEBOOK_REQUEST_ADS_READ === 'false' ? [] : ['ads_read']),
].join(',');

// Automatic publishing from the content plan (docs/specs/content-publishing.md, stage 2) asks for MORE: posting to her
// Page and to the Instagram account linked to it. Asked only when she connects FOR publishing (?publish=1), so the lead
// connection is never put at risk by a permission name Meta does not recognise. The names for the Facebook Login route
// are UNVERIFIED (Meta renamed the Instagram-Login ones in 2025): FACEBOOK_PUBLISH_SCOPES overrides them without a code
// change once the App Dashboard confirms them. Until Meta approves them, only people with a role on the app get them.
// business_management: read the Pages she reaches through her business portfolio (lib/facebook/client.ts getBusinessPages).
const DEFAULT_PUBLISH_SCOPES = 'pages_manage_posts,instagram_basic,instagram_content_publish,business_management';
// Campaign templates (docs/specs/campaign-templates.md) ask for the permission to CREATE ads: ads_management, and
// pages_manage_ads for the lead form on her Page. Asked ONLY with ?create=1 AND only when the switch is on for her business
// (campaignTemplatesVisible), so nobody is asked for it before Meta approves it and the owner turns it on.
const CREATE_SCOPES = ['ads_management', 'pages_manage_ads'];
function scopesFor(publish: boolean, create = false): string {
  const extra = publish ? (process.env.FACEBOOK_PUBLISH_SCOPES || DEFAULT_PUBLISH_SCOPES).split(',').map((s) => s.trim()).filter((s) => /^[a-z_]+$/.test(s)) : [];
  if (!publish && !create) return FACEBOOK_SCOPES;
  return [...new Set([...FACEBOOK_SCOPES.split(','), ...extra, ...(create ? CREATE_SCOPES : [])])].join(',');
}

/** May this business start the Facebook connection at all? Any doubt = no. */
async function connectAllowed(supabase: Awaited<ReturnType<typeof createClient>>, publish: boolean): Promise<boolean> {
  try {
    const { data: tenantId } = await supabase.rpc('get_user_tenant_id');
    if (!tenantId) return false;
    const { data: settings, error } = await admin().from('settings').select('automations').eq('tenant_id', tenantId).maybeSingle();
    if (error || !settings) return fbConnectEnabled();
    return fbConnectVisible(settings as never) || (publish && contentPublishVisible(settings as never));
  } catch { return false; }
}

/** ?create=1 counts only for a business whose switch is on. Any doubt = no. */
async function createAllowed(supabase: Awaited<ReturnType<typeof createClient>>): Promise<boolean> {
  try {
    const { data: tenantId } = await supabase.rpc('get_user_tenant_id');
    if (!tenantId) return false;
    const { data: settings } = await admin().from('settings').select('*').eq('tenant_id', tenantId).maybeSingle();
    return campaignTemplatesVisible((settings || {}) as never);
  } catch { return false; }
}

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      // Opened as a link in a browser that is not signed in to Kalmea: sign in, then come straight back here (with the
      // same ?publish=1), instead of a bare JSON error. A script call still gets the JSON.
      if ((request.headers.get('accept') || '').includes('text/html')) {
        const back = `/api/facebook/oauth/start${request.nextUrl.search}`;
        return NextResponse.redirect(`${APP_URL}/login?next=${encodeURIComponent(back)}`);
      }
      return NextResponse.json(
        { error: 'You must be logged in to connect Facebook' },
        { status: 401 }
      );
    }

    // Off until Meta approves the app (map 2026-12-28 round 2): the connect button is hidden while the switch is off, and now the
    // route refuses too. On for her business with fbConnectVisible, or, for publishing only (?publish=1), with her publishing
    // switch (contentPublishVisible). Any doubt = no.
    if (!(await connectAllowed(supabase, request.nextUrl.searchParams.get('publish') === '1'))) {
      return NextResponse.json({ error: 'not available' }, { status: 404 });
    }

    const appId = process.env.FACEBOOK_APP_ID;
    // Shared resolver: the redirect_uri built here must match the one the
    // callback sends during the token exchange byte for byte, or Facebook
    // rejects it. Previously this had no fallback at all, so a missing env var
    // failed the whole integration with "not configured".
    const appUrl = APP_URL;

    if (!appId) {
      return NextResponse.json(
        { error: 'Facebook integration is not configured' },
        { status: 500 }
      );
    }

    const state = crypto.randomBytes(32).toString('hex');

    const redirectUri = `${appUrl}/api/facebook/oauth/callback`;
    const fbAuthUrl = new URL('https://www.facebook.com/v21.0/dialog/oauth');
    fbAuthUrl.searchParams.set('client_id', appId);
    fbAuthUrl.searchParams.set('redirect_uri', redirectUri);
    fbAuthUrl.searchParams.set('state', state);
    const create = request.nextUrl.searchParams.get('create') === '1' && await createAllowed(supabase);
    const scope = scopesFor(request.nextUrl.searchParams.get('publish') === '1', create);
    fbAuthUrl.searchParams.set('scope', scope);
    fbAuthUrl.searchParams.set('response_type', 'code');

    // Diagnostic: ?dryrun=1 returns the URL we would redirect to instead of
    // redirecting. This is the ONLY way to see what Meta actually receives -
    // the browser 302s straight to facebook.com and the dialog does not echo
    // its parameters back - and it settles in one look whether client_id is
    // the app being configured and whether redirect_uri points at localhost.
    // Requires the same login as the flow itself, so it leaks nothing a
    // connect click would not.
    if (request.nextUrl.searchParams.get('dryrun') === '1') {
      // Self-test the app credentials against Meta: a client_credentials
      // exchange succeeds only when FACEBOOK_APP_ID and FACEBOOK_APP_SECRET
      // belong to the same app. This answers "is the secret in this
      // deployment right?" without exposing a byte of it.
      let app_secret_valid: boolean | null = null;
      let app_secret_error: string | null = null;
      const appSecret = process.env.FACEBOOK_APP_SECRET;
      if (!appSecret) {
        app_secret_error = 'FACEBOOK_APP_SECRET is not set';
      } else {
        try {
          const probe = await fetch(
            'https://graph.facebook.com/oauth/access_token?' +
              new URLSearchParams({
                client_id: appId,
                client_secret: appSecret,
                grant_type: 'client_credentials',
              }).toString()
          );
          app_secret_valid = probe.ok;
          if (!probe.ok) {
            const body = await probe.text();
            // Meta's error body carries no secret material.
            app_secret_error = body.slice(0, 300);
          }
        } catch (probeError) {
          app_secret_error = probeError instanceof Error ? probeError.message : String(probeError);
        }
      }
      return NextResponse.json({
        client_id: appId,
        redirect_uri: redirectUri,
        scope,
        app_url_from_env: APP_URL_IS_CONFIGURED,
        app_secret_valid,
        app_secret_error,
        full_url: fbAuthUrl.toString(),
      });
    }

    // Resolve the tenant the same way every other route does - the
    // get_user_tenant_id() RPC on the session client - and fail loudly if it
    // comes back null: a user with no tenant has nothing to connect a page TO,
    // and must not be sent to Meta's consent dialog at all.
    const { data: tenantId, error: tenantError } = await supabase.rpc(
      'get_user_tenant_id'
    );
    if (tenantError || !tenantId) {
      console.error('[fb-oauth] tenant resolution FAILED - refusing to redirect to Meta:', tenantError?.message || 'null tenant');
      return NextResponse.json(
        { error: 'Could not resolve your business account', detail: tenantError?.message || 'no tenant for this user' },
        { status: 500 }
      );
    }

    // Persist the state server-side BEFORE redirecting to Meta, and fail
    // loudly if that write fails - never send the user to the consent dialog
    // with nothing for the callback to verify against. The cookie set below
    // remains as the fast path, but a sameSite=lax cookie can be lost across
    // popup/browser-context round-trips; the row is the fallback that survives
    // that. Check error, not data: an insert returning no error IS the success.
    // (After the dryrun return above, so diagnostics do not litter state rows.)
    const { error: stateError } = await admin()
      .from('facebook_oauth_states')
      .insert({ state, user_id: user.id, tenant_id: tenantId });

    if (stateError) {
      console.error('[fb-oauth] state insert FAILED - refusing to redirect to Meta:', stateError.code || '', stateError.message);
      return NextResponse.json(
        { error: 'Failed to persist OAuth state', detail: stateError.message },
        { status: 500 }
      );
    }

    const response = NextResponse.redirect(fbAuthUrl.toString());
    response.cookies.set('fb_oauth_state', state, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 60 * 10,
      path: '/',
    });

    return response;
  } catch (error) {
    console.error('Facebook OAuth start error:', error);
    return NextResponse.json(
      { error: 'Failed to start Facebook authorization' },
      { status: 500 }
    );
  }
}