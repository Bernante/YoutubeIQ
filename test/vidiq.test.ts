import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { startTestApp, TEST_ENV } from './harness.ts';

const ENV = { ...TEST_ENV, TOKEN_KEY: 'a-test-token-key-that-is-long-enough-123' };
const MCP = 'https://mcp.vidiq.com/mcp';
const HOUR = 3_600_000;

type FakeState = {
  registered: number;
  /** Refresh tokens vidIQ still accepts; each refresh replaces the used one (rotation). */
  live: Set<string>;
  issued: number;
  /** Access tokens the MCP endpoint accepts. */
  access: Set<string>;
  refuseRefresh?: boolean;
  /** The MCP endpoint answers 401 this many more times. */
  mcp401?: number;
  tools: Record<string, unknown>;
  seen: { method: string; auth: string | null; session: string | null }[];
};

/** vidIQ's MCP server: dynamic registration, PKCE authorize/token, rotating refresh tokens, Streamable HTTP JSON-RPC. */
function fakeVidiq(over: Partial<FakeState> = {}) {
  const s: FakeState = { registered: 0, live: new Set(), issued: 0, access: new Set(), seen: [], ...over, tools: { vidiq_user_channels: USER_CHANNELS, ...over.tools } };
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
        const result = s.tools[msg.params.name] ?? { isError: true, content: [{ type: 'text', text: 'unknown tool' }] };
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

type App = Awaited<ReturnType<typeof startTestApp>>;

/** Runs "Connect vidIQ": our redirect to vidIQ, the owner approves, vidIQ sends the code back. */
async function connect(h: App, vidiq: ReturnType<typeof fakeVidiq>) {
  const start = await h.raw('/api/vidiq/connect');
  const to = new URL(start.headers.get('location')!);
  const cookie = start.setCookies.find((c) => c.startsWith('yiq_vidiq='))!.split(';')[0];
  return h.raw(`/api/vidiq/callback?code=${vidiq.approve(to)}&state=${to.searchParams.get('state')}`, { headers: { cookie } });
}

test('connect registers youtubeIQ at vidIQ once and sends me to vidIQ with PKCE', async () => {
  const vidiq = fakeVidiq();
  const h = await startTestApp({ env: ENV, fixtures: vidiq.responder });
  try {
    const res = await h.raw('/api/vidiq/connect');
    assert.equal(res.status, 302);
    const to = new URL(res.headers.get('location')!);
    assert.equal(to.origin + to.pathname, MCP + '/authorize');
    assert.equal(to.searchParams.get('client_id'), 'client-1');
    assert.equal(to.searchParams.get('response_type'), 'code');
    assert.equal(to.searchParams.get('redirect_uri'), 'http://localhost:4545/api/vidiq/callback');
    assert.equal(to.searchParams.get('scope'), 'api');
    assert.equal(to.searchParams.get('resource'), MCP);
    assert.equal(to.searchParams.get('code_challenge_method'), 'S256');
    assert.match(to.searchParams.get('code_challenge')!, /^[\w-]{43}$/);
    assert.ok(to.searchParams.get('state'));

    await h.raw('/api/vidiq/connect');
    assert.equal(vidiq.state.registered, 1, 'the client is registered once and kept');
  } finally { await h.close(); }
});

/** vidIQ's real vidiq_user_channels reply (2026-12-19), email replaced. */
const USER_CHANNELS = JSON.parse(readFileSync(new URL('fixtures/vidiq/vidiq_user_channels.json', import.meta.url), 'utf8'));

const BALANCE = { content: [{ type: 'text', text: '{"credits":27}' }] };

test('after connecting, a tool call goes through an MCP session with my vidIQ access', async () => {
  const vidiq = fakeVidiq({ tools: { vidiq_balance: BALANCE } });
  const h = await startTestApp({ env: ENV, fixtures: vidiq.responder });
  try {
    assert.deepEqual((await h.get('/api/vidiq')).body, { connected: false });
    const back = await connect(h, vidiq);
    assert.equal(back.status, 302);
    assert.equal(back.headers.get('location'), '/#/settings');
    assert.deepEqual((await h.get('/api/vidiq')).body, {
      connected: true, connectedBy: null, connectedAt: '2026-12-18T12:00:00.000Z',
      email: 'owner@example.com', channels: [{ id: 'UCpbgloPu2UqmfGUVGLj4VXQ', title: 'Agent Desk', handle: '@agentdesklab' }],
    });
    vidiq.state.seen.length = 0;

    assert.deepEqual(await h.app.vidiq.callTool('vidiq_balance'), BALANCE);
    assert.deepEqual(vidiq.state.seen, [
      { method: 'initialize', auth: 'Bearer access-1', session: null },
      { method: 'notifications/initialized', auth: 'Bearer access-1', session: 'session-1' },
      { method: 'tools/call', auth: 'Bearer access-1', session: 'session-1' },
    ]);
    const saved = await h.app.store.get<{ access_token: string }>('SELECT access_token FROM vidiq_connection');
    assert.ok(!saved!.access_token.includes('access-1'), 'tokens are kept encrypted');
  } finally { await h.close(); }
});

test('a callback without the matching state, or a wrong PKCE verifier, stores nothing', async () => {
  const vidiq = fakeVidiq();
  const h = await startTestApp({ env: ENV, fixtures: vidiq.responder });
  try {
    const start = await h.raw('/api/vidiq/connect');
    const to = new URL(start.headers.get('location')!);
    const code = vidiq.approve(to);
    assert.equal((await h.raw(`/api/vidiq/callback?code=${code}&state=forged`, { headers: { cookie: start.setCookies[0].split(';')[0] } })).status, 400);
    const wrongVerifier = `yiq_vidiq=${to.searchParams.get('state')}.not-the-verifier`;
    assert.equal((await h.raw(`/api/vidiq/callback?code=${code}&state=${to.searchParams.get('state')}`, { headers: { cookie: wrongVerifier } })).status, 502);
    assert.deepEqual((await h.get('/api/vidiq')).body, { connected: false });
  } finally { await h.close(); }
});

test('2 minutes before the access ends it is refreshed, and the rotated refresh token is saved', async () => {
  const vidiq = fakeVidiq({ tools: { vidiq_balance: BALANCE } });
  const h = await startTestApp({ env: ENV, fixtures: vidiq.responder });
  try {
    await connect(h, vidiq);
    h.clock.advance(HOUR - 3 * 60_000);
    await h.app.vidiq.callTool('vidiq_balance');
    assert.equal(vidiq.state.issued, 1, 'still 3 minutes left: no refresh');

    h.clock.advance(2 * 60_000);
    await h.app.vidiq.callTool('vidiq_balance');
    assert.equal(vidiq.state.issued, 2, 'refreshed');
    h.clock.advance(HOUR);
    await h.app.vidiq.callTool('vidiq_balance'); // works only if refresh-2 (not the used refresh-1) was saved
    assert.equal(vidiq.state.issued, 3);
    assert.equal(vidiq.state.seen.at(-1)!.auth, 'Bearer access-3');
  } finally { await h.close(); }
});

test('a 401 from vidIQ gets one fresh token and one retry', async () => {
  const vidiq = fakeVidiq({ tools: { vidiq_balance: BALANCE } });
  const h = await startTestApp({ env: ENV, fixtures: vidiq.responder });
  try {
    await connect(h, vidiq);
    vidiq.state.mcp401 = 1;
    assert.deepEqual(await h.app.vidiq.callTool('vidiq_balance'), BALANCE);
    assert.equal(vidiq.state.issued, 2);
  } finally { await h.close(); }
});

test('refresh refused: marked broken, one Telegram message, Settings says reconnect', async () => {
  const vidiq = fakeVidiq({ tools: { vidiq_balance: BALANCE } });
  const h = await startTestApp({ env: ENV, fixtures: vidiq.responder });
  try {
    await connect(h, vidiq);
    vidiq.state.refuseRefresh = true;
    h.clock.advance(HOUR);
    await assert.rejects(h.app.vidiq.callTool('vidiq_balance'), /reconnect in Settings/);
    await assert.rejects(h.app.vidiq.callTool('vidiq_balance'), /reconnect in Settings/);
    assert.deepEqual(h.telegram.map((m: any) => m.text), ['vidIQ connection stopped: reconnect in Settings']);
    assert.deepEqual((await h.get('/api/vidiq')).body, { connected: false, reconnect: true });

    vidiq.state.refuseRefresh = false;
    await connect(h, vidiq);
    assert.equal((await h.get('/api/vidiq')).body.connected, true, 'connecting again fixes it');
  } finally { await h.close(); }
});

test('a tool error from vidIQ is an error, not data', async () => {
  const vidiq = fakeVidiq();
  const h = await startTestApp({ env: ENV, fixtures: vidiq.responder });
  try {
    await connect(h, vidiq);
    await assert.rejects(h.app.vidiq.callTool('vidiq_nothing'), /vidiq_nothing: unknown tool/);
  } finally { await h.close(); }
});

test('disconnect forgets the vidIQ access', async () => {
  const vidiq = fakeVidiq();
  const h = await startTestApp({ env: ENV, fixtures: vidiq.responder });
  try {
    await connect(h, vidiq);
    assert.equal((await h.send('DELETE', '/api/vidiq/connection')).status, 204);
    assert.deepEqual((await h.get('/api/vidiq')).body, { connected: false });
    await assert.rejects(h.app.vidiq.callTool('vidiq_balance'), /Connect vidIQ in Settings first/);
  } finally { await h.close(); }
});

test('an answer vidIQ sends that is not JSON is a vidIQ error, not a crash', async () => {
  const vidiq = fakeVidiq();
  const h = await startTestApp({
    env: ENV,
    fixtures: (url, init) => url.href === MCP && JSON.parse(String(init?.body)).method === 'tools/call'
      ? new Response('<html>busy</html>', { headers: { 'content-type': 'text/html' } }) : vidiq.responder(url, init),
  });
  try {
    await connect(h, vidiq);
    await assert.rejects(h.app.vidiq.callTool('vidiq_balance'), /cannot read/);
  } finally { await h.close(); }
});

test('vidIQ accepts only localhost return addresses: online, connect shows a page that says to connect from the laptop', async () => {
  const vidiq = fakeVidiq();
  const responder = (url: URL, init?: RequestInit) => url.href === MCP + '/register' && !String(init?.body).includes('http://localhost')
    ? Response.json({ detail: 'redirect_uri is not allowed.' }, { status: 400 }) : vidiq.responder(url, init);
  const h = await startTestApp({ env: { ...ENV, PUBLIC_URL: 'http://127.0.0.1:4545' }, fixtures: responder });
  try {
    const res = await h.raw('/api/vidiq/connect');
    assert.equal(res.status, 400);
    assert.match(res.headers.get('content-type')!, /text\/html/);
    assert.match(await res.text(), /Connect vidIQ from the laptop/);
  } finally { await h.close(); }
});

/** vidIQ's real vidiq_keyword_research reply (2026-12-19): a research tool, 5 credits a call. */
const KEYWORDS = JSON.parse(readFileSync(new URL('fixtures/vidiq/vidiq_keyword_research.json', import.meta.url), 'utf8'));
const toolCalls = (vidiq: ReturnType<typeof fakeVidiq>) => vidiq.state.seen.filter((s) => s.method === 'tools/call').length;

test('the same research call within 24 hours comes from the cache and costs 0 credits', async () => {
  const vidiq = fakeVidiq({ tools: { vidiq_keyword_research: KEYWORDS } });
  const h = await startTestApp({ env: ENV, fixtures: vidiq.responder });
  try {
    await connect(h, vidiq);
    const before = toolCalls(vidiq);
    assert.deepEqual(await h.app.vidiq.callTool('vidiq_keyword_research', { keyword: 'claude code', mode: 'a' }), KEYWORDS);
    assert.equal((await h.app.vidiq.spend()).used, 5);
    h.clock.advance(19 * HOUR); // 23:00 Pacific, same day
    // Same arguments in another order: still the same call.
    assert.deepEqual(await h.app.vidiq.callTool('vidiq_keyword_research', { mode: 'a', keyword: 'claude code' }), KEYWORDS);
    assert.equal(toolCalls(vidiq) - before, 1, 'second call answered from the cache');
    assert.equal((await h.app.vidiq.spend()).used, 5, 'the cached reply cost nothing');
    h.clock.advance(4 * HOUR);

    h.clock.advance(2 * HOUR);
    await h.app.vidiq.callTool('vidiq_keyword_research', { keyword: 'claude code', mode: 'a' });
    assert.equal(toolCalls(vidiq) - before, 2, 'older than 24 hours: asked again');
    await h.app.vidiq.callTool('vidiq_keyword_research', { keyword: 'cursor', mode: 'a' });
    assert.equal(toolCalls(vidiq) - before, 3, 'other arguments: asked again');
    assert.equal((await h.app.vidiq.spend()).used, 10, 'a new Pacific day: only the two new calls');
  } finally { await h.close(); }
});

test('a call that would pass the daily limit is refused, keeps the last cached reply, and the limit resets at midnight Pacific', async () => {
  const vidiq = fakeVidiq({ tools: { vidiq_keyword_research: KEYWORDS, vidiq_video_stats: BALANCE } });
  // 2026-12-18 00:30 Pacific (PST, UTC-8)
  const h = await startTestApp({ env: ENV, fixtures: vidiq.responder, now: '2026-12-18T08:30:00Z' });
  try {
    await connect(h, vidiq);
    await h.app.vidiq.callTool('vidiq_video_stats', { videoId: 'v1' }); // live numbers: reused for 1 hour
    for (const keyword of ['b', 'c', 'd']) await h.app.vidiq.callTool('vidiq_keyword_research', { keyword });
    assert.deepEqual(await h.app.vidiq.spend(), { used: 20, limit: 20, day: '2026-12-18', resetsAt: '2026-12-19T08:00:00.000Z' });
    const before = toolCalls(vidiq);

    await assert.rejects(h.app.vidiq.callTool('vidiq_keyword_research', { keyword: 'e' }), /Daily vidIQ credit limit reached/);
    h.clock.advance(2 * HOUR); // the cached video stats are old, but the limit is reached
    assert.deepEqual(await h.app.vidiq.callTool('vidiq_video_stats', { videoId: 'v1' }), { ...BALANCE, notice: 'Daily vidIQ credit limit reached' });
    assert.equal(toolCalls(vidiq), before, 'nothing was sent to vidIQ');
    assert.equal((await h.app.vidiq.spend()).used, 20, 'refusals cost nothing');

    h.clock.advance(22 * HOUR); // 00:30 Pacific the next day
    assert.deepEqual(await h.app.vidiq.callTool('vidiq_keyword_research', { keyword: 'e' }), KEYWORDS);
    assert.deepEqual(await h.app.vidiq.spend(), { used: 5, limit: 20, day: '2026-12-19', resetsAt: '2026-12-20T08:00:00.000Z' });
  } finally { await h.close(); }
});

test('a failed vidIQ call gives its credits back to the day', async () => {
  const vidiq = fakeVidiq();
  const h = await startTestApp({ env: ENV, fixtures: vidiq.responder });
  try {
    await connect(h, vidiq);
    await assert.rejects(h.app.vidiq.callTool('vidiq_outliers', { keyword: 'x' }), /unknown tool/);
    assert.equal((await h.app.vidiq.spend()).used, 0);
  } finally { await h.close(); }
});

/** vidIQ's real vidiq_balance reply (2026-12-19): Free plan, 0 of 150 monthly credits left plus 64 of 120 add-on credits. */
const REAL_BALANCE = JSON.parse(readFileSync(new URL('fixtures/vidiq/vidiq_balance.json', import.meta.url), 'utf8'));

test('the owner sets the daily credit limit', async () => {
  const vidiq = fakeVidiq();
  const h = await startTestApp({ env: ENV, fixtures: vidiq.responder });
  try {
    assert.equal((await h.app.vidiq.spend()).limit, 20, 'default 20');
    const saved = await h.send('POST', '/api/settings/vidiq-limit', { limit: 50 });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.limit, 50);
    assert.equal((await h.app.vidiq.spend()).limit, 50);
    assert.equal((await h.send('POST', '/api/settings/vidiq-limit', { limit: -1 })).status, 400);
    assert.equal((await h.send('POST', '/api/settings/vidiq-limit', { limit: 'lots' })).status, 400);
  } finally { await h.close(); }
});

