import { createHash } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appClient } from './mcp-client.ts';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startTestApp, tempDir, type FetchCall, SHOWN } from './harness.ts';
import { AUTH_ENV, sessionCookie } from './fake-google.ts';

/** Sign-in settings plus email sending (Resend), so the email + password form is on. */
const EMAIL_ENV = { ...AUTH_ENV, RESEND_API_KEY: 'test-resend-key', EMAIL_FROM: 'youtubeIQ <signin@yiq.example>' };
const RESEND = 'https://api.resend.com/emails';
const fakeResend = (url: URL) => (url.href === RESEND ? { id: 'email-1' } : undefined);

type TestApp = Awaited<ReturnType<typeof startTestApp>>;

const post = (h: TestApp, path: string, body: unknown, headers: Record<string, string> = {}) =>
  h.raw(path, { method: 'POST', headers: { 'content-type': 'application/json', host: '127.0.0.1', ...headers }, body: JSON.stringify(body) });
const errorOf = async (res: { text: () => Promise<string> }) => JSON.parse(await res.text()).error as string;

/** The emails youtubeIQ asked Resend to send, newest last. */
const emails = (calls: FetchCall[]) => calls.filter((c) => c.url === RESEND).map((c) => ({
  ...JSON.parse(String(c.init?.body)) as { from: string; to: string[]; subject: string; html: string },
  auth: new Headers(c.init?.headers).get('authorization'),
}));
/** The one https://yiq.example link in an email, as a path. */
const linkIn = (html: string) => new URL(html.match(/href="(https:\/\/yiq\.example\/[^"]+)"/)![1].replaceAll('&amp;', '&')).pathname
  + new URL(html.match(/href="(https:\/\/yiq\.example\/[^"]+)"/)![1].replaceAll('&amp;', '&')).search;

/** The cookie sign-up leaves in the browser, so its confirmation link works there. */
const signUpCookie = (res: { setCookies: string[] }) => res.setCookies.find((c) => c.startsWith('yiq_signup='))!.split(';')[0];

async function confirmedAccount(h: TestApp, email = 'member@gmail.com', password = 'correct horse') {
  const signup = await post(h, '/auth/signup', { email, password });
  assert.equal(signup.status, 200);
  const confirm = await h.raw(linkIn(emails(h.calls).at(-1)!.html), { headers: { cookie: signUpCookie(signup) } });
  assert.equal(confirm.status, 302);
  return sessionCookie(confirm)!;
}

test('the sign-in page has the email form when email is set up; without email settings, no dead form', async (t) => {
  const webRoot = tempDir('yiq-web-');
  writeFileSync(join(webRoot, 'index.html'), '<!doctype html><title>app</title>');
  const h = await startTestApp({ env: EMAIL_ENV, webRoot });
  t.after(h.close);
  const html = await (await h.raw('/')).text();
  assert.match(html, />OR</);
  assert.match(html, /placeholder="Enter your email"/);
  assert.match(html, /placeholder="Create a password"/);
  assert.match(html, /Create account/);
  assert.match(html, /Already have an account\? Log in/);
  assert.match(html, /aria-label="Show password"/);
  assert.match(html, /href="\/auth\/forgot-password"/);

  const plain = await startTestApp({ env: AUTH_ENV, webRoot });
  t.after(plain.close);
  const noEmail = await (await plain.raw('/')).text();
  assert.doesNotMatch(noEmail, /Enter your email/);
  assert.match(noEmail, /Continue with Google/);
});

test('sign-up: an allowed email gets a confirmation email; the link confirms it and signs in; then email + password logs in', async (t) => {
  const h = await startTestApp({ env: EMAIL_ENV, fixtures: fakeResend });
  t.after(h.close);

  const signup = await post(h, '/auth/signup', { email: ' Member@Gmail.com ', password: 'correct horse' });
  assert.equal(signup.status, 200);
  assert.equal(sessionCookie(signup), undefined, 'no session before the email is confirmed');
  const [mail] = emails(h.calls);
  assert.deepEqual(mail.to, ['member@gmail.com']);
  assert.equal(mail.from, 'youtubeIQ <signin@yiq.example>');
  assert.equal(mail.auth, 'Bearer test-resend-key');
  assert.match(mail.html, /https:\/\/yiq\.example\/auth\/confirm-email\?token=/);

  const early = await post(h, '/auth/password-login', { email: 'member@gmail.com', password: 'correct horse' });
  assert.equal(early.status, 403);
  assert.equal(await errorOf(early), 'Please click the link in the email to verify your email address.');

  const confirm = await h.raw(linkIn(mail.html), { headers: { cookie: signUpCookie(signup) } });
  assert.equal(confirm.status, 302);
  assert.equal(confirm.headers.get('location'), '/');
  const cookie = sessionCookie(confirm)!;
  assert.deepEqual(JSON.parse(await (await h.raw('/api/me', { headers: { cookie } })).text()), { email: 'member@gmail.com', role: 'member', channel: SHOWN });

  assert.equal((await h.raw(linkIn(mail.html))).status, 400, 'a confirmation link works once');

  const login = await post(h, '/auth/password-login', { email: 'MEMBER@gmail.com', password: 'correct horse' });
  assert.equal(login.status, 200);
  const loginCookie = sessionCookie(login)!;
  assert.match(login.setCookies.find((c) => c.startsWith('yiq_session='))!, /HttpOnly; Secure; SameSite=Lax/);
  assert.equal((await h.raw('/api/channels', { headers: { cookie: loginCookie } })).status, 200);
});

