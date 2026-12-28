// lib/facebook/graphClient.ts
//
// SERVER ONLY. A small Graph API client for the campaign templates: GET and POST with HER token, one log line per call
// (metaLogLine: path, status, time, Meta's error code; never the token or the body), and Meta's error kept on the thrown
// error as err.fbError so graphErrorKind can tell an expired token from a missing permission.
// The token goes in the POST body / GET query, never in the path, so the logged path can never carry it.
import { metaLogLine } from './insights.js';
import { FB_API_VERSION } from './client.ts';
import type { Graph } from './campaignBuilder.ts';

export function makeGraph(token: string): Graph {
  const call = async (method: 'GET' | 'POST', path: string, params: Record<string, string>) => {
    // Video uploads go to Meta's video host; everything else to the Graph host.
    const host = /\/advideos$/.test(path) ? 'https://graph-video.facebook.com' : 'https://graph.facebook.com';
    const url = new URL(`${host}/${FB_API_VERSION}/${path}`);
    const body = new URLSearchParams({ ...params, access_token: token });
    if (method === 'GET') body.forEach((v, k) => url.searchParams.set(k, v));
    const started = Date.now();
    let res: Response;
    try {
      res = await fetch(url.toString(), method === 'POST' ? { method: 'POST', body } : { method: 'GET' });
    } catch (e) {
      console.log(metaLogLine(path, 'network-error', Date.now() - started, null, method));
      throw e;
    }
    const data: any = await res.json().catch(() => ({ error: { message: 'not JSON', code: -1 } }));
    console.log(metaLogLine(path, res.status, Date.now() - started, data?.error, method));
    if (data?.error) throw Object.assign(new Error(String(data.error.message || 'Facebook API error').slice(0, 300)), { fbError: data.error });
    return data;
  };
  return { get: (p, q) => call('GET', p, q), post: (p, q) => call('POST', p, q) };
}
