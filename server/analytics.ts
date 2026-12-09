import type http from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { cookie, randomToken, readCookies, sameText, sendPage } from './auth.ts';
import { InputError } from './channels.ts';
import { serverSettings } from './config.ts';
import { pacificDay } from './pacific.ts';
import { YouTubeError } from './youtube.ts';

const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';
const GOOGLE_REVOKE = 'https://oauth2.googleapis.com/revoke';
const REPORTS = 'https://youtubeanalytics.googleapis.com/v2/reports';
const SCOPE = 'https://www.googleapis.com/auth/yt-analytics.readonly';
const STATE_COOKIE = 'yiq_connect';
const CACHE_MS = 6 * 3_600_000;
const DAY = 86_400_000;
const BACK = '/#/research/keywords?sub=top';
export const PERIODS = [7, 28, 90] as const;

export type SearchTerm = { term: string; views: number; minutes: number };
export type TopSearchTerms =
  | { connected: false; reconnect?: true }
  | { connected: true; days: number; terms: SearchTerm[]; updatedAt: string };

/** Google refused the stored refresh token (revoked, or the app's access was removed). */
class RevokedError extends Error {}

/**
 * "Connect my channel" (ticket 13): Google sign-in with read-only YouTube Analytics, using the Desktop OAuth client
 * from .env, then my channel's top YouTube-search terms. The refresh token stays in the local database only.
 */
