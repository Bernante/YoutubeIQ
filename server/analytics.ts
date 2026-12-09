import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import type http from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import type { Telegram } from './alerts.ts';
import { cookie, randomToken, readCookies, sameText, sendPage } from './auth.ts';
import { InputError } from './channels.ts';
import { LOCAL_HOSTS, serverSettings } from './config.ts';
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
// While the Google sign-in app is in Testing mode, Google ends the access after 7 days (DECISIONS.md #16).
const REMIND_AFTER_MS = 6 * DAY;
const BACK = '/#/research/keywords?sub=top';

export type SearchTerm = { term: string; views: number; minutes: number };
export type TopSearchTerms =
  | { connected: false; reconnect?: true }
  | { connected: true; days: number; terms: SearchTerm[]; updatedAt: string };

/** Google refused the stored refresh token (revoked, expired, or unreadable): I must connect again. */
class RevokedError extends Error {}

const CACHE_PREFIX = 'tst:';
const cacheKey = (days: number) => CACHE_PREFIX + days;

/**
 * "Connect my channel" (ticket 13): Google sign-in with read-only YouTube Analytics, using the Desktop OAuth client
 * from .env, then my channel's top YouTube-search terms. The refresh token is kept encrypted in the local database.
 */
export function createAnalytics(deps: {
  db: DatabaseSync; env: Record<string, string | undefined>; now: () => Date; fetch: typeof globalThis.fetch; telegram: Telegram;
}) {
  const { db } = deps;
  const clientId = deps.env.YOUTUBE_OAUTH_CLIENT_ID?.trim() ?? '';
  const clientSecret = deps.env.YOUTUBE_OAUTH_CLIENT_SECRET?.trim() ?? '';
  const { publicUrl } = serverSettings(deps.env);
  const redirectUri = publicUrl + '/api/analytics/callback';
  // The key comes from .env, which is not in the database or its nightly backup, so a copied database can't be used.
  const key = createHash('sha256').update('youtubeiq analytics token|' + clientSecret).digest();

  const readRow = db.prepare('SELECT refresh_token, status, connected_at, reminded_at FROM analytics_connection WHERE id = 1');
  const writeRow = db.prepare(`INSERT INTO analytics_connection (id, refresh_token, status, connected_at, reminded_at) VALUES (1, ?, 'ok', ?, NULL)
    ON CONFLICT (id) DO UPDATE SET refresh_token = excluded.refresh_token, status = 'ok', connected_at = excluded.connected_at, reminded_at = NULL`);
  const setRevoked = db.prepare("UPDATE analytics_connection SET status = 'revoked' WHERE id = 1");
  const setReminded = db.prepare('UPDATE analytics_connection SET reminded_at = ? WHERE id = 1');
  const deleteRow = db.prepare('DELETE FROM analytics_connection WHERE id = 1');
  const readCache = db.prepare('SELECT payload, fetched_at FROM keyword_cache WHERE cache_key = ?');
  const writeCache = db.prepare(`INSERT INTO keyword_cache (cache_key, payload, fetched_at) VALUES (?, ?, ?)
    ON CONFLICT (cache_key) DO UPDATE SET payload = excluded.payload, fetched_at = excluded.fetched_at`);
  const clearCache = db.prepare(`DELETE FROM keyword_cache WHERE cache_key LIKE '${CACHE_PREFIX}%'`);
  type Row = { refresh_token: string; status: string; connected_at: string; reminded_at: string | null };
  let cachedAccess: { token: string; expiresAt: number } | null = null;

  /** AES-256-GCM; stored as base64url(iv | tag | ciphertext). */
  function encrypt(text: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64url');
  }
  function decrypt(stored: string): string {
    const raw = Buffer.from(stored, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    try {
      return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
    } catch {
      throw new RevokedError(); // the client secret in .env changed: the old token can't be read
    }
  }

  function markRevoked(): TopSearchTerms {
    setRevoked.run();
    cachedAccess = null;
    return { connected: false, reconnect: true };
  }

  function remember(body: { access_token?: string; expires_in?: number }) {
    cachedAccess = body.access_token ? { token: body.access_token, expiresAt: deps.now().getTime() + ((body.expires_in ?? 3600) - 60) * 1000 } : null;
  }

  const googleForm = (url: string, form: Record<string, string>) => deps.fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form).toString(),
  });

  function redirect(res: http.ServerResponse, location: string, cookies: string[] = []) {
    res.writeHead(302, { location, 'set-cookie': cookies, 'cache-control': 'no-store' });
    res.end();
  }

  /** Sends me to Google; the one-time state ties Google's answer to this browser. */
  function connect(res: http.ServerResponse) {
    if (!clientId || !clientSecret) throw new InputError('Add YOUTUBE_OAUTH_CLIENT_ID and YOUTUBE_OAUTH_CLIENT_SECRET to .env (scripts/setup-wizard.sh) first.');
    // shortcut: the Desktop OAuth client only accepts a localhost callback; a public address needs a Web client (cloud move).
    if (!LOCAL_HOSTS.includes(new URL(publicUrl).hostname)) {
      throw new InputError('Connect my channel works on the laptop only for now: the Desktop OAuth client accepts only a localhost address.');
    }
    const state = randomToken();
    const to = new URL(GOOGLE_AUTH);
    to.search = new URLSearchParams({
      client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope: SCOPE, state,
      access_type: 'offline', prompt: 'consent', // consent: Google only hands out a refresh token when asked
    }).toString();
    redirect(res, to.href, [cookie(STATE_COOKIE, state, 10 * 60)]);
  }

  /** Google sends me back here with a one-time code (or an error); swap the code for a refresh token and keep that. */
  async function callback(req: http.IncomingMessage, res: http.ServerResponse, url: URL) {
    const clearState = cookie(STATE_COOKIE, '', 0);
    const back = { href: BACK, label: 'Back to Keywords' };
    const expected = readCookies(req).get(STATE_COOKIE);
    const state = url.searchParams.get('state');
    if (!expected || !state || !sameText(state, expected)) {
      return sendPage(res, 400, 'Connect expired', 'That link is old or was opened in another browser. Start again from Top Search Terms.', [clearState], back);
    }
    const code = url.searchParams.get('code');
    if (!code) {
      const denied = url.searchParams.get('error') === 'access_denied';
      return sendPage(res, 400, denied ? 'Connect cancelled' : 'Connect failed',
        denied ? 'You cancelled at Google, so nothing was connected.' : `Google answered: ${url.searchParams.get('error') ?? 'no code'}. Try again.`, [clearState], back);
    }
    const tokenRes = await googleForm(GOOGLE_TOKEN, { code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code' });
    const body = tokenRes.ok ? await tokenRes.json() as { access_token?: string; refresh_token?: string; expires_in?: number } : {};
    if (!body.refresh_token) {
      return sendPage(res, 502, 'Connect failed', `Google gave no lasting access (token ${tokenRes.status}). Try again.`, [clearState], back);
    }
    writeRow.run(encrypt(body.refresh_token), deps.now().toISOString());
    clearCache.run();
    remember(body);
    redirect(res, BACK, [clearState]);
  }

  /** A valid access token, refreshed from the stored refresh token when the last one is about to expire. */
  async function accessToken(refreshToken: string): Promise<string> {
    if (cachedAccess && cachedAccess.expiresAt > deps.now().getTime()) return cachedAccess.token;
    const res = await googleForm(GOOGLE_TOKEN, { refresh_token: refreshToken, client_id: clientId, client_secret: clientSecret, grant_type: 'refresh_token' });
    const body = await res.json().catch(() => ({})) as { access_token?: string; expires_in?: number; error?: string };
    if (body.error === 'invalid_grant') throw new RevokedError();
    if (body.error === 'invalid_client' || body.error === 'unauthorized_client') {
      throw new YouTubeError('Google refused the OAuth client: check YOUTUBE_OAUTH_CLIENT_ID and YOUTUBE_OAUTH_CLIENT_SECRET in .env.');
    }
    if (!res.ok || !body.access_token) throw new YouTubeError(`Google sign-in refresh failed (${res.status}). Try again later.`);
    remember(body);
    return body.access_token;
  }

  function reportUrl(days: number, now: Date): URL {
    const url = new URL(REPORTS);
    url.search = new URLSearchParams({
      ids: 'channel==MINE',
      startDate: pacificDay(new Date(now.getTime() - (days - 1) * DAY)), // both dates included: 7 days = 7 calendar days
      endDate: pacificDay(now),
      metrics: 'views,estimatedMinutesWatched',
      dimensions: 'insightTrafficSourceDetail',
      filters: 'insightTrafficSourceType==YT_SEARCH',
      sort: '-views',
      maxResults: '25',
    }).toString();
    return url;
  }

  async function topSearchTerms(days: number): Promise<TopSearchTerms> {
    const row = readRow.get() as Row | undefined;
    if (!row) return { connected: false };
    if (row.status === 'revoked') return { connected: false, reconnect: true };
    const cached = readCache.get(cacheKey(days)) as { payload: string; fetched_at: string } | undefined;
    if (cached && deps.now().getTime() - Date.parse(cached.fetched_at) < CACHE_MS) return JSON.parse(cached.payload);

    const now = deps.now();
    let res: Response;
    try {
      const refreshToken = decrypt(row.refresh_token);
      res = await deps.fetch(reportUrl(days, now), { headers: { authorization: `Bearer ${await accessToken(refreshToken)}` } });
      if (res.status === 401) { // the access token died early: one fresh one, then give up
        cachedAccess = null;
        res = await deps.fetch(reportUrl(days, now), { headers: { authorization: `Bearer ${await accessToken(refreshToken)}` } });
        if (res.status === 401) throw new RevokedError();
      }
    } catch (err) {
      if (err instanceof RevokedError) return markRevoked();
      throw err;
    }
    if (res.status === 403) {
      throw new YouTubeError('YouTube Analytics refused (403): turn on the YouTube Analytics API in Google Cloud (APIs & Services > Library), then try again.');
    }
    if (!res.ok) throw new YouTubeError(`YouTube Analytics answered ${res.status}. Try again later.`);
    const body = await res.json() as { rows?: [string, number, number][] };
    const terms = (body.rows ?? []).map(([term, views, minutes]) => ({ term, views, minutes })).sort((a, b) => b.views - a.views);
    const result: TopSearchTerms = { connected: true, days, terms, updatedAt: now.toISOString() };
    writeCache.run(cacheKey(days), JSON.stringify(result), now.toISOString());
    return result;
  }

  /** Forgets the channel here and asks Google to end the access (best effort: forgetting it here is what matters). */
  async function disconnect() {
    const row = readRow.get() as Row | undefined;
    deleteRow.run();
    clearCache.run();
    cachedAccess = null;
    if (!row) return;
    let token: string;
    try { token = decrypt(row.refresh_token); } catch { return; }
    await googleForm(GOOGLE_REVOKE, { token }).catch(() => {});
  }

  /** Daily job: one Telegram reminder per connection, a day before Google's 7-day Testing-mode limit. */
  async function remindReconnect() {
    const row = readRow.get() as Row | undefined;
    if (!row || row.status !== 'ok' || row.reminded_at) return;
    if (deps.now().getTime() - Date.parse(row.connected_at) < REMIND_AFTER_MS) return;
    await deps.telegram.send('youtubeIQ: reconnect your channel. Google ends the YouTube Analytics connection tomorrow (sign-in app in Testing mode). '
      + 'Open Research > Keywords > Top Search Terms and click Disconnect, then Connect my channel.');
    setReminded.run(deps.now().toISOString());
  }

  return { connect, callback, topSearchTerms, disconnect, remindReconnect };
}
export type Analytics = ReturnType<typeof createAnalytics>;
