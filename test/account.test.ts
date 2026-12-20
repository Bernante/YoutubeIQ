import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, type Responder } from './harness.ts';
import { connect, ENV, fakeVidiq, type FakeState } from './fake-vidiq.ts';

// Shapes as vidIQ answered them live on 2026-12-20; people, addresses and ids are made up (the repo is public).
async function setup(web: FakeState['web'], connected = true) {
  const vidiq = fakeVidiq({ web });
  const h = await startTestApp({ env: ENV, fixtures: vidiq.responder as Responder });
  if (connected) assert.equal((await connect(h, vidiq)).status, 302);
  return { h, vidiq };
}

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
const EDGE = CHROME + ' Edg/159.0.0.0';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';
const session = (id: string, clientId: string, userAgent: string | null, isCurrent = false) =>
  ({ id, clientId, userAgent, ip: '203.0.113.7', lastSeenAt: '2026-12-18T11:00:00Z', isCurrent, isSupport: false });

test('My Account shows who the vidIQ account belongs to and where it is signed in, without its other details', async (t) => {
  const { h } = await setup({
    '/auth/user': { id: 'u1', full_name: 'Ann Example', email: 'ann@example.com', phone: null, country_code: 'PH', organization: null },
    '/auth/sessions': { items: [
      session('s1', 'mcp-tools', null, true), session('s2', 'vidiq-api', CHROME), session('s3', 'vidiq-oauth2', null), session('s4', 'vidiq-api', null),
      session('s5', 'vidiq-api', EDGE), session('s6', 'vidiq-api', IPHONE),
    ] },
  });
  t.after(h.close);
  const { status, body } = await h.get('/api/account');
  assert.equal(status, 200);
  const seen = '2026-12-18T11:00:00Z';
  assert.deepEqual(body, { email: 'ann@example.com', name: 'Ann Example', phone: null, devices: [
    { id: 's1', name: 'Connected app', current: true, lastSeenAt: seen, ip: null }, // vidIQ shows no address for apps
    { id: 's2', name: 'Chrome on Windows', current: false, lastSeenAt: seen, ip: '203.0.113.7' },
    { id: 's3', name: 'Connected app', current: false, lastSeenAt: seen, ip: null },
    { id: 's4', name: 'Unknown device', current: false, lastSeenAt: seen, ip: '203.0.113.7' },
    { id: 's5', name: 'Edge on Windows', current: false, lastSeenAt: seen, ip: '203.0.113.7' },
    { id: 's6', name: 'Safari on iOS', current: false, lastSeenAt: seen, ip: '203.0.113.7' },
  ] });
});

const pref = (setting: boolean, name = 'Default') => ({ name, setting });
const PREFS = () => ({
  meta: { default: pref(true) }, trend_alert: { default: pref(true) }, achievements: { UC1: pref(true, 'Agent Desk'), default: pref(false) },
  promotions: { default: pref(true) }, new_user_messaging: { default: pref(true) }, feed_updates: { UC1: pref(true, 'Agent Desk'), default: pref(true) }, newsletter: { default: pref(true) },
});
const post = (h: Awaited<ReturnType<typeof setup>>['h'], path: string, body: unknown) =>
  h.raw(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('Email Preferences come in vidIQ\'s order, each channel before the default, without the kind vidIQ hides', async (t) => {
  const { h } = await setup({ '/account/email-preferences': PREFS() });
  t.after(h.close);
  const { body } = await h.get('/api/account/emails');
  assert.deepEqual(body.groups.map((g: any) => g.id), ['achievements', 'trend_alert', 'meta', 'promotions', 'new_user_messaging', 'newsletter']);
  assert.deepEqual(body.groups[0].items, [{ id: 'UC1', name: 'Agent Desk', on: true }, { id: 'default', name: 'Default', on: false }]);
});

test('saving changes only the named emails and sends vidIQ its whole list back, as its own page does', async (t) => {
  const { h, vidiq } = await setup({});
  t.after(h.close);
  let kept: any = PREFS();
  vidiq.state.web['/account/email-preferences'] = () => {
    const last = vidiq.state.webCalls.at(-1)!;
    if (last.method === 'POST') kept = last.body;
    return Response.json(kept);
  };
  const res = await post(h, '/api/account/emails', { changes: [{ group: 'newsletter', id: 'default', on: false }, { group: 'achievements', id: 'UC1', on: false }] });
  assert.equal(res.status, 200);
  const want: any = PREFS();
  want.newsletter.default.setting = false;
  want.achievements.UC1.setting = false;
  assert.deepEqual(vidiq.state.webCalls.filter((c) => c.method === 'POST').map((c) => c.body), [want]);
  assert.equal(JSON.parse(await res.text()).groups.at(-1).items[0].on, false);
});

test('a change that names no known email, or no on/off, is refused and nothing is saved', async (t) => {
  const { h, vidiq } = await setup({ '/account/email-preferences': PREFS() });
  t.after(h.close);
  const bad = [{ group: 'nope', id: 'default', on: true }, { group: 'newsletter', id: 'UC9', on: true }, { group: '__proto__', id: 'toString', on: true }, { group: 'newsletter', id: 'default', on: 'yes' }];
  for (const change of bad) assert.equal((await post(h, '/api/account/emails', { changes: [change] })).status, 400, JSON.stringify(change));
  for (const changes of [undefined, 'x', [null]]) assert.equal((await post(h, '/api/account/emails', { changes })).status, 400, String(changes));
  assert.ok(!vidiq.state.webCalls.some((c) => c.method === 'POST'));
});

test('Recent Activity lists what asked vidIQ and what it cost, 20 at a time', async (t) => {
  const event = (featureName: string, debitAmount: number, createdAt = '2026-12-18T11:00:00.5Z') => ({ eventId: featureName + debitAmount, featureName, createdAt, debitAmount, creditCost: debitAmount, deletedAt: null });
  const { h, vidiq } = await setup({ '/quota/events': (url: URL) => Response.json(url.searchParams.get('cursor')
    ? { data: [event('mcp-user-channels', 0)], nextCursor: null }
    : { data: [event('mcp-trending-videos-v2', 5), event('mcp-credits-balance-v2', 0)], nextCursor: '2026-12-18T11:00:00.5Z' }) });
  t.after(h.close);
  const first = (await h.get('/api/vidiq/activity')).body;
  assert.deepEqual(first, { events: [
    { id: 'mcp-trending-videos-v25', tool: 'trending videos', at: '2026-12-18T11:00:00.5Z', credits: 5 },
    { id: 'mcp-credits-balance-v20', tool: 'credits balance', at: '2026-12-18T11:00:00.5Z', credits: 0 },
  ], next: '2026-12-18T11:00:00.5Z' });
  const second = (await h.get('/api/vidiq/activity?cursor=' + encodeURIComponent(first.next))).body;
  assert.deepEqual([second.events[0].tool, second.next], ['user channels', null]);
  assert.deepEqual(vidiq.state.webCalls.map((c) => c.url), ['/quota/events?client=mcp', '/quota/events?client=mcp&cursor=2026-12-18T11%3A00%3A00.5Z']);
});

test('Account Settings says to connect vidIQ when it is not connected', async (t) => {
  const { h, vidiq } = await setup({}, false);
  t.after(h.close);
  for (const path of ['/api/account', '/api/account/emails', '/api/vidiq/activity']) {
    const { status, body } = await h.get(path);
    assert.deepEqual([status, body.error], [400, 'Connect vidIQ in Settings first.'], path);
  }
  assert.equal(vidiq.state.webCalls.length, 0);
});
