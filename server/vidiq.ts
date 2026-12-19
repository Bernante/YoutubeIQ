import { createHash } from 'node:crypto';
import type http from 'node:http';
import type { Telegram } from './alerts.ts';
import { cookie, randomToken, readCookies, sameText, sendPage } from './auth.ts';
import { InputError } from './channels.ts';
import { isVercelPreview, LOCAL_HOSTS, serverSettings } from './config.ts';
import { readSetting, writeSetting } from './settings.ts';
import type { Store } from './store.ts';
import { decryptText, encryptText, MIN_TOKEN_KEY, tokenKey } from './token-crypt.ts';

const MCP = 'https://mcp.vidiq.com/mcp';
const AUTHORIZE = MCP + '/authorize';
const TOKEN = MCP + '/token';
const REGISTER = MCP + '/register';
const PROTOCOL_VERSION = '2025-06-18';
const STATE_COOKIE = 'yiq_vidiq';
const REFRESH_EARLY_MS = 120_000; // refresh 2 minutes before the access token ends, as vidIQ's own web app does
const BACK = '/#/settings';
const CLIENT_SETTING = 'vidiq_client';
export const BROKEN_MESSAGE = 'vidIQ connection stopped: reconnect in Settings';

/** vidIQ answered with an error, or not at all. */
export class VidiqError extends Error {}
/** vidIQ lets only localhost return addresses sign in (seen 2026-12-19), so the live app is connected from the laptop. */
class LocalOnlyError extends Error {}

type Row = { client_id: string; access_token: string; refresh_token: string; expires_at: string; connected_by: string | null; connected_at: string; last_error: string | null };
type Tokens = { access_token?: string; refresh_token?: string; expires_in?: number };
type RpcMessage = { id?: number; result?: unknown; error?: { message?: string } };
export type ToolResult = { content?: { type: string; text?: string }[]; structuredContent?: unknown; isError?: boolean };
export type VidiqStatus =
  | { connected: false; reconnect?: true }
  | { connected: true; connectedBy: string | null; connectedAt: string; email: string | null; channels: { id: string; title: string; handle: string }[] };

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

  /** Calls one vidIQ MCP tool. Research tools spend vidIQ credits (docs/vidiq-access.md). */
  async function callTool(name: string, args: Record<string, unknown> = {}): Promise<ToolResult> {
    const out = await request('tools/call', { name, arguments: args }) as ToolResult;
    if (out.isError) throw new VidiqError(`vidIQ ${name}: ${out.content?.map((c) => c.text).join(' ') || 'error'}`);
    return out;
  }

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
    return {
      connected: true, connectedBy: row.connected_by, connectedAt: row.connected_at, email: account?.authenticatedAs ?? null,
      channels: (account?.channels ?? []).map((c) => ({ id: c.channelId, title: c.title, handle: c.handle })),
    };
  }

  /** Forgets the vidIQ connection here (vidIQ publishes no revoke address). */
  const disconnect = () => store.run('DELETE FROM vidiq_connection WHERE id = 1');

  return { connect, callback, callTool, listTools, status, disconnect };
}
export type Vidiq = ReturnType<typeof createVidiq>;
