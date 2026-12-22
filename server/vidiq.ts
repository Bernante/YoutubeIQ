import { createHash } from 'node:crypto';
import type http from 'node:http';
import type { Telegram } from './alerts.ts';
import { cookie, randomToken, readCookies, sameText, sendPage } from './auth.ts';
import { InputError } from './channels.ts';
import { isVercelPreview, LOCAL_HOSTS, serverSettings } from './config.ts';
import { nextPacificMidnight, pacificDay } from './pacific.ts';
import { readSetting, writeSetting } from './settings.ts';
import type { Store } from './store.ts';
import { decryptText, encryptText, MIN_TOKEN_KEY, tokenKey } from './token-crypt.ts';
import TOOLS from './vidiq-credits.json' with { type: 'json' };

const MCP = 'https://mcp.vidiq.com/mcp';
const AUTHORIZE = MCP + '/authorize';
const TOKEN = MCP + '/token';
const REGISTER = MCP + '/register';
const WEB_API = 'https://api.vidiq.com';
const WEB = 'web'; // vidiq_cache rows of webRead
const PROTOCOL_VERSION = '2025-06-18';
const STATE_COOKIE = 'yiq_vidiq';
const REFRESH_EARLY_MS = 120_000; // refresh 2 minutes before the access token ends, as vidIQ's own web app does
const BACK = '/#/settings';
const CLIENT_SETTING = 'vidiq_client';
export const BROKEN_MESSAGE = 'vidIQ connection stopped: reconnect in Settings';
export const LIMIT_MESSAGE = 'Daily vidIQ credit limit reached';
const LIMIT_SETTING = 'vidiq_daily_limit';
const WARNED_SETTING = 'vidiq_credit_warning_day';
export const DEFAULT_DAILY_LIMIT = 20;
const DAY_MS = 86_400_000;
const JOB = 'job'; // vidiq_cache rows of started jobs: args_hash is vidIQ's job id
/** How long a reply is reused (ticket 02): live numbers, my videos and comments 1 hour (daily and monthly video stats 24), account, balance and competitor list 1 minute, channel history 31 days, research and channel analytics (whole days) 24 hours. */
const MAX_AGE: Record<string, number> = {
  vidiq_video_stats: 3_600_000, vidiq_get_videos_by_ids: 3_600_000,
  vidiq_channel_stats: 31 * DAY_MS, // two years of history; our own daily counts continue it (ticket 05)
  vidiq_user_videos: 3_600_000, vidiq_video_comments: 3_600_000,
  vidiq_score_thumbnail: 3_600_000, // scores the picture the video has now, and that can be replaced
  [WEB]: 3_600_000,
  vidiq_balance: 60_000, vidiq_list_competitors: 60_000, vidiq_user_channels: 60_000, vidiq_get_profile: 60_000,
};
const maxAge = (name: string, args: Record<string, unknown> = {}) =>
  (name === 'vidiq_video_stats' && (args.granularity === 'daily' || args.granularity === 'monthly') ? DAY_MS : MAX_AGE[name] ?? DAY_MS);
export const COSTS: Record<string, number | null> = TOOLS.credits;
/** Only replies of tools vidIQ marks read-only are reused: a tool that changes something or polls a job always runs. */
const CACHED = new Set([...TOOLS.readOnly,
  // Not marked read-only because a call may start a report at vidIQ, but their answers are only numbers: never pay twice a day for one.
  'vidiq_subscriber_insights', 'vidiq_comment_insights', WEB]);
type Balance = { totalCredits: number; renewableCredits: number; maxRenewableCredits: number; addOnCredits: number; maxAddOnCredits: number; renewableResetsAt?: string };
type BalanceReply = ToolResult & { _meta?: { widgetData?: { planName?: string } } };

/** vidIQ answered with an error, or not at all. */
export class VidiqError extends Error {}
export const NOT_CONNECTED = "vidIQ not connected: numbers are youtubeIQ's own";
/** vidIQ lets only localhost return addresses sign in (seen 2026-12-19), so the live app is connected from the laptop. */
class LocalOnlyError extends Error {}

