import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startTestApp, tempDir, SHOWN } from './harness.ts';
import { AUTH_ENV, sessionCookie } from './fake-google.ts';

/** Sign-in settings plus a Claude OAuth app (Claude Console > OAuth apps), so Continue with Claude is on. */
const CLAUDE_ENV = { ...AUTH_ENV, CLAUDE_CLIENT_ID: 'claude-client', CLAUDE_CLIENT_SECRET: 'claude-secret' };
const ISSUER = 'https://identity.anthropic.com/users';
const TOKEN = 'https://auth.claude.com/v1/oauth/token';
const JWKS = 'https://identity.anthropic.com/users/jwks.json';

const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');

/** An ES256 ID token signed by `key`, as auth.claude.com issues them. */
function idToken(key: KeyObject, claims: Record<string, unknown>, kid = 'k1') {
  const head = b64({ alg: 'ES256', kid, typ: 'JWT' }) + '.' + b64(claims);
  return head + '.' + sign('sha256', Buffer.from(head), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
}

/** Fake Claude: the token endpoint answers with an ID token built from `claims()` (read at each call). */
function fakeClaude(claims: () => Record<string, unknown>, opts: { signer?: KeyObject } = {}) {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'ES256', use: 'sig' };
  const tokenCalls: URLSearchParams[] = [];
  const responder = (url: URL, init?: RequestInit) => {
    if (url.href === JWKS) return { keys: [jwk] };
    if (url.href === TOKEN) {
      tokenCalls.push(new URLSearchParams(String(init?.body)));
      return { access_token: 'at', token_type: 'Bearer', expires_in: 3600, id_token: idToken(opts.signer ?? privateKey, claims()) };
    }
    return undefined;
  };
  return { responder, tokenCalls };
}

type TestApp = Awaited<ReturnType<typeof startTestApp>>;

/** Clicks Continue with Claude, then comes back from auth.claude.com with a code; returns the callback answer. */
async function claudeRoundTrip(h: TestApp, opts: { iss?: string; state?: string } = {}) {
  const start = await h.raw('/auth/claude');
  assert.equal(start.status, 302);
  const to = new URL(start.headers.get('location')!);
  const cookie = start.setCookies.find((c) => c.startsWith('yiq_claude='))!.split(';')[0];
  const back = new URLSearchParams({ code: 'claude-code', state: opts.state ?? to.searchParams.get('state')!, iss: opts.iss ?? ISSUER });
  return { to, back: await h.raw(`/auth/claude/callback?${back}`, { headers: { cookie } }) };
}

test('Continue with Claude: PKCE sign-in at auth.claude.com; an allowed, verified email gets a session', async (t) => {
  let nonce = '';
  const claude = fakeClaude(() => ({ iss: ISSUER, aud: 'claude-client', sub: 'pairwise-1', email: 'Member@Gmail.com', email_verified: true, nonce, exp: 1_900_000_000, iat: 1_800_000_000 }));
  const h = await startTestApp({ env: CLAUDE_ENV, fixtures: claude.responder });
  t.after(h.close);

  const start = await h.raw('/auth/claude');
  const to = new URL(start.headers.get('location')!);
  assert.equal(to.origin + to.pathname, 'https://auth.claude.com/oauth/authorize');
  assert.equal(to.searchParams.get('client_id'), 'claude-client');
  assert.equal(to.searchParams.get('redirect_uri'), 'https://yiq.example/auth/claude/callback');
  assert.equal(to.searchParams.get('response_type'), 'code');
  assert.equal(to.searchParams.get('scope'), 'openid email');
  assert.equal(to.searchParams.get('code_challenge_method'), 'S256');
  nonce = to.searchParams.get('nonce')!;
  assert.ok(nonce.length >= 32 && to.searchParams.get('state')!.length >= 32);
  const cookie = start.setCookies.find((c) => c.startsWith('yiq_claude='))!;
  assert.match(cookie, /HttpOnly; Secure; SameSite=Lax/);

  const back = await h.raw(`/auth/claude/callback?code=claude-code&state=${to.searchParams.get('state')}&iss=${encodeURIComponent(ISSUER)}`, { headers: { cookie: cookie.split(';')[0] } });
  assert.equal(back.status, 302);
  assert.equal(back.headers.get('location'), '/');
  const [form] = claude.tokenCalls;
  assert.equal(form.get('grant_type'), 'authorization_code');
  assert.equal(form.get('code'), 'claude-code');
  assert.equal(form.get('client_id'), 'claude-client');
  assert.equal(form.get('client_secret'), 'claude-secret');
  assert.equal(form.get('redirect_uri'), 'https://yiq.example/auth/claude/callback');
  assert.equal(createHash('sha256').update(form.get('code_verifier')!).digest('base64url'), to.searchParams.get('code_challenge'));
  const session = sessionCookie(back)!;
  assert.deepEqual(JSON.parse(await (await h.raw('/api/me', { headers: { cookie: session } })).text()), { email: 'member@gmail.com', role: 'member', channel: SHOWN });
});

