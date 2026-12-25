import { test } from 'node:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.ts';
import { ConfigError } from '../server/config.ts';
import { startTestApp, tempDir, type FetchCall, SHOWN } from './harness.ts';
import { AUTH_ENV, fakeGoogle, sessionCookie, signIn } from './fake-google.ts';


test('on a public address, data requests without a sign-in are refused', async (t) => {
  const h = await startTestApp({ env: AUTH_ENV });
  t.after(h.close);
  const res = await h.raw('/api/channels');
  assert.equal(res.status, 401);
  assert.match(JSON.parse(await res.text()).error, /sign in/i);
});

test('sign-in sends the visitor to Google with our client, return address, basic scopes and a one-time state', async (t) => {
  const h = await startTestApp({ env: AUTH_ENV });
  t.after(h.close);
  const res = await h.raw('/auth/login');
  assert.equal(res.status, 302);
  const to = new URL(res.headers.get('location')!);
  assert.equal(to.origin + to.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(to.searchParams.get('client_id'), 'test-client-id');
  assert.equal(to.searchParams.get('redirect_uri'), 'https://yiq.example/auth/callback');
  assert.equal(to.searchParams.get('response_type'), 'code');
  assert.equal(to.searchParams.get('scope'), 'openid email profile');
  const state = to.searchParams.get('state')!;
  assert.ok(state.length >= 32);
  const cookie = res.setCookies.find((c) => c.startsWith('yiq_state='))!;
  assert.ok(cookie.startsWith(`yiq_state=${state};`));
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /SameSite=Lax/);
});

test('an allowed Google account gets a session cookie and sees the data; /api/me says who and which role', async (t) => {
  const who = { email: 'member@gmail.com' };
  const h = await startTestApp({ env: AUTH_ENV, fixtures: fakeGoogle(who) });
  t.after(h.close);

  const back = await signIn(h);
  assert.equal(back.status, 302);
  assert.equal(back.headers.get('location'), '/');
  const cookie = sessionCookie(back)!;
  assert.ok(cookie);
  const full = back.setCookies.find((c) => c.startsWith('yiq_session='))!;
  assert.match(full, /HttpOnly/); assert.match(full, /Secure/); assert.match(full, /SameSite=Lax/); assert.match(full, /Max-Age=2592000/);

  const tokenCall = h.calls.find((c: FetchCall) => c.url === 'https://oauth2.googleapis.com/token')!;
  const form = new URLSearchParams(String(tokenCall.init?.body));
  assert.equal(form.get('code'), 'test-code');
  assert.equal(form.get('client_id'), 'test-client-id');
  assert.equal(form.get('client_secret'), 'test-client-secret');
  assert.equal(form.get('redirect_uri'), 'https://yiq.example/auth/callback');
  assert.equal(form.get('grant_type'), 'authorization_code');

  assert.equal((await h.raw('/api/channels', { headers: { cookie } })).status, 200);
  const me = await h.raw('/api/me', { headers: { cookie } });
  assert.deepEqual(JSON.parse(await me.text()), { email: 'member@gmail.com', role: 'member', channel: SHOWN });

  who.email = 'Owner@Gmail.com';
  const ownerCookie = sessionCookie(await signIn(h))!;
  const ownerMe = await h.raw('/api/me', { headers: { cookie: ownerCookie } });
  assert.deepEqual(JSON.parse(await ownerMe.text()), { email: 'owner@gmail.com', role: 'owner', channel: SHOWN });
});

test('OWNER_EMAIL can list several owners: each one signs in as owner', async (t) => {
  const who = { email: 'second-owner@gmail.com' };
  const h = await startTestApp({ env: { ...AUTH_ENV, OWNER_EMAIL: 'owner@gmail.com, Second-Owner@gmail.com' }, fixtures: fakeGoogle(who) });
  t.after(h.close);
  for (const email of ['second-owner@gmail.com', 'owner@gmail.com']) {
    who.email = email;
    const cookie = sessionCookie(await signIn(h))!;
    assert.deepEqual(JSON.parse(await (await h.raw('/api/me', { headers: { cookie } })).text()), { email, role: 'owner', channel: SHOWN });
  }
});

test('accounts not on the list, unverified emails and mismatched sign-ins get no session', async (t) => {
  const who: { email: string; verified?: boolean } = { email: 'stranger@gmail.com' };
  const h = await startTestApp({ env: AUTH_ENV, fixtures: fakeGoogle(who) });
  t.after(h.close);

  const stranger = await signIn(h);
  assert.equal(stranger.status, 403);
  assert.match(await stranger.text(), /stranger@gmail\.com has no access/);
  assert.equal(sessionCookie(stranger), undefined);

  who.email = 'member@gmail.com'; who.verified = false;
  const unverified = await signIn(h);
  assert.equal(unverified.status, 403);
  assert.equal(sessionCookie(unverified), undefined);

  who.verified = true;
  const wrongState = await signIn(h, { state: 'x'.repeat(43) });
  assert.equal(wrongState.status, 400);
  assert.equal(sessionCookie(wrongState), undefined);

  const noStateCookie = await h.raw('/auth/callback?code=test-code&state=abc');
  assert.equal(noStateCookie.status, 400);
  assert.equal(h.calls.filter((c) => c.url === 'https://oauth2.googleapis.com/token').length, 2, 'Google is not asked when the state does not match');
});