test('the sidebar credit balance reads vidIQ\'s numbers, at most once a minute, and warns once a day at 80% of the monthly credits', async () => {
  const vidiq = fakeVidiq({ tools: { vidiq_balance: REAL_BALANCE } });
  const h = await startTestApp({ env: ENV, fixtures: vidiq.responder });
  try {
    assert.deepEqual((await h.get('/api/vidiq/credits')).body, { connected: false });
    await connect(h, vidiq);
    const before = toolCalls(vidiq);
    const credits = await h.get('/api/vidiq/credits');
    assert.equal(credits.status, 200);
    // vidIQ's own sidebar showed "Credit balance: 64 of 270 credits remaining" for this account (live, 2026-12-19); its
    // popover splits it into monthly credits (ring/bar segment 2), add-on credits (segment 1) and "150 Free credits reset on".
    assert.deepEqual(credits.body, {
      connected: true, plan: 'Free', credits: 64, of: 270, monthly: 0, addOn: 64, monthlyMax: 150,
      monthlyResetsAt: '2027-01-06T16:11:44.581915Z', used: 0, limit: 20,
    });
    h.clock.advance(30_000);
    await h.get('/api/vidiq/credits');
    assert.equal(toolCalls(vidiq) - before, 1, 'asked again within a minute: from the cache');
    h.clock.advance(31_000);
    await h.get('/api/vidiq/credits');
    assert.equal(toolCalls(vidiq) - before, 2);
    // 0 of 150 monthly credits left = 100% used: one warning today, however often the balance is read.
    assert.deepEqual(h.telegram.map((m: any) => m.text), ['vidIQ: 100% of this month\'s 150 credits used (64 of 270 credits remaining).']);
    h.clock.advance(24 * HOUR);
    await h.get('/api/vidiq/credits');
    assert.equal(h.telegram.length, 2, 'warned again the next day');
  } finally { await h.close(); }
});

