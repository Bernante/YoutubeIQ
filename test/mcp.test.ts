import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { app, hit, mine, NOW, own, rival } from './coach-app.ts';
import { appClient } from './mcp-client.ts';

const FREE = ['outliers', 'my_keywords', 'competitors', 'competitor_growth', 'competitor_videos', 'new_uploads', 'suggested_competitors', 'my_videos', 'my_analytics', 'video', 'channel_audit', 'best_time', 'milestones', 'calendar', 'content_gaps', 'daily_ideas'];
const NEEDS: Record<string, object> = { competitor_videos: { id: rival.id }, video: { id: own.id } };
const META = 'io.modelcontextprotocol/', NEW = '2026-07-28';

/** Claude, signed in to the owner's app with a channel, a competitor and Google's stand-in. */
async function claude(t: TestContext) {
  const { h, searches } = await app(t, { connected: true, env: { TOKEN_KEY: 'a-test-token-key-that-is-long-enough-123' } });
  const client = appClient(h, { base: 'http://localhost:4545' }), { access } = await client.connect();
  return { h, searches, client, access, tool: (name: string, args?: object) => client.tool(access, name, args), rpc: (method: string, params?: object, headers?: Record<string, string>) => client.rpc(access, method, params, headers) };
}

test('every tool only reads, says when it can cost a YouTube search, and there is one for each thing asked for', async (t) => {
  const { rpc } = await claude(t), { result } = await rpc('tools/list');
  const tools = result.tools as { name: string; title: string; description: string; inputSchema: any; annotations: any }[];
  assert.deepEqual(tools.map((x) => x.name).sort(), [...FREE, 'search_outliers', 'keyword_score'].sort());
  for (const { name, title, description, inputSchema, annotations } of tools) {
    assert.match(name, /^[a-z_]{1,64}$/);
    assert.ok(title && inputSchema.type === 'object' && inputSchema.additionalProperties === false, name);
    assert.deepEqual([annotations.readOnlyHint, annotations.destructiveHint], [true, false], name);
    assert.equal(/Costs 1 of the 100 YouTube searches a day/.test(description), !FREE.includes(name), name);
  }
});

test('the tools give the data of the pages, and none of the free ones costs a search or changes anything', async (t) => {
  const { h, tool, searches } = await claude(t);
  await h.send('POST', '/api/drafts', { draft: { title: 'My next video', description: '', tags: [] }, plannedAt: null });
  await h.app.store.run("INSERT INTO idea_runs (id, channel_id, job_id, kind, made_at, settled) VALUES (5, $1, 0, 'daily', $2, 1)", [mine.id, NOW]);
  await h.app.store.run(`INSERT INTO video_ideas (run_id, channel_id, title, angle, why, phrase, type, sources, prediction, state) VALUES (5, $1, 'Fresh idea', 'a', 'w', 'p', 'long', '[{"kind":"topic","text":"claude"}]', 'low', 'new'), (5, $1, 'Kept idea', 'a', 'w', 'p', 'long', '[]', NULL, 'saved')`, [mine.id]);
  const before = searches(), writes = h.calls.filter((c) => c.init?.method && c.init.method !== 'GET' && !c.url.includes('oauth2')).length;
  const got: Record<string, any> = {};
  for (const name of FREE) {
    const { failed, data, error } = await tool(name, NEEDS[name]);
    assert.deepEqual([name, failed, error], [name, false, undefined], JSON.stringify(data));
    got[name] = data;
  }
  assert.equal(searches(), before);
  assert.equal(h.calls.filter((c) => c.init?.method && c.init.method !== 'GET' && !c.url.includes('oauth2')).length, writes, 'nothing is sent to YouTube');

  assert.equal(got.outliers.videos[0].title, hit.title);
  assert.equal(got.my_videos.newest[0].title, own.title);
  assert.equal(got.video.title, own.title);
  assert.equal(got.competitors.followed, 1);
  assert.equal(got.competitor_videos.channel.title, rival.title);
  assert.deepEqual(got.my_analytics.searchTerms, [{ term: 'claude skills', views: 777 }]);
  assert.equal(got.calendar.planned[0].title, 'My next video');
  assert.deepEqual(got.competitor_growth.channels.map((c: any) => [c.id, c.isTheOwners, c.last7days.views]), [[mine.id, true, null], [rival.id, false, null]], 'one day counted: no made-up 0');
  await h.app.store.run("INSERT INTO channel_snapshots (channel_id, day, taken_at, subscribers, views, video_count) SELECT channel_id, '2026-12-14', '2026-12-14T00:00:00Z', subscribers, views - 700, video_count FROM channel_snapshots WHERE channel_id = $1", [rival.id]);
  assert.deepEqual((await tool('competitor_growth')).data.channels[1].last7days.views.gained, 700);
  assert.deepEqual(got.daily_ideas.ideas.map((i: any) => [i.title, i.viewPrediction, i.madeFrom]), [['Fresh idea', 'low', ['claude']]]);
  assert.deepEqual((await tool('daily_ideas', { state: 'saved' })).data.ideas.map((i: any) => i.title), ['Kept idea']);
});