type Row = { client_id: string; access_token: string; refresh_token: string; expires_at: string; connected_by: string | null; connected_at: string; last_error: string | null };
type Tokens = { access_token?: string; refresh_token?: string; expires_in?: number };
type RpcMessage = { id?: number; result?: unknown; error?: { message?: string } };
export type ToolResult = { content?: { type: string; text?: string }[]; structuredContent?: unknown; isError?: boolean };
export type VidiqStatus =
  | { connected: false; reconnect?: true }
  | { connected: true; connectedBy: string | null; connectedAt: string; email: string | null; channels: { id: string; title: string; handle: string; thumbnail: string | null }[] };

/**
 * "Connect vidIQ" (vidiq-data ticket 01, DECISIONS #28): an owner signs in at vidIQ once; youtubeIQ keeps an encrypted,
 * self-refreshing OAuth connection to vidIQ's MCP server and calls its tools with it.
 */
export function createVidiq(deps: {
  store: Store; env: Record<string, string | undefined>; now: () => Date; fetch: typeof globalThis.fetch; telegram: Telegram;
}) {
  const { store } = deps;
  const { publicUrl } = serverSettings(deps.env);
  const onLaptop = LOCAL_HOSTS.includes(new URL(publicUrl).hostname);
  const redirectUri = publicUrl + '/api/vidiq/callback';
  const key = tokenKey(deps.env, 'youtubeiq vidiq token');

  const readRow = () => store.get<Row>('SELECT client_id, access_token, refresh_token, expires_at, connected_by, connected_at, last_error FROM vidiq_connection WHERE id = 1');
  const decrypt = (stored: string) => (key && decryptText(key, stored)) || null;
  const expiresAt = (body: Tokens) => new Date(deps.now().getTime() + (body.expires_in ?? 3600) * 1000).toISOString();

  const form = (url: string, fields: Record<string, string>) => deps.fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: new URLSearchParams(fields).toString(),
  });

  /** The client vidIQ registered for this callback address (RFC 7591, public client); registered on first use. */
  async function clientId(): Promise<string> {
    const saved = await readSetting<{ clientId: string; redirectUri: string }>(store, CLIENT_SETTING);
    if (saved?.redirectUri === redirectUri) return saved.clientId;
    const res = await deps.fetch(REGISTER, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        client_name: 'youtubeIQ', redirect_uris: [redirectUri], grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'], token_endpoint_auth_method: 'none', scope: 'api',
      }),
    });
    const body = await res.json().catch(() => ({})) as { client_id?: string; detail?: string };
    if (res.status === 400 && /redirect_uri/i.test(body.detail ?? '')) throw new LocalOnlyError();
    if (!res.ok || !body.client_id) throw new VidiqError(`vidIQ refused to register youtubeIQ (${res.status}). Try again later.`);
    await writeSetting(store, CLIENT_SETTING, { clientId: body.client_id, redirectUri });
    return body.client_id;
  }

  function redirect(res: http.ServerResponse, location: string, cookies: string[] = []) {
    res.writeHead(302, { location, 'set-cookie': cookies, 'cache-control': 'no-store' });
    res.end();
  }

  /** Sends the owner to vidIQ's sign-in; the cookie ties vidIQ's answer to this browser and keeps the PKCE verifier. */
  async function connect(res: http.ServerResponse) {
    if (isVercelPreview(deps.env)) throw new InputError("Connect vidIQ doesn't work on a branch preview. Use the live app.");
    if (!key || (!onLaptop && (deps.env.TOKEN_KEY?.trim() ?? '').length < MIN_TOKEN_KEY)) {
      throw new InputError(`Add TOKEN_KEY (at least ${MIN_TOKEN_KEY} characters) to the settings first: it encrypts the saved vidIQ access.`);
    }
    let client: string;
    try {
      client = await clientId();
    } catch (err) {
      if (!(err instanceof LocalOnlyError)) throw err;
      return sendPage(res, 400, 'Connect vidIQ from the laptop',
        'vidIQ only lets apps on your own computer sign in, so this address can\'t start it. Ask Claude to open youtubeIQ on the laptop with the live database (README: Connect vidIQ), then click Connect vidIQ there. The live app keeps the connection after that.',
        [], { href: BACK, label: 'Back to Settings' });
    }
    const state = randomToken();
    const verifier = randomToken() + randomToken(); // PKCE: 43-128 characters
    const to = new URL(AUTHORIZE);
    to.search = new URLSearchParams({
      response_type: 'code', client_id: client, redirect_uri: redirectUri, scope: 'api', state, resource: MCP,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
    }).toString();
    redirect(res, to.href, [cookie(STATE_COOKIE, `${state}.${verifier}`, 10 * 60)]);
  }

  /** vidIQ sends the owner back with a one-time code: swap it (with the PKCE verifier) for tokens and keep them encrypted. */
  async function callback(req: http.IncomingMessage, res: http.ServerResponse, url: URL, connectedBy: string | null) {
    const clearState = cookie(STATE_COOKIE, '', 0);
    const back = { href: BACK, label: 'Back to Settings' };
    const [expected, verifier] = (readCookies(req).get(STATE_COOKIE) ?? '').split('.');
    const state = url.searchParams.get('state');
    if (!expected || !verifier || !state || !sameText(state, expected)) {
      return sendPage(res, 400, 'Connect expired', 'That link is old or was opened in another browser. Start again from Settings.', [clearState], back);
    }
    const code = url.searchParams.get('code');
    if (!code) {
      const denied = url.searchParams.get('error') === 'access_denied';
      return sendPage(res, 400, denied ? 'Connect cancelled' : 'Connect failed',
        denied ? 'You cancelled at vidIQ, so nothing was connected.' : `vidIQ answered: ${url.searchParams.get('error') ?? 'no code'}. Try again.`, [clearState], back);
    }
    const client = await clientId();
    const tokenRes = await form(TOKEN, { grant_type: 'authorization_code', code, redirect_uri: redirectUri, client_id: client, code_verifier: verifier, resource: MCP });
    const body = tokenRes.ok ? await tokenRes.json().catch(() => ({})) as Tokens : {};
    if (!body.access_token || !body.refresh_token) {
      return sendPage(res, 502, 'Connect failed', `vidIQ gave no lasting access (token ${tokenRes.status}). Try again.`, [clearState], back);
    }
    await store.run(`INSERT INTO vidiq_connection (id, client_id, access_token, refresh_token, expires_at, connected_by, connected_at, last_error)
      VALUES (1, $1, $2, $3, $4, $5, $6, NULL)
      ON CONFLICT (id) DO UPDATE SET client_id = excluded.client_id, access_token = excluded.access_token, refresh_token = excluded.refresh_token,
        expires_at = excluded.expires_at, connected_by = excluded.connected_by, connected_at = excluded.connected_at, last_error = NULL`,
    [client, encryptText(key!, body.access_token), encryptText(key!, body.refresh_token), expiresAt(body), connectedBy, deps.now().toISOString()]);
    await store.run('DELETE FROM vidiq_cache'); // replies of the account connected before
    redirect(res, BACK, [clearState]);
  }

  /** vidIQ refused the saved refresh token: stop, tell the owner once on Telegram, Settings shows "Reconnect". */
  async function markBroken(reason: string): Promise<never> {
    const marked = await store.run('UPDATE vidiq_connection SET last_error = $1 WHERE id = 1 AND last_error IS NULL', [reason]);
    if (marked) await deps.telegram.send(BROKEN_MESSAGE).catch(() => {});
    throw new VidiqError(BROKEN_MESSAGE + '.');
  }

  /** A working access token: the saved one, or a fresh one when it ends within 2 minutes (or `force`). */
  async function accessToken(force = false): Promise<string> {
    const row = await readRow();
    if (!row) throw new InputError('Connect vidIQ in Settings first.');
    if (row.last_error) throw new VidiqError(BROKEN_MESSAGE + '.');
    const access = decrypt(row.access_token), refresh = decrypt(row.refresh_token);
    if (!access || !refresh) throw new VidiqError('This place has another TOKEN_KEY than the one that saved the vidIQ access: reconnect in Settings.');
    if (!force && Date.parse(row.expires_at) - REFRESH_EARLY_MS > deps.now().getTime()) return access;

    const res = await form(TOKEN, { grant_type: 'refresh_token', refresh_token: refresh, client_id: row.client_id, resource: MCP });
    const body = await res.json().catch(() => ({})) as Tokens & { error?: string };
    if (res.status === 400 || res.status === 401) {
      // Another server may have just refreshed (and rotated) it: use theirs instead of calling it broken.
      const now = await readRow();
      if (now && now.refresh_token !== row.refresh_token && !now.last_error) return accessToken();
      return markBroken(`vidIQ refused the refresh (${body.error ?? res.status})`);
    }
    if (!res.ok || !body.access_token) throw new VidiqError(`vidIQ sign-in refresh failed (${res.status}). Try again later.`);
    // Save every token vidIQ returns: the refresh token may rotate, and the old one then stops working.
    await store.run('UPDATE vidiq_connection SET access_token = $1, refresh_token = $2, expires_at = $3 WHERE id = 1', [
      encryptText(key!, body.access_token), body.refresh_token ? encryptText(key!, body.refresh_token) : row.refresh_token, expiresAt(body)]);
    return body.access_token;
  }

  const post = (token: string, message: object, session?: string | null) => deps.fetch(MCP, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream',
      'mcp-protocol-version': PROTOCOL_VERSION, ...(session ? { 'mcp-session-id': session } : {}),
    },
    body: JSON.stringify({ jsonrpc: '2.0', ...message }),
  });

  /** The JSON-RPC result for `id`, from a JSON reply or an event stream. */
  async function result(res: Response, id: number): Promise<unknown> {
    if (!res.ok) throw new VidiqError(`vidIQ answered ${res.status}. Try again later.`);
    const text = await res.text();
    // shortcut: reads one `data:` line per event, which is how JSON-RPC messages are sent; join lines if vidIQ ever splits one.
    let messages: RpcMessage[];
    try {
      messages = (res.headers.get('content-type') ?? '').includes('text/event-stream')
        ? text.split(/\r?\n/).filter((line) => line.startsWith('data:')).map((line) => JSON.parse(line.slice(5)))
        : [JSON.parse(text)].flat();
    } catch {
      throw new VidiqError('vidIQ sent an answer youtubeIQ cannot read. Try again later.');
    }
    const message = messages.find((m) => m.id === id);
    if (!message) throw new VidiqError('vidIQ gave no answer.');
    if (message.error) throw new VidiqError(`vidIQ: ${message.error.message ?? 'error'}`);
    return message.result;
  }

  /** One MCP session (Streamable HTTP): initialize, then the request. Null when vidIQ says the token is not accepted. */
  async function session(token: string, method: string, params: object): Promise<{ value: unknown } | null> {
    const init = await post(token, { id: 1, method: 'initialize', params: { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: 'youtubeIQ', version: '1' } } });
    if (init.status === 401) return null;
    await result(init, 1);
    const sessionId = init.headers.get('mcp-session-id');
    await post(token, { method: 'notifications/initialized' }, sessionId);
    const res = await post(token, { id: 2, method, params }, sessionId);
    if (res.status === 401) return null;
    return { value: await result(res, 2) };
  }

  /** An MCP request with the saved connection; a 401 gets one fresh token and one retry. */
  async function request(method: string, params: object = {}): Promise<unknown> {
    const answer = await session(await accessToken(), method, params) ?? await session(await accessToken(true), method, params);
    if (!answer) throw new VidiqError('vidIQ refused the connection twice. Try again later, or reconnect in Settings.');
    return answer.value;
  }

  /** Credits youtubeIQ spent today (Pacific day) against the owner's daily limit. */
  async function spend() {
    const t = deps.now();
    const day = pacificDay(t);
    const row = await store.get<{ credits: number }>('SELECT credits FROM vidiq_spend WHERE day = $1', [day]);
    const limit = await readSetting<number>(store, LIMIT_SETTING) ?? DEFAULT_DAILY_LIMIT;
    return { used: row?.credits ?? 0, limit, day, resetsAt: nextPacificMidnight(t).toISOString() };
  }

  /** Books `credits` for today before the call; false (nothing booked) when that would pass the daily limit. */
  async function charge(day: string, credits: number, limit: number): Promise<boolean> {
    // One conditional statement, so two servers can't both slip past the limit.
    return credits <= limit && await store.run(`
      INSERT INTO vidiq_spend (day, credits) VALUES ($1, $2)
      ON CONFLICT (day) DO UPDATE SET credits = vidiq_spend.credits + excluded.credits
      WHERE vidiq_spend.credits + excluded.credits <= $3`, [day, credits, limit]) > 0;
  }

  const saveReply = (name: string, hash: string, reply: unknown, credits: number) => store.run(`
    INSERT INTO vidiq_cache (tool, args_hash, reply, fetched_at, credits) VALUES ($1, $2, $3, $4, $5)
    ON CONFLICT (tool, args_hash) DO UPDATE SET reply = excluded.reply, fetched_at = excluded.fetched_at, credits = excluded.credits`,
  [name, hash, JSON.stringify(reply), deps.now().toISOString(), credits]);

  const giveBack = (day: string, credits: number) => store.run('UPDATE vidiq_spend SET credits = credits - $2 WHERE day = $1', [day, credits]);

  /** The cached reply for this call (any age), its hash, and whether it is still fresh. */
  async function cacheRow(name: string, args: Record<string, unknown>) {
    const hash = createHash('sha256').update(stableJson(args)).digest('hex');
    const cached = CACHED.has(name)
      ? await store.get<{ reply: string; fetched_at: string }>('SELECT reply, fetched_at FROM vidiq_cache WHERE tool = $1 AND args_hash = $2', [name, hash])
      : undefined;
    return { hash, cached, fresh: !!cached && deps.now().getTime() - Date.parse(cached.fetched_at) < maxAge(name, args) };
  }

  const running = new Map<string, Promise<ToolResult & { notice?: string }>>();

  /**
   * Calls one vidIQ MCP tool through the team's reply cache and daily credit limit: a recent reply is reused for free;
   * past the limit the last cached reply comes back with `notice`, or the call is refused.
   */
  function callTool(name: string, args: Record<string, unknown> = {}): Promise<ToolResult & { notice?: string }> {
    if (!CACHED.has(name)) return callOnce(name, args); // a tool that changes something runs every time
    const key = name + stableJson(args);
    const going = running.get(key) ?? callOnce(name, args).finally(() => running.delete(key));
    running.set(key, going);
    return going;
  }

  async function callOnce(name: string, args: Record<string, unknown>): Promise<ToolResult & { notice?: string }> {
    const { hash, cached, fresh } = await cacheRow(name, args);
    if (fresh) return JSON.parse(cached!.reply);

    const cost = COSTS[name];
    if (cost === null) throw new VidiqError(`youtubeIQ doesn't know what ${name} costs, so it won't call it.`);
    const { day, limit } = await spend();
    // shortcut: identical calls at the same moment share one payment per server process only; a lock in the database would cover several.
    if (cost && !(await charge(day, cost, limit))) {
      if (cached) return { ...JSON.parse(cached.reply), notice: LIMIT_MESSAGE };
      throw new VidiqError(LIMIT_MESSAGE + '.');
    }
    let out: ToolResult;
    try {
      out = await request('tools/call', { name, arguments: args }) as ToolResult;
      if (out.isError) throw new VidiqError(`vidIQ ${name}: ${out.content?.map((c) => c.text).join(' ') || 'error'}`);
    } catch (err) {
      // vidIQ refunds failed calls (its tools say so), so the day's count gives them back too.
      // shortcut: a timeout after vidIQ already charged is also given back; the count may then run a call behind.
      if (cost) await giveBack(day, cost);
      throw err;
    }
    if ((out.structuredContent as { reportStatus?: string } | undefined)?.reportStatus) { // the report isn't ready: not charged, so ask again next time
      if (cost) await giveBack(day, cost);
      return out;
    }
    if (CACHED.has(name)) await saveReply(name, hash, out, cost ?? 0);
    return out;
  }

  /** One request to vidIQ's web API with the saved connection; a 401 gets one fresh token and one retry. */
  async function webCall(method: string, path: string, body?: object): Promise<Response> {
    const ask = (token: string) => deps.fetch(WEB_API + path, {
      method,
      headers: { 'x-vidiq-auth': token, accept: 'application/json', 'user-agent': 'youtubeIQ/1', ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    let res = await ask(await accessToken());
    if (res.status === 401 || res.headers.get('x-vidiq-auth-refresh-required') === 'true') res = await ask(await accessToken(true));
    if (!res.ok) throw new VidiqError(`vidIQ answered ${res.status}. Try again later.`);
    return res;
  }

  /** `webRead` without the cache: for replies that must not be stored (people, signed links) or must be fresh. */
  async function webLive<T>(path: string, body?: object): Promise<T> {
    const res = await webCall(body ? 'POST' : 'GET', path, body);
    return res.json().catch(() => { throw new VidiqError('vidIQ sent an answer youtubeIQ cannot read. Try again later.'); });
  }

  /**
   * Reads what a page of vidIQ's web app reads from api.vidiq.com (0 credits, kept 1 hour), for pages no MCP tool covers
   * (ticket 09; a `body` makes it the POST some of those reads are). Only for addresses that never spend credits or change
   * anything. vidIQ's firewall lets no server read /xwords/*: youtubeIQ says who it is and doesn't try to get around that.
   */
  async function webRead<T>(path: string, body?: object): Promise<T> {
    const { hash, cached, fresh } = await cacheRow(WEB, { path, body });
    if (fresh) return JSON.parse(cached!.reply);
    const reply = await webLive<T>(path, body);
    await saveReply(WEB, hash, reply, 0);
    return reply;
  }

  /**
   * A tool that works as a vidIQ job: the first call starts and pays for it, the next ones ask for its result (free), which
   * then takes the job's place in the cache. `result` is null while vidIQ is still working. A failed job is forgotten.
   */
  async function callJob(name: string, args: Record<string, unknown>): Promise<{ result: unknown; notice?: string }> {
    const reply = await callTool(name, args);
    const saved = reply.structuredContent as { mcpJobId?: string; jobResult?: unknown } | undefined;
    const notice = reply.notice ? { notice: reply.notice } : {};
    if (saved?.jobResult) return { result: saved.jobResult, ...notice };
    if (!saved?.mcpJobId) throw new VidiqError(`vidIQ started no job for ${name}.`);
    const job = (await callTool('vidiq_job_poll', { mcpJobId: saved.mcpJobId })).structuredContent as
      { status?: string; result?: unknown; refunded?: boolean; message?: string | null } | undefined;
    if (job?.status === 'inprogress') return { result: null, ...notice };

    const { hash, cached } = await cacheRow(name, args);
    const done = job?.status === 'completed' && !!job.result;
    // Only the request that replaces the job counts its refund, so two at once can't give the credits back twice.
    const mine = cached && await (done
      ? store.run('UPDATE vidiq_cache SET reply = $3 WHERE tool = $1 AND args_hash = $2 AND reply = $4', [name, hash, JSON.stringify({ structuredContent: { jobResult: job.result } }), cached.reply])
      : store.run('DELETE FROM vidiq_cache WHERE tool = $1 AND args_hash = $2 AND reply = $3', [name, hash, cached.reply]));
    if (mine && job?.refunded) await giveBack(pacificDay(new Date(cached.fetched_at)), COSTS[name] ?? 0);
    if (!done) throw new VidiqError(`vidIQ: ${job?.message ?? 'the job did not finish. Try again.'}`);
    return { result: job.result, ...notice };
  }

  /**
   * Starts a job that makes something new on every click (ticket 08), and remembers its id and price in the cache table,
   * so `pollJob` can give the credits back when it fails.
   */
  async function startJob(name: string, args: Record<string, unknown>): Promise<string> {
    const cost = COSTS[name] ?? 0, { limit } = await spend();
    if (cost > limit) throw new InputError(`This costs ${cost} vidIQ credits, more than the daily limit of ${limit}. Raise the limit in Settings.`);
    const at = deps.now().toISOString(); // the day it is paid on
    const id = ((await callTool(name, args)).structuredContent as { mcpJobId?: string } | undefined)?.mcpJobId;
    if (!id) throw new VidiqError(`vidIQ started no job for ${name}.`);
    await store.run(`INSERT INTO vidiq_cache (tool, args_hash, reply, fetched_at, credits) VALUES ($1, $2, '{}', $3, $4)
      ON CONFLICT (tool, args_hash) DO NOTHING`, [JOB, id, at, cost]);
    return id;
  }

  /** How a job of `startJob` stands (free). vidIQ keeps the result and gives fresh picture links on every ask. */
  async function pollJob(id: string): Promise<{ status: 'pending' | 'ready' | 'failed'; message: string | null; result: unknown }> {
    const row = await store.get<{ fetched_at: string; credits: number }>('SELECT fetched_at, credits FROM vidiq_cache WHERE tool = $1 AND args_hash = $2', [JOB, id]);
    if (!row) throw new InputError("youtubeIQ didn't start this job.");
    const job = (await callTool('vidiq_job_poll', { mcpJobId: id })).structuredContent as
      { status?: string; result?: unknown; refunded?: boolean; message?: string | null } | undefined;
    const message = job?.message ?? null;
    if (job?.status === 'inprogress') return { status: 'pending', message, result: null };
    if (job?.status === 'completed' && job.result) return { status: 'ready', message, result: job.result };
    // shortcut: a failed job counts until somebody asks for it; let the daily job ask for open ones if pages get closed early.
    // Only the request that takes the price off the job gives it back, so two at once can't do it twice.
    if (job?.refunded && await store.run('UPDATE vidiq_cache SET credits = 0 WHERE tool = $1 AND args_hash = $2 AND credits > 0', [JOB, id])) {
      await giveBack(pacificDay(new Date(row.fetched_at)), row.credits);
    }
    return { status: 'failed', message: message ?? 'The job did not finish. Try again.', result: null };
  }

  /** A fresh cached reply for this call, or null: never calls vidIQ, so never costs credits. */
  async function peek(name: string, args: Record<string, unknown> = {}): Promise<ToolResult | null> {
    const { cached, fresh } = await cacheRow(name, args);
    return fresh ? JSON.parse(cached!.reply) : null;
  }

  /** Every fresh cached reply of one tool, oldest first: never calls vidIQ. */
  async function cachedReplies(name: string): Promise<ToolResult[]> {
    const since = new Date(deps.now().getTime() - maxAge(name)).toISOString();
    const rows = await store.all<{ reply: string }>('SELECT reply FROM vidiq_cache WHERE tool = $1 AND fetched_at > $2 ORDER BY fetched_at', [name, since]);
    return rows.map((r) => JSON.parse(r.reply));
  }

  /** Whether a working vidIQ connection is saved (no call to vidIQ). */
  const connected = async () => { const row = await readRow(); return !!row && !row.last_error; };

  /** Every tool vidIQ offers this account (all pages). */
  async function listTools(): Promise<unknown[]> {
    const tools: unknown[] = [];
    let cursor: string | undefined;
    do {
      const page = await request('tools/list', cursor ? { cursor } : {}) as { tools?: unknown[]; nextCursor?: string };
      tools.push(...(page.tools ?? []));
      cursor = page.nextCursor;
    } while (cursor);
    return tools;
  }

  async function status(): Promise<VidiqStatus> {
    const row = await readRow();
    if (!row) return { connected: false };
    if (row.last_error) return { connected: false, reconnect: true };
    let account: { authenticatedAs?: string; channels?: { channelId: string; title: string; handle: string }[] };
    try {
      account = (await callTool('vidiq_user_channels')).structuredContent as typeof account; // free: 0 credits
    } catch (err) {
      if (err instanceof VidiqError && (await readRow())?.last_error) return { connected: false, reconnect: true };
      throw err;
    }
    const channels = account?.channels ?? [];
    // Pictures of channels youtubeIQ tracks (vidIQ's reply has none): free, no YouTube call.
    const pictures = new Map((await Promise.all(channels.map((c) => store.get<{ id: string; thumbnail: string | null }>('SELECT id, thumbnail FROM channels WHERE id = $1', [c.channelId]))))
      .filter((r) => r !== undefined).map((r) => [r!.id, r!.thumbnail]));
    return {
      connected: true, connectedBy: row.connected_by, connectedAt: row.connected_at, email: account?.authenticatedAs ?? null,
      channels: channels.map((c) => ({ id: c.channelId, title: c.title, handle: c.handle, thumbnail: pictures.get(c.channelId) ?? null })),
    };
  }

  /** The owner's daily credit limit (Settings): a whole number of credits. */
  async function setDailyLimit(limit: unknown) {
    if (!Number.isInteger(limit) || (limit as number) < 0 || (limit as number) > 100_000) {
      throw new InputError('The daily vidIQ credit limit is a whole number from 0 to 100,000.');
    }
    await writeSetting(store, LIMIT_SETTING, limit);
    return spend();
  }

  /**
   * The sidebar's "Credit balance: X of Y credits remaining", as vidIQ counts it: X = all credits left, Y = the monthly
   * allowance plus the add-on pool. Read through the cache (at most once a minute); Telegram once a day at 80% used.
   */
  async function credits() {
    if (!(await readRow())) return { connected: false as const };
    const { balance, plan } = await readBalance();
    const total = balance.maxRenewableCredits + balance.maxAddOnCredits;
    const usedShare = balance.maxRenewableCredits ? 1 - balance.renewableCredits / balance.maxRenewableCredits : 0;
    if (usedShare >= 0.8) await warnOncePerDay(`vidIQ: ${Math.round(usedShare * 100)}% of this month's ${balance.maxRenewableCredits} credits used (${balance.totalCredits} of ${total} credits remaining).`);
    const { used, limit } = await spend();
    return {
      connected: true as const, plan, credits: balance.totalCredits, of: total, monthly: balance.renewableCredits, addOn: balance.addOnCredits,
      monthlyMax: balance.maxRenewableCredits, monthlyResetsAt: balance.renewableResetsAt ?? null, used, limit,
    };
  }

  /** vidIQ's credit balance and plan name (vidiq_balance, 0 credits, through the 1-minute cache). */
  async function readBalance(): Promise<{ balance: Balance; plan: string | null }> {
    const reply = await callTool('vidiq_balance') as BalanceReply;
    const balance = reply.structuredContent as Partial<Balance> | undefined;
    const fields = ['totalCredits', 'renewableCredits', 'maxRenewableCredits', 'addOnCredits', 'maxAddOnCredits'] as const;
    if (!balance || fields.some((f) => typeof balance[f] !== 'number')) throw new VidiqError('vidIQ sent a credit balance youtubeIQ cannot read.');
    return { balance: balance as Balance, plan: reply._meta?.widgetData?.planName ?? null };
  }

  /** One Telegram message per Pacific day; a failed send is tried again on the next read. */
  async function warnOncePerDay(text: string) {
    const day = JSON.stringify(pacificDay(deps.now()));
    // One conditional write, so two servers reading the balance at once send one message.
    const first = await store.run(`INSERT INTO settings (key, value) VALUES ($1, $2)
      ON CONFLICT (key) DO UPDATE SET value = excluded.value WHERE settings.value <> excluded.value`, [WARNED_SETTING, day]);
    if (!first) return;
    await deps.telegram.send(text).catch(() => store.run('DELETE FROM settings WHERE key = $1 AND value = $2', [WARNED_SETTING, day]));
  }

  /** Whether the connected vidIQ account is on the Free plan (vidiq_balance, 0 credits, at most once a minute). */
  const isFree = async () => (await readBalance()).plan === 'Free';

  /**
   * vidIQ's Free plan gate: on Free, a page shows only the first `freeCount` rows (vidIQ's Free count for that page,
   * in its ticket) and `locked` tells it how many to put behind vidIQ's upsell line. The plan comes from vidiq_balance (0 credits).
   */
  async function cutForPlan<T>(rows: T[], freeCount: number): Promise<{ rows: T[]; locked: number }> {
    if (!(await isFree())) return { rows, locked: 0 };
    return { rows: rows.slice(0, freeCount), locked: Math.max(0, rows.length - freeCount) };
  }

  /** Adds today's free vidIQ credits (0 credits, once a UTC day; DECISIONS #29). Not connected: nothing to claim. */
  async function claimDaily() {
    if (await connected()) await callTool('vidiq_daily_credits_claim'); // a broken connection waits for Reconnect
  }

  /**
   * "Connect your YouTube channel" / "Re-authenticate" (vidiq-data 10): vidIQ's own channel connect (0 credits). vidIQ
   * answers with a link only the owner can open in their browser (Google consent at vidIQ), never fetched here.
   */
  async function connectChannel(): Promise<{ url: string }> {
    if (!(await connected())) throw new InputError('Connect vidIQ first (Account Settings).');
    const reply = await callTool('vidiq_connect_youtube_channel') as ToolResult & { _meta?: { widgetData?: { authorizationUrl?: string } } };
    const url = reply._meta?.widgetData?.authorizationUrl ?? '';
    // The owner's browser opens this link: only vidIQ's own sign-in address is passed on.
    if (!URL.canParse(url) || new URL(url).origin !== new URL(MCP).origin) throw new VidiqError('vidIQ sent no channel connect link youtubeIQ can read.');
    return { url };
  }

  /** Forgets the vidIQ connection here (vidIQ publishes no revoke address). */
  async function disconnect() {
    await store.run('DELETE FROM vidiq_connection WHERE id = 1');
    await store.run('DELETE FROM vidiq_cache');
  }

  return { connect, callback, callTool, webRead, webLive, webCall, callJob, startJob, pollJob, listTools, status, disconnect, spend, setDailyLimit, credits, cutForPlan, isFree, claimDaily, peek, cachedReplies, connected, connectChannel };
}
export type Vidiq = ReturnType<typeof createVidiq>;

/** JSON with object keys sorted, so the same arguments in another order hit the same cache row. */
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${stableJson((value as Record<string, unknown>)[k])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}
