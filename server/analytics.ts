import type http from 'node:http';
import { isUnclaimed, me, myId, unclaimed, unlessSwitched, type Account } from './accounts.ts';
import type { Telegram } from './alerts.ts';
import { cookie, randomToken, readCookies, sameText } from './auth.ts';
import { InputError, type Channels } from './channels.ts';
import { isVercelPreview, LOCAL_HOSTS, serverSettings } from './config.ts';
import { pacificDay } from './pacific.ts';
import { decryptText, encryptText, MIN_TOKEN_KEY, tokenKey } from './token-crypt.ts';
import { privateKey, privateOf } from './searches.ts';
import { sendPage } from './sign-in-page.ts';
import { hashToken } from './sign-in-tools.ts';
import { QuotaExceededError, type createQuotaLedger } from './quota.ts';
import type { Queries, Store } from './store.ts';
import { createYouTube, NoAccessError, YouTubeError, type ChannelInfo } from './youtube.ts';

const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';
const GOOGLE_REVOKE = 'https://oauth2.googleapis.com/revoke';
const REPORTS = 'https://youtubeanalytics.googleapis.com/v2/reports';
const READ_ANALYTICS = 'https://www.googleapis.com/auth/yt-analytics.readonly';
const MANAGE_VIDEOS = 'https://www.googleapis.com/auth/youtube.force-ssl'; // private videos, captions, changing videos
const ASKED_FOR = [READ_ANALYTICS, MANAGE_VIDEOS];
const STATE_COOKIE = 'yiq_connect';
const CACHE_MS = 6 * 3_600_000;
const DAY = 86_400_000;
// While the Google sign-in app is in Testing mode, Google ends the access after 7 days (DECISIONS.md #16).
const ENDS_AFTER_MS = 7 * DAY;
const REMIND_AFTER_MS = 6 * DAY;
const BACK = '/#/channel-settings';

type NotConnected = { connected: false; reconnect?: true };
/** `missing`: why private videos, captions and changing videos don't work; null when they do. */
export type Connection = NotConnected | { connected: true; connectedAt: string; endsAt: string; missing: string | null };

export type SearchTerm = { term: string; views: number; minutes: number };
export type TopSearchTerms =
  | NotConnected
  | { connected: true; days: number; terms: SearchTerm[]; updatedAt: string };

/** A YouTube Analytics report, in the words of Google's API. */
export type ReportQuery = { startDate: string; endDate: string; metrics: string[]; dimensions: string[]; filters?: string; sort?: string; maxResults?: number };
export type Report = { columnHeaders?: { name: string }[]; rows?: (string | number | null)[][] };

/** YouTube searches that led to my videos, most views first: the last `days` Pacific days, today included. */
function searchTermsQuery(days: number, now: Date): ReportQuery {
  return {
    startDate: pacificDay(new Date(now.getTime() - (days - 1) * DAY)), endDate: pacificDay(now),
    metrics: ['views', 'estimatedMinutesWatched'], dimensions: ['insightTrafficSourceDetail'],
    filters: 'insightTrafficSourceType==YT_SEARCH', sort: '-views', maxResults: 25,
  };
}

/** Google refused the stored refresh token (revoked or expired): I must connect again. */
class RevokedError extends NoAccessError {}
/**
 * This place can't use the saved token (another TOKEN_KEY, or a client it doesn't have), though others sharing the
 * database may: show "Reconnect" here and leave the saved connection alone.
 */
class NotHereError extends NoAccessError {}

/** What the rest of the app does when an account's channel changes. */
export type ChannelChange = {
  /** Before another channel takes the place of mine: my connection still works. */
  prepare: () => Promise<unknown>;
  /** Nobody is connected to `channelId` any more: what only its connection gave goes. */
  forget: (tx: Queries, channelId: string) => Promise<unknown>;
  /** `who` connected a channel it didn't have before. */
  connected: (who: Account) => Promise<unknown>;
};

type ClientKind = 'desktop' | 'web';

/**
 * "Connect my channel" (ticket 13, online: vercel-supabase 11, wider: your-channel 01): Google sign-in for my YouTube
 * Analytics and, when I allow it, my private videos and captions. On the laptop it uses the Desktop OAuth client from .env; online the Web
 * client that signs people in. Each account (server/accounts.ts) has its own connection, which says what its channel is.
 * The refresh token is kept encrypted in the database, with the client that made it.
 */
