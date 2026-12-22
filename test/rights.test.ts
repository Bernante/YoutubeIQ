import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp } from './harness.ts';
import { AUTH_ENV, fakeGoogle, sessionCookie, signIn as googleSignIn } from './fake-google.ts';
import { fakeChannel, fakeYouTube } from './fake-youtube.ts';

const nate = fakeChannel(1, '@nateherk', 'Nate Herk | AI Automation');
const mine = fakeChannel(2, '@AgentDesk', 'Agent Desk');

/** An app on a public address with fake Google and fake YouTube; `signIn(email)` returns that account's session cookie. */
async function teamApp() {
  const who = { email: '' };
  const google = fakeGoogle(who);
  const youtube = fakeYouTube([nate, mine]);
  const h = await startTestApp({ env: AUTH_ENV, fixtures: (url, init) => google(url) ?? youtube(url, init) });
  async function signIn(email: string) {
    who.email = email;
    return sessionCookie(await googleSignIn(h))!;
  }
  /** A JSON request as the given session. */
  async function as(cookie: string, method: string, path: string, body?: unknown) {
    const res = await h.raw(path, {
      method,
      headers: { cookie, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: text && res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text };
  }
  return { h, signIn, as };
}

test('only the owner can add a competitor; a member is told so and no quota is spent', async (t) => {
  const { h, signIn, as } = await teamApp();
  t.after(h.close);
  const member = await signIn('member@gmail.com');
  const owner = await signIn('owner@gmail.com');

  const refused = await as(member, 'POST', '/api/channels', { input: '@nateherk' });
  assert.equal(refused.status, 403);
  assert.match(refused.body.error, /only the owner can do this/i);
  assert.equal((await as(member, 'GET', '/api/quota')).body.used, 0);
  assert.deepEqual((await as(member, 'GET', '/api/channels')).body.channels, []);

  const added = await as(owner, 'POST', '/api/channels', { input: '@nateherk' });
  assert.equal(added.status, 201);
});

test('only the owner can bulk-add or remove competitors; a member changes nothing', async (t) => {
  const { h, signIn, as } = await teamApp();
  t.after(h.close);
  const member = await signIn('member@gmail.com');
  const owner = await signIn('owner@gmail.com');
  assert.equal((await as(owner, 'POST', '/api/channels', { input: '@nateherk' })).status, 201);

  const bulk = await as(member, 'POST', '/api/channels/bulk', { text: '@agentdesk' });
  assert.equal(bulk.status, 403);
  assert.match(bulk.body.error, /only the owner can do this/i);
  const remove = await as(member, 'DELETE', `/api/channels/${nate.id}`);
  assert.equal(remove.status, 403);
  assert.match(remove.body.error, /only the owner can do this/i);
  assert.deepEqual((await as(member, 'GET', '/api/channels')).body.channels.map((c: any) => c.id), [nate.id]);

  assert.equal((await as(owner, 'POST', '/api/channels/bulk', { text: '@agentdesk' })).status, 200);
  assert.equal((await as(owner, 'DELETE', `/api/channels/${nate.id}`)).status, 204);
  assert.deepEqual((await as(owner, 'GET', '/api/channels')).body.channels.map((c: any) => c.id), [mine.id]);
});

test('a member sees every page the owner sees', async (t) => {
  const { h, signIn, as } = await teamApp();
  t.after(h.close);
  const member = await signIn('member@gmail.com');
  const owner = await signIn('owner@gmail.com');
  await as(owner, 'POST', '/api/channels', { input: '@nateherk' });

  for (const path of ['/api/me', '/api/quota', '/api/channels', '/api/competitors', '/api/videos', '/api/outliers', '/api/jobs', `/api/channels/${nate.id}/tags.csv`]) {
    const asMember = await as(member, 'GET', path);
    const asOwner = await as(owner, 'GET', path);
    assert.equal(asMember.status, 200, path);
    if (path !== '/api/me') assert.deepEqual(asMember.body, asOwner.body, path);
  }
  // A single video: no videos are tracked here, so both get the same "not found", not a refusal.
  assert.equal((await as(member, 'GET', '/api/videos/abc123')).status, 404);
  assert.deepEqual((await as(member, 'GET', '/api/me')).body, { email: 'member@gmail.com', role: 'member' });
});

test('members may search keywords, and owner and members share one count of 100 a day', async (t) => {
  const who = { email: '' };
  const google = fakeGoogle(who);
  const youtube = fakeYouTube([nate, mine]);
  const h = await startTestApp({
    env: AUTH_ENV,
    fixtures: (url, init) => google(url) ?? (url.pathname === '/youtube/v3/search' ? { pageInfo: { totalResults: 0 }, items: [] } : youtube(url, init)),
  });
  t.after(h.close);
  const signInAs = async (email: string) => { who.email = email; return sessionCookie(await googleSignIn(h))!; };
  const owner = await signInAs('owner@gmail.com');
  const member = await signInAs('member@gmail.com');
  const search = async (cookie: string, q: string) => JSON.parse(await (await h.raw('/api/keywords?q=' + q, { headers: { cookie } })).text());

  assert.equal((await search(owner, 'one')).searchesLeft, 99);
  assert.equal((await search(member, 'two')).searchesLeft, 98);
});

test('only the owner can connect or disconnect the channel; members can read top search terms', async (t) => {
  const { h, signIn, as } = await teamApp();
  t.after(h.close);
  const member = await signIn('member@gmail.com');
  for (const [method, path] of [['GET', '/api/analytics/connect'], ['GET', '/api/analytics/callback'], ['DELETE', '/api/analytics/connection'], ['POST', '/api/vidiq/connect-channel']]) {
    const res = await as(member, method, path, method === 'POST' ? {} : undefined);
    assert.equal(res.status, 403, `${method} ${path}`);
  }
  assert.deepEqual((await as(member, 'GET', '/api/keywords/top-search-terms')).body, { connected: false });
});

test('a member sees the niche keywords but only the owner can change them', async (t) => {
  const { h, signIn, as } = await teamApp();
  t.after(h.close);
  const member = await signIn('member@gmail.com');
  const owner = await signIn('owner@gmail.com');
  const path = '/api/settings/niche-keywords';
  const before = (await as(member, 'GET', path)).body;
  assert.equal((await as(member, 'POST', path, { keywords: ['cats'] })).status, 403);
  assert.deepEqual((await as(member, 'GET', path)).body, before);
  assert.equal((await as(owner, 'POST', path, { keywords: ['cats'] })).status, 200);
});

test('only the owner sets the For you topics or starts its run; a member sees the list', async (t) => {
  const { h, signIn, as } = await teamApp();
  t.after(h.close);
  const member = await signIn('member@gmail.com');
  assert.equal((await as(member, 'POST', '/api/settings/topics', { topics: ['n8n'] })).status, 403);
  assert.equal((await as(member, 'POST', '/api/keywords/for-you/run', {})).status, 403);
  assert.equal((await as(member, 'GET', '/api/keywords/for-you')).status, 200);
});

test('only the owner can connect or disconnect vidIQ; members see whether it is connected', async (t) => {
  const { h, signIn, as } = await teamApp();
  t.after(h.close);
  const member = await signIn('member@gmail.com');
  for (const [method, path] of [['GET', '/api/vidiq/connect'], ['GET', '/api/vidiq/callback'], ['DELETE', '/api/vidiq/connection']]) {
    assert.equal((await as(member, method, path)).status, 403, `${method} ${path}`);
  }
  assert.deepEqual((await as(member, 'GET', '/api/vidiq')).body, { connected: false });
});

test('a member cannot see or change the owner\'s vidIQ account: its sign-ins, addresses and emails', async (t) => {
  const { h, signIn, as } = await teamApp();
  t.after(h.close);
  const member = await signIn('member@gmail.com');
  for (const [method, path] of [['GET', '/api/account'], ['GET', '/api/account/emails'], ['POST', '/api/account/emails']]) {
    assert.equal((await as(member, method, path, method === 'POST' ? { changes: [] } : undefined)).status, 403, `${method} ${path}`);
  }
});
