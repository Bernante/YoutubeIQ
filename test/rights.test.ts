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
  const h = await startTestApp({ env: AUTH_ENV, mine, fixtures: (url, init) => google(url) ?? youtube(url, init) });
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

test('two accounts with the same channel see the same', async (t) => {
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
  assert.deepEqual((await as(member, 'GET', '/api/me')).body, { email: 'member@gmail.com', role: 'member', channel: { id: mine.id, title: '@AgentDesk', handle: '@AgentDesk', thumbnail: null } });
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

test("the owner sees who has access; a member doesn't get the other people's email addresses", async (t) => {
  const { h, signIn, as } = await teamApp();
  t.after(h.close);
  const member = await signIn('member@gmail.com');
  const owner = await signIn('owner@gmail.com');
  assert.equal((await as(member, 'GET', '/api/team')).status, 403);
  assert.deepEqual((await as(owner, 'GET', '/api/team')).body, { owners: ['owner@gmail.com'], members: ['member@gmail.com', 'second@gmail.com'] });
});