test('sign-up is refused for emails not on the list, bad emails, short passwords and existing accounts', async (t) => {
  const h = await startTestApp({ env: EMAIL_ENV, fixtures: fakeResend });
  t.after(h.close);

  const stranger = await post(h, '/auth/signup', { email: 'stranger@gmail.com', password: 'correct horse' });
  assert.equal(stranger.status, 403);
  assert.match(await errorOf(stranger), /stranger@gmail\.com has no access/);

  const bad = await post(h, '/auth/signup', { email: 'a', password: 'correct horse' });
  assert.equal(bad.status, 400);
  assert.equal(await errorOf(bad), 'Enter a valid email address.');

  const short = await post(h, '/auth/signup', { email: 'member@gmail.com', password: 'short' });
  assert.equal(short.status, 400);
  assert.match(await errorOf(short), /at least 8 characters/);
  assert.equal(emails(h.calls).length, 0);

  await confirmedAccount(h);
  const again = await post(h, '/auth/signup', { email: 'member@gmail.com', password: 'another one' });
  assert.equal(again.status, 409);
  assert.match(await errorOf(again), /already exists/);
});

test('wrong passwords say "Incorrect credentials"; 5 in a row lock the account for 15 minutes', async (t) => {
  const h = await startTestApp({ env: EMAIL_ENV, fixtures: fakeResend });
  t.after(h.close);
  await confirmedAccount(h);

  const nobody = await post(h, '/auth/password-login', { email: 'second@gmail.com', password: 'whatever1' });
  assert.equal(nobody.status, 401);
  assert.equal(await errorOf(nobody), 'Incorrect credentials. Try Google sign in instead.');

  for (let i = 0; i < 5; i++) assert.equal((await post(h, '/auth/password-login', { email: 'member@gmail.com', password: 'wrong pass' })).status, 401);
  const locked = await post(h, '/auth/password-login', { email: 'member@gmail.com', password: 'correct horse' });
  assert.equal(locked.status, 429);
  assert.equal(await errorOf(locked), 'Too many failed attempts, please try again later.');

  h.clock.advance(15 * 60_000);
  assert.equal((await post(h, '/auth/password-login', { email: 'member@gmail.com', password: 'correct horse' })).status, 200);
});

test('forgot password: a reset link for an existing account sets a new password and ends the old sessions; unknown emails get the same answer', async (t) => {
  const h = await startTestApp({ env: EMAIL_ENV, fixtures: fakeResend });
  t.after(h.close);
  const oldCookie = await confirmedAccount(h);
  const app = appClient(h, { cookie: oldCookie }), { access } = await app.connect();
  assert.equal((await app.rpc(access, 'ping')).status, 200);
  const verifier = 'v'.repeat(43), json = { 'content-type': 'application/json' };
  const { code } = JSON.parse(await (await h.raw('/api/extension/connect', { method: 'POST', headers: { ...json, cookie: oldCookie }, body: JSON.stringify({ challenge: createHash('sha256').update(verifier).digest('base64url') }) })).text());
  const { key } = JSON.parse(await (await h.raw('/api/extension/key', { method: 'POST', headers: json, body: JSON.stringify({ code, verifier }) })).text());
  const extension = async () => (await h.raw('/api/extension/me', { headers: { authorization: `Bearer ${key}` } })).status;
  assert.equal(await extension(), 200);
  const sent = emails(h.calls).length;

  const unknown = await post(h, '/auth/forgot-password', { email: 'second@gmail.com' });
  assert.equal(unknown.status, 200);
  assert.equal(emails(h.calls).length, sent, 'no account, no email');

  assert.equal((await post(h, '/auth/forgot-password', { email: 'Member@gmail.com' })).status, 200);
  const mail = emails(h.calls).at(-1)!;
  assert.match(mail.html, /https:\/\/yiq\.example\/auth\/reset-password\?token=/);

  const page = await h.raw(linkIn(mail.html));
  assert.equal(page.status, 200);
  assert.match(await page.text(), /type="password"/);

  const token = new URLSearchParams(linkIn(mail.html).split('?')[1]).get('token');
  const reset = await post(h, '/auth/reset-password', { token, password: 'brand new pass' });
  assert.equal(reset.status, 200);
  assert.ok(sessionCookie(reset));
  assert.equal((await h.raw('/api/channels', { headers: { cookie: oldCookie } })).status, 401, 'old sessions end');
  assert.equal((await app.rpc(access, 'ping')).status, 401, 'and what apps could read');
  assert.equal(await extension(), 401, 'and the Chrome extension');
  assert.equal((await post(h, '/auth/password-login', { email: 'member@gmail.com', password: 'correct horse' })).status, 401);
  assert.equal((await post(h, '/auth/password-login', { email: 'member@gmail.com', password: 'brand new pass' })).status, 200);
  assert.equal((await post(h, '/auth/reset-password', { token, password: 'third pass!' })).status, 400, 'a reset link works once');

  h.clock.advance(1);
  await post(h, '/auth/forgot-password', { email: 'member@gmail.com' });
  const late = new URLSearchParams(linkIn(emails(h.calls).at(-1)!.html).split('?')[1]).get('token');
  h.clock.advance(61 * 60_000);
  assert.equal((await post(h, '/auth/reset-password', { token: late, password: 'too late pass' })).status, 400, 'reset links last 1 hour');
});