export function createAnalytics(deps: { db: DatabaseSync; env: Record<string, string | undefined>; now: () => Date; fetch: typeof globalThis.fetch }) {
  const { db } = deps;
  const clientId = deps.env.YOUTUBE_OAUTH_CLIENT_ID?.trim() ?? '';
  const clientSecret = deps.env.YOUTUBE_OAUTH_CLIENT_SECRET?.trim() ?? '';
  const redirectUri = serverSettings(deps.env).publicUrl + '/api/analytics/callback';
  const readToken = db.prepare('SELECT refresh_token, status FROM analytics_connection WHERE id = 1');
  const writeToken = db.prepare(`INSERT INTO analytics_connection (id, refresh_token, status, connected_at) VALUES (1, ?, 'ok', ?)
    ON CONFLICT (id) DO UPDATE SET refresh_token = excluded.refresh_token, status = 'ok', connected_at = excluded.connected_at`);
  const markRevoked = db.prepare("UPDATE analytics_connection SET status = 'revoked' WHERE id = 1");
  const deleteToken = db.prepare('DELETE FROM analytics_connection WHERE id = 1');
  const readCache = db.prepare('SELECT payload, fetched_at FROM keyword_cache WHERE cache_key = ?');
  const writeCache = db.prepare(`INSERT INTO keyword_cache (cache_key, payload, fetched_at) VALUES (?, ?, ?)
    ON CONFLICT (cache_key) DO UPDATE SET payload = excluded.payload, fetched_at = excluded.fetched_at`);
  const clearCache = db.prepare("DELETE FROM keyword_cache WHERE cache_key LIKE 'tst:%'");
  let access: { token: string; expiresAt: number } | null = null;

  function redirect(res: http.ServerResponse, location: string, cookies: string[] = []) {
    res.writeHead(302, { location, 'set-cookie': cookies, 'cache-control': 'no-store' });
    res.end();
  }

  /** Sends me to Google; the one-time state ties Google's answer to this browser. */
  function connect(res: http.ServerResponse) {
    if (!clientId || !clientSecret) throw new InputError('Add YOUTUBE_OAUTH_CLIENT_ID and YOUTUBE_OAUTH_CLIENT_SECRET to .env (scripts/setup-wizard.sh) first.');
    const state = randomToken();
    const to = new URL(GOOGLE_AUTH);
    to.search = new URLSearchParams({
      client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope: SCOPE, state,
      access_type: 'offline', prompt: 'consent', // consent: Google only hands out a refresh token when asked
    }).toString();
    redirect(res, to.href, [cookie(STATE_COOKIE, state, 10 * 60)]);
  }

  /** Google sends me back here with a one-time code; swap it for a refresh token and keep that. */
  async function callback(req: http.IncomingMessage, res: http.ServerResponse, url: URL) {
    const clearState = cookie(STATE_COOKIE, '', 0);
    const back = { href: BACK, label: 'Back to Keywords' };
    const expected = readCookies(req).get(STATE_COOKIE);
    const state = url.searchParams.get('state');
    const code = url.searchParams.get('code');
    if (!expected || !state || !sameText(state, expected) || !code) {
      return sendPage(res, 400, 'Connect expired', 'That link is old or was opened in another browser. Start again from Top Search Terms.', [clearState], back);
    }
    const tokenRes = await deps.fetch(GOOGLE_TOKEN, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code' }).toString(),
    });
    const body = tokenRes.ok ? await tokenRes.json() as { access_token?: string; refresh_token?: string; expires_in?: number } : {};
    if (!body.refresh_token) {
      return sendPage(res, 502, 'Connect failed', `Google gave no lasting access (token ${tokenRes.status}). Try again.`, [clearState], back);
    }
    writeToken.run(body.refresh_token, deps.now().toISOString());
    clearCache.run();
    access = body.access_token ? { token: body.access_token, expiresAt: deps.now().getTime() + ((body.expires_in ?? 3600) - 60) * 1000 } : null;
    redirect(res, BACK, [clearState]);
  }

  /** A valid access token, refreshed from the stored refresh token when the last one is about to expire. */
  async function accessToken(refreshToken: string): Promise<string> {
    if (access && access.expiresAt > deps.now().getTime()) return access.token;
    const res = await deps.fetch(GOOGLE_TOKEN, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ refresh_token: refreshToken, client_id: clientId, client_secret: clientSecret, grant_type: 'refresh_token' }).toString(),
    });
    if (res.status === 400 || res.status === 401) throw new RevokedError();
    if (!res.ok) throw new YouTubeError(`Google sign-in refresh failed (${res.status}). Try again later.`);
    const body = await res.json() as { access_token: string; expires_in?: number };
    access = { token: body.access_token, expiresAt: deps.now().getTime() + ((body.expires_in ?? 3600) - 60) * 1000 };
    return access.token;
  }

  async function topSearchTerms(days: number): Promise<TopSearchTerms> {
    const row = readToken.get() as { refresh_token: string; status: string } | undefined;
    if (!row) return { connected: false };
    if (row.status === 'revoked') return { connected: false, reconnect: true };
    const key = 'tst:' + days;
    const cached = readCache.get(key) as { payload: string; fetched_at: string } | undefined;
    if (cached && deps.now().getTime() - Date.parse(cached.fetched_at) < CACHE_MS) return JSON.parse(cached.payload);

    let token: string;
    try {
      token = await accessToken(row.refresh_token);
    } catch (err) {
      if (!(err instanceof RevokedError)) throw err;
      markRevoked.run();
      access = null;
      return { connected: false, reconnect: true };
    }
    const now = deps.now();
    const url = new URL(REPORTS);
    url.search = new URLSearchParams({
      ids: 'channel==MINE',
      startDate: pacificDay(new Date(now.getTime() - days * DAY)),
      endDate: pacificDay(now),
      metrics: 'views,estimatedMinutesWatched',
      dimensions: 'insightTrafficSourceDetail',
      filters: 'insightTrafficSourceType==YT_SEARCH',
      sort: '-views',
      maxResults: '25',
    }).toString();
    const res = await deps.fetch(url, { headers: { authorization: `Bearer ${token}` } });
    if (res.status === 401) { access = null; markRevoked.run(); return { connected: false, reconnect: true }; }
    if (!res.ok) throw new YouTubeError(`YouTube Analytics answered ${res.status}. Try again later.`);
    const body = await res.json() as { rows?: [string, number, number][] };
    const terms = (body.rows ?? []).map(([term, views, minutes]) => ({ term, views, minutes }))
      .sort((a, b) => b.views - a.views);
    const result: TopSearchTerms = { connected: true, days, terms, updatedAt: now.toISOString() };
    writeCache.run(key, JSON.stringify(result), now.toISOString());
    return result;
  }

  /** Forgets the channel here and asks Google to end the access (best effort: forgetting it here is what matters). */
  async function disconnect() {
    const row = readToken.get() as { refresh_token: string } | undefined;
    deleteToken.run();
    clearCache.run();
    access = null;
    if (row) {
      await deps.fetch(GOOGLE_REVOKE, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: row.refresh_token }).toString(),
      }).catch(() => {});
    }
  }

  return { connect, callback, topSearchTerms, disconnect };
}
