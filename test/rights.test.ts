import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, TEST_ENV } from './harness.ts';
import { fakeChannel, fakeYouTube } from './fake-youtube.ts';

const AUTH_ENV = {
  ...TEST_ENV,
  PUBLIC_URL: 'https://yiq.example',
  GOOGLE_CLIENT_ID: 'test-client-id',
  GOOGLE_CLIENT_SECRET: 'test-client-secret',
  ALLOWED_EMAILS: 'member@gmail.com',
  OWNER_EMAIL: 'owner@gmail.com',
};

const nate = fakeChannel(1, '@nateherk', 'Nate Herk | AI Automation');
const mine = fakeChannel(2, '@AgentDesk', 'Agent Desk');

/** An app on a public address, with fake Google (says whoever `who.email` is) and fake YouTube. */
async function teamApp() {
  const who = { email: '' };
  const youtube = fakeYouTube([nate, mine]);
  const h = await startTestApp({
    env: AUTH_ENV,
    fixtures: (url, init) => {
      if (url.href === 'https://oauth2.googleapis.com/token') return { access_token: 'test-access-token' };
      if (url.href === 'https://openidconnect.googleapis.com/v1/userinfo') return { email: who.email, email_verified: true };
      return youtube(url, init);
    },
  });
  /** Signs `email` in through the Google round trip and returns its session cookie. */
  async function signIn(email: string) {
    who.email = email;
    const login = await h.raw('/auth/login');
    const state = new URL(login.headers.get('location')!).searchParams.get('state')!;
    const stateCookie = login.setCookies.find((c) => c.startsWith('yiq_state='))!.split(';')[0];
    const back = await h.raw(`/auth/callback?code=test-code&state=${state}`, { headers: { cookie: stateCookie } });
    return back.setCookies.find((c) => c.startsWith('yiq_session='))!.split(';')[0];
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

  for (const path of ['/api/me', '/api/quota', '/api/channels', '/api/channels/growth', '/api/videos', '/api/outliers', '/api/jobs', `/api/channels/${nate.id}/tags.csv`]) {
    const asMember = await as(member, 'GET', path);
    const asOwner = await as(owner, 'GET', path);
    assert.equal(asMember.status, 200, path);
    if (path !== '/api/me') assert.deepEqual(asMember.body, asOwner.body, path);
  }
  assert.deepEqual((await as(member, 'GET', '/api/me')).body, { email: 'member@gmail.com', role: 'member' });
});