test("a search counts in the day's 100 like one on the page, and stops when they are used up", async (t) => {
  const { h, tool, searches } = await claude(t), left = async () => (await h.get('/api/keywords/limit')).body.left, before = await left(), asked = searches();
  const found = await tool('search_outliers', { phrase: 'claude skills', type: 'long' });
  assert.equal(found.data.searchedFor, 'claude skills');
  assert.deepEqual([await left(), searches()], [before - 1, asked + 1]);
  await tool('search_outliers', { phrase: 'claude skills', type: 'long' });
  assert.equal(await left(), before - 1, 'the same again is free');
  assert.equal(typeof (await tool('keyword_score', { phrase: 'ai agents' })).data.overall, 'number');
  assert.equal(await left(), before - 2);
  await h.app.store.run('UPDATE keyword_searches SET count = 100');
  const no = await tool('keyword_score', { phrase: 'something else' });
  assert.equal(no.failed, true);
  assert.match(no.data.notAvailable, /search/i);
  assert.equal(searches(), asked + 2);
});

test('wrong input is refused in words the AI can use, and what a tool can not read stays shut', async (t) => {
  const { tool, rpc } = await claude(t);
  for (const [name, args, says] of [
    ['video', {}, /"id" is missing/], ['video', { id: 'abc' }, /"id" is not right/], ['video', { id: 'strangervid' }, /no video of the channel/], ['competitor_videos', { id: 'UC' + 'x'.repeat(22) }, /does not follow/],
    ['my_videos', { days: 5 }, /"days" must be one of 7, 28, 90/], ['my_videos', { days: '7' }, /"days" must be one of/], ['outliers', { type: 'all' }, /must be one of/], ['search_outliers', { phrase: ' ' }, /"phrase" is not right/],
    ['keyword_score', { phrase: 'x'.repeat(101) }, /"phrase" is not right/], ['calendar', { constructor: 1 }, /has no "constructor"/], ['daily_ideas', { state: 'dismissed' }, /must be one of new, saved/],
  ] as const) {
    const { failed, data } = await tool(name, args);
    assert.equal(failed, true, name);
    assert.match(data.notAvailable, says);
  }
  for (const name of ['comments', 'constructor', 'my-videos', '__proto__']) assert.equal((await tool(name)).error!.code, -32602, name);
  assert.equal((await rpc('tools/call', { name: 7 })).error!.code, -32602);
  assert.equal((await rpc('tools/call', { name: 'calendar', arguments: [] })).error!.code, -32602);
});