test('Claude sign-in gives no session for strangers, unverified emails, wrong nonce, issuer, audience, signature or state', async (t) => {
  const claims: Record<string, unknown> = {};
  const claude = fakeClaude(() => claims);
  const h = await startTestApp({ env: CLAUDE_ENV, fixtures: claude.responder });
  t.after(h.close);
  const good = (nonce: string) => ({ iss: ISSUER, aud: 'claude-client', sub: 's', email: 'member@gmail.com', email_verified: true, nonce, exp: 1_900_000_000 });

  const cases: [string, (nonce: string) => Record<string, unknown>, number][] = [
    ['stranger', (n) => ({ ...good(n), email: 'stranger@gmail.com' }), 403],
    ['unverified', (n) => { const { email_verified: _, ...c } = good(n); return c; }, 403],
    ['wrong nonce', () => good('x'.repeat(43)), 502],
    ['wrong issuer', (n) => ({ ...good(n), iss: 'https://evil.example' }), 502],
    ['wrong audience', (n) => ({ ...good(n), aud: 'other-app' }), 502],
    ['expired', (n) => ({ ...good(n), exp: 1_700_000_000 }), 502],
  ];
  for (const [name, make, status] of cases) {
    const start = await h.raw('/auth/claude');
    const to = new URL(start.headers.get('location')!);
    Object.keys(claims).forEach((k) => delete claims[k]);
    Object.assign(claims, make(to.searchParams.get('nonce')!));
    const cookie = start.setCookies.find((c) => c.startsWith('yiq_claude='))!.split(';')[0];
    const back = await h.raw(`/auth/claude/callback?code=c&state=${to.searchParams.get('state')}&iss=${encodeURIComponent(ISSUER)}`, { headers: { cookie } });
    assert.equal(back.status, status, name);
    assert.equal(sessionCookie(back), undefined, name);
  }

  const { back: badState } = await claudeRoundTrip(h, { state: 'y'.repeat(43) });
  assert.equal(badState.status, 400);
  const { back: badIss } = await claudeRoundTrip(h, { iss: 'https://evil.example' });
  assert.equal(badIss.status, 400);
});

test('an ID token signed by another key is refused', async (t) => {
  const other = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey;
  let nonce = '';
  const claude = fakeClaude(() => ({ iss: ISSUER, aud: 'claude-client', sub: 's', email: 'member@gmail.com', email_verified: true, nonce, exp: 1_900_000_000 }), { signer: other });
  const h = await startTestApp({ env: CLAUDE_ENV, fixtures: claude.responder });
  t.after(h.close);
  const start = await h.raw('/auth/claude');
  const to = new URL(start.headers.get('location')!);
  nonce = to.searchParams.get('nonce')!;
  const cookie = start.setCookies.find((c) => c.startsWith('yiq_claude='))!.split(';')[0];
  const back = await h.raw(`/auth/claude/callback?code=c&state=${to.searchParams.get('state')}&iss=${encodeURIComponent(ISSUER)}`, { headers: { cookie } });
  assert.equal(back.status, 502);
  assert.equal(sessionCookie(back), undefined);
});

test('the Claude button shows only when the Claude app is set up', async (t) => {
  const webRoot = tempDir('yiq-web-');
  writeFileSync(join(webRoot, 'index.html'), '<!doctype html><title>app</title>');
  const on = await startTestApp({ env: CLAUDE_ENV, webRoot });
  t.after(on.close);
  assert.match(await (await on.raw('/')).text(), /href="\/auth\/claude" aria-label="Continue with Claude"/);
  const off = await startTestApp({ env: AUTH_ENV, webRoot });
  t.after(off.close);
  assert.doesNotMatch(await (await off.raw('/')).text(), /Continue with Claude/);
  assert.equal((await off.raw('/auth/claude')).status, 404);
});

test('when Claude answers with something unreadable, the visitor gets a Try again page', async (t) => {
  const h = await startTestApp({ env: CLAUDE_ENV, fixtures: (url) => (url.href === TOKEN ? { id_token: 'not.a.token' } : undefined) });
  t.after(h.close);
  const { back } = await claudeRoundTrip(h);
  assert.equal(back.status, 502);
  assert.match(await back.text(), /Try again/);
});