test('email sign-in routes refuse non-JSON posts (no cross-site forms) and are off without email settings', async (t) => {
  const h = await startTestApp({ env: EMAIL_ENV, fixtures: fakeResend });
  t.after(h.close);
  const form = await h.raw('/auth/password-login', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', host: '127.0.0.1' }, body: 'email=a&password=b' });
  assert.equal(form.status, 415);

  const plain = await startTestApp({ env: AUTH_ENV });
  t.after(plain.close);
  assert.equal((await post(plain, '/auth/signup', { email: 'member@gmail.com', password: 'correct horse' })).status, 404);
});

test('someone else signing up with my email never gets my account: in another browser the link asks for a new password', async (t) => {
  const h = await startTestApp({ env: EMAIL_ENV, fixtures: fakeResend });
  t.after(h.close);
  assert.equal((await post(h, '/auth/signup', { email: 'owner@gmail.com', password: 'attacker pass' })).status, 200);
  const link = linkIn(emails(h.calls).at(-1)!.html);

  for (let i = 0; i < 2; i++) { // opening it (a mail scanner does too) neither confirms nor uses it up
    const page = await h.raw(link);
    assert.equal(page.status, 200);
    assert.equal(sessionCookie(page), undefined);
    assert.match(await page.text(), /Set a new password/);
  }
  assert.equal((await post(h, '/auth/password-login', { email: 'owner@gmail.com', password: 'attacker pass' })).status, 403);

  const token = new URLSearchParams(link.split('?')[1]).get('token');
  assert.ok(sessionCookie(await post(h, '/auth/reset-password', { token, password: 'my own pass' })));
  assert.equal((await post(h, '/auth/password-login', { email: 'owner@gmail.com', password: 'attacker pass' })).status, 401);
  assert.equal((await post(h, '/auth/password-login', { email: 'owner@gmail.com', password: 'my own pass' })).status, 200);
});

test('guessing many passwords at the same time is still stopped after 5', async (t) => {
  const h = await startTestApp({ env: EMAIL_ENV, fixtures: fakeResend });
  t.after(h.close);
  await confirmedAccount(h);
  const answers = await Promise.all(Array.from({ length: 12 }, (_, i) => post(h, '/auth/password-login', { email: 'member@gmail.com', password: `guess number ${i}` })));
  assert.equal(answers.filter((a) => a.status === 401).length, 5);
  assert.equal(answers.filter((a) => a.status === 429).length, 7);
});

test('one address gets at most one email a minute', async (t) => {
  const h = await startTestApp({ env: EMAIL_ENV, fixtures: fakeResend });
  t.after(h.close);
  const body = { email: 'member@gmail.com', password: 'correct horse' };
  assert.equal((await post(h, '/auth/signup', body)).status, 200);
  assert.equal((await post(h, '/auth/signup', body)).status, 429);
  assert.equal(emails(h.calls).length, 1);
  h.clock.advance(60_000);
  assert.equal((await post(h, '/auth/signup', body)).status, 200);
  h.clock.advance(60_000);
  for (let i = 0; i < 2; i++) assert.equal((await post(h, '/auth/forgot-password', { email: 'member@gmail.com' })).status, 200);
  assert.equal(emails(h.calls).length, 3);
});

test('without a sign-in only the font files are public, not the app behind a /fonts/ path', async (t) => {
  const webRoot = tempDir('yiq-web-');
  mkdirSync(join(webRoot, 'fonts'));
  writeFileSync(join(webRoot, 'fonts', 'Inter-wght.ttf'), 'font');
  writeFileSync(join(webRoot, 'app.js'), 'console.log(1)');
  const h = await startTestApp({ env: EMAIL_ENV, webRoot });
  t.after(h.close);
  assert.equal((await h.raw('/fonts/Inter-wght.ttf')).status, 200);
  assert.equal((await h.raw('/fonts/..%2fapp.js')).status, 401);
});