test('the daily job warns at 80% of the monthly credits even when nobody opens a page', async () => {
  const vidiq = fakeVidiq({ tools: { vidiq_balance: REAL_BALANCE } });
  const h = await startTestApp({ env: ENV, fixtures: vidiq.responder });
  try {
    await h.app.jobs.run('daily'); // not connected: nothing to read, nothing sent about vidIQ
    assert.ok(!h.telegram.some((m: any) => m.text.startsWith('vidIQ:')));
    await connect(h, vidiq);
    await h.app.jobs.run('daily');
    assert.ok(h.telegram.some((m: any) => m.text.startsWith('vidIQ: 100% of this month')));
  } finally { await h.close(); }
});

/** vidIQ's real reply when today's claim was already made (2026-12-19). */
const CLAIMED = JSON.parse(readFileSync(new URL('fixtures/vidiq/vidiq_daily_credits_claim.json', import.meta.url), 'utf8'));

test('the daily job claims vidIQ\'s free daily credits once connected; "already claimed" is not a failure', async () => {
  const vidiq = fakeVidiq({ tools: { vidiq_balance: REAL_BALANCE, vidiq_daily_credits_claim: CLAIMED } });
  const h = await startTestApp({ env: ENV, fixtures: vidiq.responder });
  const claims = () => vidiq.state.seen.filter((s) => s.method === 'tools/call').length;
  try {
    assert.equal((await h.app.jobs.run('daily')).detail?.includes('vidIQ') ?? false, false, 'not connected: no claim, no error');
    await connect(h, vidiq);
    const before = claims();
    const run = await h.app.jobs.run('daily');
    assert.ok(!run.detail?.includes('vidIQ daily credits'), run.detail ?? '');
    assert.equal(claims() - before, 2, 'the claim, then the balance read');
    assert.equal((await h.app.vidiq.spend()).used, 0, 'a claim costs nothing');
  } finally { await h.close(); }
});

