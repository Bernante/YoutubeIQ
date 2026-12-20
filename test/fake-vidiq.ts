import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { startTestApp } from './harness.ts';
import { TEST_ENV } from './harness.ts';

/** vidIQ's real vidiq_user_channels reply (2026-12-19), email replaced. */
const USER_CHANNELS = JSON.parse(readFileSync(new URL('fixtures/vidiq/vidiq_user_channels.json', import.meta.url), 'utf8'));

const NO_COMPETITORS = { structuredContent: { competitors: [] } };

export const ENV = { ...TEST_ENV, TOKEN_KEY: 'a-test-token-key-that-is-long-enough-123' };
export const MCP = 'https://mcp.vidiq.com/mcp';

export type FakeState = {
  registered: number;
  /** Refresh tokens vidIQ still accepts; each refresh replaces the used one (rotation). */
  live: Set<string>;
  issued: number;
  /** Access tokens the MCP endpoint accepts. */
  access: Set<string>;
  refuseRefresh?: boolean;
  /** The MCP endpoint answers 401 this many more times. */
  mcp401?: number;
  /** A tool's reply, or a function of its arguments (it may take its time). */
  tools: Record<string, unknown>;
  calls: { name: string; args: Record<string, unknown> }[];
  seen: { method: string; auth: string | null; session: string | null }[];
  /** api.vidiq.com (the web app's own API) by path: a JSON reply, or a function of the request. A path not here answers 404. */
  web: Record<string, unknown>;
  webCalls: { method: string; url: string; body: unknown; auth: string | null }[];
};

/** vidIQ's MCP server: dynamic registration, PKCE authorize/token, rotating refresh tokens, Streamable HTTP JSON-RPC. */
export function fakeVidiq(over: Partial<FakeState> = {}) {
  const s: FakeState = { registered: 0, live: new Set(), issued: 0, access: new Set(), seen: [], calls: [], web: {}, webCalls: [], ...over, tools: { vidiq_user_channels: USER_CHANNELS, vidiq_list_competitors: NO_COMPETITORS, vidiq_update_competitors: NO_COMPETITORS, ...over.tools } };
  const challenges = new Map<string, string>();
  const tokens = () => {
    s.issued++;
    const access = `access-${s.issued}`, refresh = `refresh-${s.issued}`;
    s.access.clear();
    s.access.add(access);
    s.live.add(refresh);
    return { access_token: access, refresh_token: refresh, expires_in: 3600, token_type: 'Bearer' };
  };
  const responder = async (url: URL, init?: RequestInit) => {
    if (url.href === MCP + '/register') {
      s.registered++;
      const body = JSON.parse(String(init?.body));
      return Response.json({ client_id: 'client-' + s.registered, redirect_uris: body.redirect_uris, token_endpoint_auth_method: 'none' }, { status: 201 });
    }
    if (url.href === MCP + '/token') {
      const form = new URLSearchParams(String(init?.body));
      if (form.get('grant_type') === 'authorization_code') {
        const verifier = form.get('code_verifier') ?? '';
        const challenge = createHash('sha256').update(verifier).digest('base64url');
        if (challenges.get(form.get('code')!) !== challenge) return Response.json({ error: 'invalid_grant' }, { status: 400 });
        return tokens();
      }
      const used = form.get('refresh_token')!;
      if (s.refuseRefresh || !s.live.delete(used)) return Response.json({ error: 'invalid_grant' }, { status: 400 });
      return tokens();
    }
    if (url.origin === 'https://api.vidiq.com') {
      const auth = new Headers(init?.headers).get('x-vidiq-auth');
      s.webCalls.push({ method: init?.method ?? 'GET', url: url.pathname + url.search, body: init?.body ? JSON.parse(String(init.body)) : null, auth });
      if (!auth || !s.access.has(auth)) return Response.json({ code: 'unauthorized' }, { status: 401 });
      const reply = s.web[url.pathname];
      return typeof reply === 'function' ? reply(url) : reply;
    }
    if (url.href === MCP) {
      const auth = new Headers(init?.headers).get('authorization');
      const msg = JSON.parse(String(init?.body));
      s.seen.push({ method: msg.method, auth, session: new Headers(init?.headers).get('mcp-session-id') });
      if (!auth || !s.access.has(auth.replace('Bearer ', '')) || (s.mcp401 && s.mcp401-- > 0)) {
        return new Response('unauthorized', { status: 401, headers: { 'www-authenticate': 'Bearer' } });
      }
      if (msg.method === 'initialize') {
        return Response.json({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'vidiq' } } },
          { headers: { 'mcp-session-id': 'session-1' } });
      }
      if (msg.method === 'notifications/initialized') return new Response(null, { status: 202 });
      if (msg.method === 'tools/call') {
        s.calls.push({ name: msg.params.name, args: msg.params.arguments });
        const tool = s.tools[msg.params.name];
        const result = (typeof tool === 'function' ? await tool(msg.params.arguments) : tool) ?? { isError: true, content: [{ type: 'text', text: 'unknown tool' }] };
        // Answered as an event stream, as Streamable HTTP servers may.
        return new Response(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: msg.id, result })}\n\n`, { headers: { 'content-type': 'text/event-stream' } });
      }
      if (msg.method === 'tools/list') return Response.json({ jsonrpc: '2.0', id: msg.id, result: { tools: [{ name: 'vidiq_balance' }] } });
    }
    return undefined;
  };
  /** vidIQ's sign-in page: the owner says yes, vidIQ remembers the PKCE challenge for the code. */
  const approve = (authorizeUrl: URL) => {
    const code = 'code-' + challenges.size;
    challenges.set(code, authorizeUrl.searchParams.get('code_challenge')!);
    return code;
  };
  return { state: s, responder, approve };
}

export type App = Awaited<ReturnType<typeof startTestApp>>;

/** Runs "Connect vidIQ": our redirect to vidIQ, the owner approves, vidIQ sends the code back. */
export async function connect(h: App, vidiq: ReturnType<typeof fakeVidiq>) {
  const start = await h.raw('/api/vidiq/connect');
  const to = new URL(start.headers.get('location')!);
  const cookie = start.setCookies.find((c) => c.startsWith('yiq_vidiq='))!.split(';')[0];
  return h.raw(`/api/vidiq/callback?code=${vidiq.approve(to)}&state=${to.searchParams.get('state')}`, { headers: { cookie } });
}


/** A recorded vidIQ reply from test/fixtures/vidiq. */
export const vidiqFixture = (name: string) => JSON.parse(readFileSync(new URL(`fixtures/vidiq/${name}.json`, import.meta.url), 'utf8'));