export function createAnalytics(deps: {
  store: Store; env: Record<string, string | undefined>; now: () => Date; fetch: typeof globalThis.fetch; telegram: Telegram;
  channels: Channels; quota: ReturnType<typeof createQuotaLedger>;
}) {
  const { store } = deps;
  const env = (name: string) => deps.env[name]?.trim() ?? '';
  const CLIENTS: Record<ClientKind, { id: string; secret: string; settings: string }> = {
    desktop: { id: env('YOUTUBE_OAUTH_CLIENT_ID'), secret: env('YOUTUBE_OAUTH_CLIENT_SECRET'), settings: 'YOUTUBE_OAUTH_CLIENT_ID and YOUTUBE_OAUTH_CLIENT_SECRET in .env' },
    web: { id: env('GOOGLE_CLIENT_ID'), secret: env('GOOGLE_CLIENT_SECRET'), settings: "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Vercel's settings" },
  };
  const { publicUrl } = serverSettings(deps.env);
  const onLaptop = LOCAL_HOSTS.includes(new URL(publicUrl).hostname);
  const activeClient: ClientKind = onLaptop ? 'desktop' : 'web'; // the Desktop client only accepts a localhost callback
  const redirectUri = publicUrl + '/api/analytics/callback';
  const tokenKeyText = env('TOKEN_KEY');
  const key = tokenKey(deps.env, 'youtubeiq analytics token');

  type Row = { refresh_token: string; status: string; connected_at: string; reminded_at: string | null; client: ClientKind; scopes: string };
  /** My account's own connection, never another account's. */
  const readRow = () => store.get<Row>('SELECT refresh_token, status, connected_at, reminded_at, client, scopes FROM accounts WHERE email = $1 AND channel_id = $2 AND refresh_token IS NOT NULL', [me().key, myId()]);
  const clearCache = (tx: Queries, channelId: string) => tx.run('DELETE FROM keyword_cache WHERE starts_with(cache_key, $1)', [privateOf(channelId)]);
  const isConnected = async (q: Queries, channelId: string) => Boolean(await q.get("SELECT 1 FROM accounts WHERE channel_id = $1 AND status = 'ok'", [channelId]));
  /** Access tokens by the saved refresh token they were made with: one app serves several accounts. */
  const access = new Map<string, { token: string; expiresAt: number }>();

  function encrypt(text: string): string {
    if (!key) throw new InputError('No key to encrypt the Google access with: set TOKEN_KEY.'); // connect refuses before this
    return encryptText(key, text);
  }
  function decrypt(stored: string): string {
    const text = key && decryptText(key, stored);
    if (!text) throw new NotHereError(); // no key here, or made with another key (TOKEN_KEY, or the old Desktop secret)
    return text;
  }

  /** Google ended `row`; a connection saved since then stays. */
  async function markRevoked(row: Row) {
    await store.run("UPDATE accounts SET status = 'revoked' WHERE email = $1 AND refresh_token = $2", [me().key, row.refresh_token]);
    access.delete(row.refresh_token);
  }

  function remember(of: string, body: { access_token?: string; expires_in?: number }) {
    if (body.access_token) access.set(of, { token: body.access_token, expiresAt: deps.now().getTime() + ((body.expires_in ?? 3600) - 60) * 1000 });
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

  /** Why nobody can connect a channel here; null when it works. */
  function blocked(): string | null {
    if (isVercelPreview(deps.env)) return "Connecting a channel doesn't work on a branch preview: Google only accepts addresses listed in advance. Use the live app.";
    const client = CLIENTS[activeClient];
    if (!client.id || !client.secret) return `Add ${client.settings} first${onLaptop ? ' (scripts/setup-wizard.sh)' : ''}.`;
    if (!onLaptop && tokenKeyText.length < MIN_TOKEN_KEY) return `Add TOKEN_KEY (at least ${MIN_TOKEN_KEY} characters) to Vercel's settings and redeploy first: it encrypts the saved Google access.`;
    return null;
  }

  /** My email, as Google should suggest it; '' without sign-in. */
  const myEmail = () => (isUnclaimed(me().key) ? '' : me().key);

  /** Sends me to Google; the one-time state ties Google's answer to this browser and account. `straightOn`: right after signing in, without asking for the account again. */
  function connect(res: http.ServerResponse, { straightOn = false } = {}) {
    const why = blocked();
    if (why) throw new InputError(why);
    const client = CLIENTS[activeClient];
    const state = randomToken();
    const to = new URL(GOOGLE_AUTH);
    to.search = new URLSearchParams({
      client_id: client.id, redirect_uri: redirectUri, response_type: 'code', scope: ASKED_FOR.join(' '), state,
      access_type: 'offline', prompt: straightOn ? 'consent' : 'select_account consent', // so I can pick another channel; consent: Google only hands out a refresh token when asked
      ...(myEmail() ? { login_hint: myEmail() } : {}),
    }).toString();
    redirect(res, to.href, [cookie(STATE_COOKIE, `${state}.${hashToken(me().key)}`, 10 * 60)]);
  }

  /** The channel I picked at Google; null for an account without one. */
  const pickedChannel = (token: string): Promise<ChannelInfo | null> =>
    createYouTube({ fetch: (url) => deps.fetch(url, { headers: { authorization: `Bearer ${token}` } }), quota: deps.quota }).getChannel({ mine: true });

  /**
   * Google sends me back here with a one-time code (or an error); swap the code for a refresh token and keep that. The
   * channel I picked there is my account's from then on.
   */
  async function callback(req: http.IncomingMessage, res: http.ServerResponse, url: URL, others: ChannelChange) {
    const clearState = cookie(STATE_COOKIE, '', 0);
    const who = me(), before = who.channel?.id;
    const back = before ? { href: BACK, label: 'Back to Channel Settings' } : { href: '/', label: 'Open youtubeIQ' };
    const [expected, startedBy] = (readCookies(req).get(STATE_COOKIE) ?? '').split('.');
    const state = url.searchParams.get('state');
    if (!expected || !startedBy || !state || !sameText(state, expected)) {
      return sendPage(res, 400, 'Connect expired', 'That link is old or was opened in another browser. Start again from Channel Settings.', [clearState], back);
    }
    if (!sameText(startedBy, hashToken(who.key))) {
      return sendPage(res, 400, 'Nothing was changed', 'You signed in with another account meanwhile. Start again from Channel Settings.', [clearState], back);
    }
    const code = url.searchParams.get('code');
    if (!code) {
      const denied = url.searchParams.get('error') === 'access_denied';
      return sendPage(res, 400, denied ? 'Connect cancelled' : 'Connect failed',
        denied ? 'You cancelled at Google, so nothing was connected. You can connect your channel any time in Channel Settings.' : `Google answered: ${url.searchParams.get('error') ?? 'no code'}. Try again.`, [clearState], back);
    }
    const client = CLIENTS[activeClient];
    const tokenRes = await googleForm(GOOGLE_TOKEN, { code, client_id: client.id, client_secret: client.secret, redirect_uri: redirectUri, grant_type: 'authorization_code' });
    const body = tokenRes.ok ? await tokenRes.json() as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string } : {};
    if (!body.refresh_token) {
      return sendPage(res, 502, 'Connect failed', `Google gave no lasting access (token ${tokenRes.status}). Try again.`, [clearState], back);
    }
    const scopes = body.scope?.split(' ') ?? ASKED_FOR; // left out: all that was asked for (RFC 6749, 5.1)
    if (!body.access_token || ASKED_FOR.some((scope) => !scopes.includes(scope))) { // without the videos Google doesn't say which channel it is
      return sendPage(res, 400, 'Nothing was changed', 'youtubeIQ needs your YouTube Analytics and your videos, also to see which channel you picked. Start again and tick every box at Google.', [clearState], back);
    }
    let picked: ChannelInfo | null;
    try {
      picked = await pickedChannel(body.access_token);
    } catch (err) {
      if (!(err instanceof YouTubeError || err instanceof QuotaExceededError)) throw err;
      return sendPage(res, 502, 'Nothing was changed', `YouTube could not say which channel you picked: ${err.message}`, [clearState], back);
    }
    if (!picked) {
      return sendPage(res, 400, 'No channel there', 'The Google account you picked has no YouTube channel. Nothing was changed. Start again and pick the account of your channel.', [clearState], back);
    }
    const channel = picked, switched = channel.id !== before, now = deps.now().toISOString();
    if (before && switched) await others.prepare();
    const saved = encrypt(body.refresh_token), key = myEmail();
    await store.transaction(async (tx) => {
      await deps.channels.count(tx, channel);
      // The row from before accounts goes, and so does the one this place showed until now.
      await tx.run('DELETE FROM accounts WHERE email IN ($1, $2)', [unclaimed(channel.id), isUnclaimed(who.key) ? who.key : unclaimed(channel.id)]);
      await tx.run(`INSERT INTO accounts (email, is_owner, channel_id, handle, linked_at, refresh_token, status, connected_at, client, scopes) VALUES ($1, $2, $3, $4, $5, $6, 'ok', $5, $7, $8)
        ON CONFLICT (email) DO UPDATE SET is_owner = excluded.is_owner, channel_id = excluded.channel_id, handle = excluded.handle, linked_at = excluded.linked_at,
          refresh_token = excluded.refresh_token, status = 'ok', connected_at = excluded.connected_at, reminded_at = NULL, client = excluded.client, scopes = excluded.scopes`,
      [key, who.owner ? 1 : 0, channel.id, channel.handle, now, saved, activeClient, scopes.join(' ')]);
      await clearCache(tx, channel.id);
      if (before && switched) await forgetUnlessConnected(tx, before, others.forget);
    });
    remember(saved, body);
    if (switched) await others.connected({ key, owner: who.owner, channel: { id: channel.id, handle: channel.handle } });
    redirect(res, before ? BACK : '/', [clearState]);
  }

  /** The private data of a channel goes with its last connection. True: it went. */
  async function forgetUnlessConnected(tx: Queries, channelId: string, forget: ChannelChange['forget']): Promise<boolean> {
    if (await isConnected(tx, channelId)) return false;
    await clearCache(tx, channelId);
    await forget(tx, channelId);
    return true;
  }

  /** A valid access token, refreshed from the stored refresh token (with the client that made it) when the last one is about to expire. */
  async function accessToken(row: Row): Promise<string> {
    const refreshToken = decrypt(row.refresh_token);
    const last = access.get(row.refresh_token);
    if (last && last.expiresAt > deps.now().getTime()) return last.token;
    const client = CLIENTS[row.client];
    if (!client.id || !client.secret) throw new NotHereError(); // made with a client this place doesn't have
    const res = await googleForm(GOOGLE_TOKEN, { refresh_token: refreshToken, client_id: client.id, client_secret: client.secret, grant_type: 'refresh_token' });
    const body = await res.json().catch(() => ({})) as { access_token?: string; expires_in?: number; error?: string };
    if (body.error === 'invalid_grant') throw new RevokedError();
    if (body.error === 'invalid_client' || body.error === 'unauthorized_client') {
      throw new YouTubeError(`Google refused the OAuth client: check ${client.settings}.`);
    }
    if (!res.ok || !body.access_token) throw new YouTubeError(`Google sign-in refresh failed (${res.status}). Try again later.`);
    remember(row.refresh_token, body);
    return body.access_token;
  }

  /** `url` with the access of `row`, and a fresh one when it died early. Throws NoAccessError when that doesn't work any more. */
  async function fetchWith(row: Row, url: URL, init: RequestInit = {}): Promise<Response> {
    const ask = async () => deps.fetch(url, { ...init, headers: { ...init.headers, authorization: `Bearer ${await accessToken(row)}` } });
    try {
      let res = await ask();
      if (res.status === 401) {
        access.delete(row.refresh_token);
        res = await ask();
        if (res.status === 401) throw new RevokedError();
      }
      return res;
    } catch (err) {
      if (err instanceof RevokedError) await markRevoked(row);
      throw err;
    }
  }

  /** `url` with my connection's access. Throws NoAccessError when there is none. */
  async function fetchAsMe(url: URL, init?: RequestInit): Promise<Response> {
    const row = await readRow();
    if (!row || row.status === 'revoked') throw new NoAccessError();
    return fetchWith(row, url, init);
  }

  /** One YouTube Analytics report of my channel; not connected (or no longer accepted) says so instead of failing. */
  async function report(query: ReportQuery): Promise<NotConnected | { connected: true; report: Report }> {
    const row = await readRow();
    if (!row) return { connected: false };
    if (row.status === 'revoked') return { connected: false, reconnect: true };
    const { metrics, dimensions, maxResults, ...rest } = query;
    const url = new URL(REPORTS);
    url.search = new URLSearchParams({
      ids: 'channel==MINE', metrics: metrics.join(','), ...(dimensions.length ? { dimensions: dimensions.join(',') } : {}), ...rest, ...(maxResults ? { maxResults: String(maxResults) } : {}),
    }).toString();
    let res: Response;
    try {
      res = await fetchWith(row, url);
    } catch (err) {
      if (err instanceof NoAccessError) return { connected: false, reconnect: true };
      throw err;
    }
    if (res.status === 403) {
      const said = (await res.json().catch(() => null) as { error?: { message?: string } } | null)?.error?.message;
      if (said && !/has not been used|disabled/i.test(said)) throw new YouTubeError(`YouTube Analytics refused: ${said}`);
      throw new YouTubeError('YouTube Analytics refused (403): turn on the YouTube Analytics API in Google Cloud (APIs & Services > Library), then try again.');
    }
    if (!res.ok) throw new YouTubeError(`YouTube Analytics answered ${res.status}. Try again later.`);
    return { connected: true, report: await res.json() as Report };
  }

  async function topSearchTerms(days: number): Promise<TopSearchTerms> {
    const row = await readRow();
    if (!row) return { connected: false };
    if (row.status === 'revoked') return { connected: false, reconnect: true };
    const cached = await store.get<{ payload: string; fetched_at: string }>('SELECT payload, fetched_at FROM keyword_cache WHERE cache_key = $1', [privateKey('terms:' + days)]);
    if (cached && deps.now().getTime() - Date.parse(cached.fetched_at) < CACHE_MS) return JSON.parse(cached.payload);

    const now = deps.now();
    const answer = await unlessSwitched(store, () => report(searchTermsQuery(days, now)));
    if (!answer.connected) return answer;
    const terms = (answer.report.rows ?? []).map(([term, views, minutes]) => ({ term: String(term), views: Number(views), minutes: Number(minutes) })).sort((a, b) => b.views - a.views);
    const result: TopSearchTerms = { connected: true, days, terms, updatedAt: now.toISOString() };
    await store.run(`INSERT INTO keyword_cache (cache_key, payload, fetched_at) VALUES ($1, $2, $3)
      ON CONFLICT (cache_key) DO UPDATE SET payload = excluded.payload, fetched_at = excluded.fetched_at`,
    [privateKey('terms:' + days), JSON.stringify(result), now.toISOString()]);
    return result;
  }

  /** Whether the channel is connected, without asking Google. */
  async function connection(): Promise<Connection> {
    const row = await readRow();
    if (!row) return { connected: false };
    if (row.status === 'revoked') return { connected: false, reconnect: true };
    const client = CLIENTS[row.client];
    if (!client.id || !client.secret) return { connected: false, reconnect: true }; // as report() would find
    try { decrypt(row.refresh_token); } catch { return { connected: false, reconnect: true }; }
    return {
      connected: true, connectedAt: row.connected_at, endsAt: new Date(Date.parse(row.connected_at) + ENDS_AFTER_MS).toISOString(),
      missing: row.scopes.split(' ').includes(MANAGE_VIDEOS) ? null
        : "This needs Google's permission to manage your YouTube videos: click Re-authenticate in Channel Settings and tick every box.",
    };
  }

  /** Why private videos, captions and changing videos don't work now; null when they do. */
  async function missing(): Promise<string | null> {
    const now = await connection();
    if (now.connected) return now.missing;
    return now.reconnect ? 'The Google connection of your channel no longer works: click Re-authenticate in Channel Settings.'
      : 'Your channel is not connected to Google: connect it in Channel Settings.';
  }

  /**
   * Removes my account's connection. The channel stays mine. Its private data goes too (`forget`: what others keep),
   * and Google is asked to end the access (best effort: forgetting it here is what matters), unless another account is
   * connected to the same channel.
   */
  async function disconnect(forget: ChannelChange['forget']) {
    const row = await readRow();
    const isLast = await store.transaction(async (tx) => {
      await tx.run('UPDATE accounts SET refresh_token = NULL, status = NULL, connected_at = NULL, reminded_at = NULL, client = NULL, scopes = NULL WHERE email = $1', [me().key]);
      return Boolean(myId()) && forgetUnlessConnected(tx, myId(), forget);
    });
    if (!row) return;
    access.delete(row.refresh_token);
    if (!isLast) return;
    let token: string;
    try { token = decrypt(row.refresh_token); } catch { return; }
    await googleForm(GOOGLE_REVOKE, { token }).catch(() => {});
  }

  /** Daily job: one Telegram reminder per connection, a day before Google's 7-day Testing-mode limit. */
  async function remindReconnect() {
    const due = await store.all<{ email: string; handle: string; connected_at: string }>("SELECT email, handle, connected_at FROM accounts WHERE status = 'ok' AND reminded_at IS NULL AND connected_at <= $1 ORDER BY connected_at",
      [new Date(deps.now().getTime() - REMIND_AFTER_MS).toISOString()]);
    for (const { email, handle, connected_at } of due) {
      await deps.telegram.send(`youtubeIQ: reconnect ${handle || 'your channel'}. Google ends its YouTube Analytics connection tomorrow (sign-in app in Testing mode). `
        + 'Sign in with its account, open Channel Settings (account menu) and click Re-authenticate.');
      await store.run('UPDATE accounts SET reminded_at = $1 WHERE email = $2 AND connected_at = $3', [deps.now().toISOString(), email, connected_at]);
    }
  }

  return { blocked, connect, callback, connection, missing, fetchAsMe, report, topSearchTerms, disconnect, remindReconnect };
}
export type Analytics = ReturnType<typeof createAnalytics>;