test('on the Free plan a list is cut to vidIQ\'s Free count; a paid plan sees it whole', async () => {
  const pro = structuredClone(REAL_BALANCE);
  pro._meta.widgetData.planName = 'Boost';
  const vidiq = fakeVidiq({ tools: { vidiq_balance: REAL_BALANCE } });
  const h = await startTestApp({ env: ENV, fixtures: vidiq.responder });
  try {
    await connect(h, vidiq);
    const rows = [1, 2, 3, 4, 5];
    assert.deepEqual(await h.app.vidiq.cutForPlan(rows, 3), { rows: [1, 2, 3], locked: 2 });
    assert.deepEqual(await h.app.vidiq.cutForPlan([1], 3), { rows: [1], locked: 0 });
    vidiq.state.tools.vidiq_balance = pro;
    h.clock.advance(61_000);
    assert.deepEqual(await h.app.vidiq.cutForPlan(rows, 3), { rows, locked: 0 });
  } finally { await h.close(); }
});

test('a tool that changes something or polls a job always goes to vidIQ, never to the cache', async () => {
  const vidiq = fakeVidiq({ tools: { vidiq_job_poll: BALANCE } });
  const h = await startTestApp({ env: ENV, fixtures: vidiq.responder });
  try {
    await connect(h, vidiq);
    const before = toolCalls(vidiq);
    await h.app.vidiq.callTool('vidiq_job_poll', { mcpJobId: 'j1' });
    await h.app.vidiq.callTool('vidiq_job_poll', { mcpJobId: 'j1' });
    assert.equal(toolCalls(vidiq) - before, 2);
  } finally { await h.close(); }
});