test('a session lasts 30 days from the last visit, and the browser cookie is renewed with it', async (t) => {
  const h = await startTestApp({ env: AUTH_ENV, fixtures: fakeGoogle({ email: 'member@gmail.com' }), now: '2026-12-18T12:00:00Z' });
  t.after(h.close);
  const cookie = sessionCookie(await signIn(h))!;
  const DAY = 86_400_000;

  h.clock.advance(DAY / 2); // the session is extended at most once a day
  const early = await h.raw('/api/channels', { headers: { cookie } });
  assert.equal(early.status, 200);
  assert.equal(early.setCookies.find((c) => c.startsWith('yiq_session=')), undefined);

  h.clock.advance(20 * DAY);
  const visit = await h.raw('/api/channels', { headers: { cookie } });
  assert.equal(visit.status, 200);
  assert.match(visit.setCookies.find((c) => c.startsWith('yiq_session='))!, /Max-Age=2592000/);

  h.clock.advance(20 * DAY); // day 40: past the first 30 days, within 30 of the last visit
  assert.equal((await h.raw('/api/channels', { headers: { cookie } })).status, 200);

  h.clock.advance(31 * DAY); // no visit for 31 days
  assert.equal((await h.raw('/api/channels', { headers: { cookie } })).status, 401);
});

test('taking an email off ALLOWED_EMAILS ends that person\'s access at their next request', async (t) => {
  const dir = tempDir('yiq-auth-');
  const dataDir = join(dir, 'pglite');

  const before = await startTestApp({ env: AUTH_ENV, dataDir, fixtures: fakeGoogle({ email: 'second@gmail.com' }) });
  const cookie = sessionCookie(await signIn(before))!;
  assert.equal((await before.raw('/api/channels', { headers: { cookie } })).status, 200);
  await before.close();

  // The owner edits .env and the server restarts with the shorter list; the stored session is still there.
  const after = await startTestApp({ env: { ...AUTH_ENV, ALLOWED_EMAILS: 'member@gmail.com' }, dataDir });
  t.after(after.close);
  assert.equal((await after.raw('/api/channels', { headers: { cookie } })).status, 401);
});

test('signing out ends the session and clears the cookie', async (t) => {
  const h = await startTestApp({ env: AUTH_ENV, fixtures: fakeGoogle({ email: 'member@gmail.com' }) });
  t.after(h.close);
  const cookie = sessionCookie(await signIn(h))!;

  const out = await h.raw('/api/logout', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: '{}' });
  assert.equal(out.status, 204);
  assert.match(out.setCookies.find((c) => c.startsWith('yiq_session='))!, /Max-Age=0/);
  assert.equal((await h.raw('/api/channels', { headers: { cookie } })).status, 401);
});

test('a visitor who is not signed in gets the sign-in page instead of the app, and no app files', async (t) => {
  const webRoot = tempDir('yiq-web-');
  writeFileSync(join(webRoot, 'index.html'), '<!doctype html><title>youtubeIQ app</title>');
  writeFileSync(join(webRoot, 'app.js'), 'console.log(1)');
  const h = await startTestApp({ env: AUTH_ENV, webRoot, fixtures: fakeGoogle({ email: 'member@gmail.com' }) });
  t.after(h.close);

  const page = await h.raw('/');
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /href="\/auth\/login"/);
  assert.doesNotMatch(html, /youtubeIQ app/);
  assert.equal((await h.raw('/app.js')).status, 401);

  const cookie = sessionCookie(await signIn(h))!;
  assert.match(await (await h.raw('/', { headers: { cookie } })).text(), /youtubeIQ app/);
  assert.equal((await h.raw('/app.js', { headers: { cookie } })).status, 200);
});

for (const key of ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'OWNER_EMAIL']) {
  test(`on a public address the app refuses to start without ${key}`, () => {
    assert.throws(() => createApp({ env: { ...AUTH_ENV, [key]: ' ' }, now: () => new Date(), fetch }),
      (err: Error) => err instanceof ConfigError && err.message.includes(key));
  });
}

test('on the laptop no Google settings are needed and the one person there is the owner', async (t) => {
  const h = await startTestApp();
  t.after(h.close);
  assert.deepEqual((await h.get('/api/me')).body, { email: null, role: 'owner', channel: SHOWN });
  assert.equal((await h.raw('/auth/login')).status, 404);
});

test('when Google fails, the visitor gets a page saying to try again, not raw error text', async (t) => {
  const h = await startTestApp({
    env: AUTH_ENV,
    fixtures: (url) => (url.href === 'https://oauth2.googleapis.com/token' ? new Response('boom', { status: 500 }) : undefined),
  });
  t.after(h.close);
  const back = await signIn(h);
  assert.equal(back.status, 502);
  assert.match(back.headers.get('content-type')!, /text\/html/);
  assert.match(await back.text(), /Try again/);
  assert.equal(sessionCookie(back), undefined);
});