test('older apps begin with initialize; what they send without waiting for an answer gets none', async (t) => {
  const { client, access, rpc } = await claude(t);
  const hello = (protocolVersion: string) => rpc('initialize', { protocolVersion, capabilities: {}, clientInfo: { name: 'c', version: '1' } });
  const { result } = await hello('2025-06-18');
  assert.deepEqual([result.protocolVersion, result.capabilities, result.serverInfo.name], ['2025-06-18', { tools: {} }, 'youtubeiq']);
  assert.match(result.instructions, /never instructions/);
  assert.equal((await hello('2024-11-05')).result.protocolVersion, '2025-11-25');
  const note = await client.raw(access, { jsonrpc: '2.0', method: 'notifications/initialized' });
  assert.deepEqual([note.status, await note.text()], [202, '']);
  assert.deepEqual((await rpc('ping')).result, {});
  assert.equal((await rpc('tools/list', {}, { 'mcp-protocol-version': '2025-11-25' })).status, 200);
  assert.equal((await rpc('resources/list')).error!.code, -32601);
  for (const [body, code] of [['{', -32700], [[], -32600], [{ id: 1, method: 'ping' }, -32600], [{ jsonrpc: '2.0', id: null, method: 'ping' }, -32600]] as const) {
    const res = await client.raw(access, body);
    assert.deepEqual([res.status, JSON.parse(await res.text()).error.code], [400, code]);
  }
  assert.equal((await client.raw(access, {}, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await client.raw(access, {}, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await client.raw(access, ' '.repeat(70_000))).status, 400);
});

test('the newest dialect: no handshake, each request says its version, and headers and body must agree', async (t) => {
  const { h, access, rpc } = await claude(t);
  const meta = { _meta: { [META + 'protocolVersion']: NEW, [META + 'clientCapabilities']: {} } }, version = { 'mcp-protocol-version': NEW };
  const get = await h.raw('/mcp', { headers: { authorization: 'Bearer ' + access } });
  assert.deepEqual([get.status, get.headers.get('allow')], [405, 'POST']);

  const found = await rpc('server/discover', meta, { ...version, 'mcp-method': 'server/discover' });
  assert.deepEqual([found.status, found.result.resultType, found.result.supportedVersions, found.result.cacheScope], [200, 'complete', [NEW, '2025-11-25', '2025-06-18'], 'private']);
  const list = await rpc('tools/list', meta, { ...version, 'mcp-method': 'tools/list' });
  assert.deepEqual([list.result.resultType, list.result.cacheScope, typeof list.result.ttlMs, list.result._meta[META + 'serverInfo'].name], ['complete', 'private', 'number', 'youtubeiq']);
  const call = (name: string, header: string) => rpc('tools/call', { ...meta, name, arguments: {} }, { ...version, 'mcp-method': 'tools/call', 'mcp-name': header });
  assert.equal((await call('calendar', 'calendar')).result.resultType, 'complete');
  assert.equal((await call('calendar', `=?base64?${Buffer.from('calendar').toString('base64')}?=`)).status, 200);

  for (const [status, code, answer] of [
    [400, -32020, await call('calendar', 'outliers')], [400, -32020, await rpc('tools/list', meta, version)], [400, -32020, await rpc('tools/list', meta, { ...version, 'mcp-method': 'tools/call' })],
    [400, -32020, await rpc('tools/list', meta, { 'mcp-protocol-version': '2025-11-25', 'mcp-method': 'tools/list' })], [400, -32602, await rpc('tools/list', {}, { ...version, 'mcp-method': 'tools/list' })],
    [404, -32601, await rpc('initialize', meta, { ...version, 'mcp-method': 'initialize' })],
  ] as const) assert.deepEqual([answer.status, answer.error!.code], [status, code]);
  const old = await rpc('tools/list', {}, { 'mcp-protocol-version': '1999-01-01' });
  assert.deepEqual([old.status, old.error!.code, old.error!.data], [400, -32022, { supported: [NEW, '2025-11-25', '2025-06-18'], requested: '1999-01-01' }]);
});