test('connecting or disconnecting vidIQ forgets the cached replies of the old account', async () => {
  const vidiq = fakeVidiq({ tools: { vidiq_keyword_research: KEYWORDS } });
  const h = await startTestApp({ env: ENV, fixtures: vidiq.responder });
  try {
    await connect(h, vidiq);
    await h.app.vidiq.callTool('vidiq_keyword_research', { keyword: 'a' });
    await connect(h, vidiq);
    const before = toolCalls(vidiq);
    await h.app.vidiq.callTool('vidiq_keyword_research', { keyword: 'a' });
    assert.equal(toolCalls(vidiq) - before, 1, 'reconnected: asked again');
    await h.send('DELETE', '/api/vidiq/connection');
    await assert.rejects(h.app.vidiq.callTool('vidiq_keyword_research', { keyword: 'a' }), /Connect vidIQ in Settings first/);
  } finally { await h.close(); }
});

test('when the 80% Telegram message fails, the next balance read tries again the same day', async () => {
  const vidiq = fakeVidiq({ tools: { vidiq_balance: REAL_BALANCE } });
  let telegramDown = true;
  const h = await startTestApp({
    env: ENV,
    fixtures: (url, init) => url.hostname === 'api.telegram.org'
      ? (telegramDown ? Response.json({ ok: false, description: 'down' }, { status: 502 }) : undefined) : vidiq.responder(url, init),
  });
  try {
    await connect(h, vidiq);
    assert.equal((await h.get('/api/vidiq/credits')).status, 200, 'a failed warning never breaks the sidebar');
    telegramDown = false;
    h.clock.advance(61_000);
    await h.get('/api/vidiq/credits');
    assert.equal(h.telegram.filter((m: any) => m.text.startsWith('vidIQ:')).length, 2, 'failed try, then the one that went out');
    h.clock.advance(61_000);
    await h.get('/api/vidiq/credits');
    assert.equal(h.telegram.filter((m: any) => m.text.startsWith('vidIQ:')).length, 2, 'sent: no more today');
  } finally { await h.close(); }
});

test('a balance reply without vidIQ\'s numbers is a vidIQ error, not NaN', async () => {
  const vidiq = fakeVidiq({ tools: { vidiq_balance: { content: [], structuredContent: { type: 'limited' } } } });
  const h = await startTestApp({ env: ENV, fixtures: vidiq.responder });
  try {
    await connect(h, vidiq);
    const res = await h.get('/api/vidiq/credits');
    assert.equal(res.status, 502);
    assert.match(res.body.error, /balance/);
  } finally { await h.close(); }
});
