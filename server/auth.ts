import { timingSafeEqual } from 'node:crypto';
import type http from 'node:http';
import { ConfigError, isVercelLive, isVercelPreview, LOCAL_HOSTS, serverSettings } from './config.ts';
import type { Store } from './store.ts';
import { createEmailSignIn, SignInRefused } from './email-sign-in.ts';
import { ClaudeSignInError, createClaudeSignIn } from './claude-sign-in.ts';
import { escapeHtml, hashToken, randomToken } from './sign-in-tools.ts';
import { sendForgotPassword, sendResetPassword, sendSignIn } from './sign-in-page.ts';

export type User = { email: string; role: 'owner' | 'member' };

const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO = 'https://openidconnect.googleapis.com/v1/userinfo';
const STATE_COOKIE = 'yiq_state';
const CLAUDE_COOKIE = 'yiq_claude';
const SIGN_UP_COOKIE = 'yiq_signup';
const BACK_TO_LOGIN = { href: '/', label: 'Back to Login' };
const SESSION_COOKIE = 'yiq_session';
const SESSION_DAYS = 30;
const DAY_MS = 86_400_000;
const STATE_MAX_AGE = 10 * 60; // seconds to finish signing in at Google

/** A cookie only our own pages can read: not scripts (HttpOnly), only over HTTPS (Secure), not sent by other sites' forms. */
export function cookie(name: string, value: string, maxAgeSeconds: number): string {
  return `${name}=${value}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=Lax`;
}

export { randomToken };

/** Google could not be reached or answered with an error. */
export class SignInError extends Error {}

export function readCookies(req: http.IncomingMessage): Map<string, string> {
  const out = new Map<string, string>();
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0) out.set(part.slice(0, eq).trim(), part.slice(eq + 1).trim());
  }
  return out;
}

export function sameText(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

const emailList = (raw: string | undefined) => (raw ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);


/** A small page of our own (sign-in, no access): plain HTML in the app's dark look, no scripts. */
export function sendPage(res: http.ServerResponse, status: number, title: string, message: string, cookies: string[] = [], action = { href: '/auth/login', label: 'Sign in with Google' }) {
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'set-cookie': cookies, 'cache-control': 'no-store' });
  res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} · youtubeIQ</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0B0F14;color:#E8EDF2;font:16px/1.5 system-ui,sans-serif}
main{max-width:420px;padding:32px;border:1px solid #232C38;border-radius:16px;background:#141A22;text-align:center}
h1{margin:0 0 8px;font-size:22px}p{margin:0 0 24px;color:#9AA6B2}
a{display:inline-block;padding:10px 20px;border-radius:999px;background:#2FE0A0;color:#0B0F14;font-weight:600;text-decoration:none}</style></head>
<body><main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p><a href="${action.href}">${escapeHtml(action.label)}</a></main></body></html>`);
}

export function createAuth(deps: { store: Store; env: Record<string, string | undefined>; now: () => Date; fetch: typeof globalThis.fetch }) {
  const { publicUrl } = serverSettings(deps.env);
  // On a public address every visitor must sign in with Google; on localhost (the laptop) and on a Vercel preview
  // (guarded by Vercel's login) there is no sign-in.
  const enabled = !LOCAL_HOSTS.includes(new URL(publicUrl).hostname) && !isVercelPreview(deps.env);
  if (!enabled && isVercelLive(deps.env)) {
    throw new ConfigError(`Live youtubeIQ needs Google sign-in: set PUBLIC_URL in Vercel's Production settings to its https:// address (got ${publicUrl}).`);
  }
  if (enabled) {
    const missing = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'OWNER_EMAIL'].filter((key) => !deps.env[key]?.trim());
    if (missing.length > 0) throw new ConfigError(`Missing in .env (needed for Google sign-in on ${publicUrl}): ${missing.join(', ')}.`);
  }
  const clientId = deps.env.GOOGLE_CLIENT_ID?.trim() ?? '';
  const clientSecret = deps.env.GOOGLE_CLIENT_SECRET?.trim() ?? '';
  const owners = emailList(deps.env.OWNER_EMAIL);
  const allowed = new Set([...emailList(deps.env.ALLOWED_EMAILS), ...owners]);
  const { store } = deps;
  const deleteSession = (token: string) => store.run('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
  const redirectUri = publicUrl + '/auth/callback';
  const emailSignIn = createEmailSignIn({ store, env: deps.env, now: deps.now, fetch: deps.fetch, publicUrl, isAllowed: (email) => allowed.has(email) });

  const claude = createClaudeSignIn({ env: deps.env, now: deps.now, fetch: deps.fetch, publicUrl });

  /** Starts a 30-day session for an allowed email; returns the cookie that carries it. */
  async function newSession(email: string): Promise<string> {
    const token = randomToken();
    const now = deps.now();
    await store.run('INSERT INTO sessions (token_hash, email, created_at, expires_at) VALUES ($1, $2, $3, $4)',
      [hashToken(token), email, now.toISOString(), new Date(now.getTime() + SESSION_DAYS * DAY_MS).toISOString()]);
    return cookie(SESSION_COOKIE, token, SESSION_DAYS * 86_400);
  }

  function json(res: http.ServerResponse, status: number, body: unknown, cookies: string[] = []) {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'set-cookie': cookies, 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  }

  /** The email + password routes (vidIQ's form); false when the path is not one of them. */
  async function handleEmail(req: http.IncomingMessage, res: http.ServerResponse, url: URL, readBody: () => Promise<Record<string, unknown>>): Promise<boolean> {
    const path = url.pathname;
    if (req.method === 'GET') {
      if (path === '/auth/forgot-password') return sendForgotPassword(res), true;
      if (path === '/auth/reset-password') {
        const token = url.searchParams.get('token');
        return sendResetPassword(res, token && await emailSignIn.linkValid(token) ? token : null), true;
      }
      if (path === '/auth/confirm-email') {
        const token = url.searchParams.get('token') ?? '';
        const email = await emailSignIn.confirm(token, readCookies(req).get(SIGN_UP_COOKIE));
        if (email) return redirect(res, '/', [cookie(SIGN_UP_COOKIE, '', 0), await newSession(email)]), true;
        if (await emailSignIn.linkValid(token)) return sendResetPassword(res, token), true;
        return sendPage(res, 400, 'Link expired', 'This confirmation link is old or was used already. Log in with your email and password, or sign up again.', [], BACK_TO_LOGIN), true;
      }
      return false;
    }
    if (req.method !== 'POST' || !['/auth/signup', '/auth/password-login', '/auth/forgot-password', '/auth/reset-password'].includes(path)) return false;
    const body = await readBody();
    try {
      if (path === '/auth/signup') return json(res, 200, { sent: true }, [cookie(SIGN_UP_COOKIE, await emailSignIn.signUp(body), 86_400)]), true;
      if (path === '/auth/forgot-password') return await emailSignIn.forgot(body), json(res, 200, { sent: true }), true;
      if (path === '/auth/password-login') return json(res, 200, { ok: true }, [await newSession(await emailSignIn.logIn(body))]), true;
      return json(res, 200, { ok: true }, [await newSession(await emailSignIn.reset(body))]), true;
    } catch (err) {
      if (!(err instanceof SignInRefused)) throw err;
      return json(res, err.status, { error: err.message }), true;
    }
  }

  function redirect(res: http.ServerResponse, location: string, cookies: string[] = []) {
    res.writeHead(302, { location, 'set-cookie': cookies, 'cache-control': 'no-store' });
    res.end();
  }

  /** Sends the visitor to Google; the one-time state ties Google's answer to this browser. */
  function login(res: http.ServerResponse) {
    const state = randomToken();
    const to = new URL(GOOGLE_AUTH);
    to.search = new URLSearchParams({
      client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope: 'openid email profile', state, prompt: 'select_account',
    }).toString();
    redirect(res, to.href, [cookie(STATE_COOKIE, state, STATE_MAX_AGE)]);
  }

  /** Handles /auth/* pages; false when the path is not one of them. */
  async function handle(req: http.IncomingMessage, res: http.ServerResponse, url: URL, readBody: () => Promise<Record<string, unknown>>): Promise<boolean> {
    if (!enabled) return false;
    if (emailSignIn.enabled && await handleEmail(req, res, url, readBody)) return true;
    if (req.method !== 'GET') return false;
    if (url.pathname === '/auth/login') return login(res), true;
    if (url.pathname === '/auth/callback') return await callback(req, res, url), true;
    if (claude.enabled && url.pathname === '/auth/claude') {
      const { location, cookie: value } = claude.start();
      return redirect(res, location, [cookie(CLAUDE_COOKIE, value, STATE_MAX_AGE)]), true;
    }
    if (claude.enabled && url.pathname === '/auth/claude/callback') return await claudeCallback(req, res, url), true;
    return false;
  }

  /** The sign-in page, with the ways to sign in this server has set up. */
  const signInPage = (res: http.ServerResponse) => sendSignIn(res, { email: emailSignIn.enabled, claude: claude.enabled });

  const roleOf = (email: string): User['role'] => (owners.includes(email) ? 'owner' : 'member');

  /**
   * The signed-in user for this request, or null. The allowlist is checked every time, so removing an email ends
   * access. A visit pushes the session (and the browser cookie, via `res`) to 30 days from now, at most once a day.
   */
  async function user(req: http.IncomingMessage, res?: http.ServerResponse): Promise<User | null> {
    const token = readCookies(req).get(SESSION_COOKIE);
    if (!token) return null;
    const row = await store.get<{ email: string; expires_at: string }>('SELECT email, expires_at FROM sessions WHERE token_hash = $1', [hashToken(token)]);
    if (!row) return null;
    if (Date.parse(row.expires_at) <= deps.now().getTime() || !allowed.has(row.email)) {
      await deleteSession(token);
      return null;
    }
    const now = deps.now().getTime();
    if (Date.parse(row.expires_at) - now < (SESSION_DAYS - 1) * DAY_MS) {
      await store.run('UPDATE sessions SET expires_at = $1 WHERE token_hash = $2', [new Date(now + SESSION_DAYS * DAY_MS).toISOString(), hashToken(token)]);
      res?.setHeader('set-cookie', cookie(SESSION_COOKIE, token, SESSION_DAYS * 86_400));
    }
    return { email: row.email, role: roleOf(row.email) };
  }

  /** Ends this browser's session; the cleared cookie goes out with the next response. */
  async function logout(req: http.IncomingMessage, res: http.ServerResponse) {
    const token = readCookies(req).get(SESSION_COOKIE);
    if (token) await deleteSession(token);
    res.setHeader('set-cookie', cookie(SESSION_COOKIE, '', 0));
  }

  /** Swaps Google's one-time code for the account's verified email. */
  async function googleEmail(code: string): Promise<string | null> {
    const tokenRes = await deps.fetch(GOOGLE_TOKEN, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code' }).toString(),
    });
    if (!tokenRes.ok) throw new SignInError(`Google sign-in failed (token ${tokenRes.status}). Try again.`);
    const { access_token } = await tokenRes.json() as { access_token?: string };
    if (!access_token) throw new SignInError('Google sign-in failed (no token). Try again.');
    const infoRes = await deps.fetch(GOOGLE_USERINFO, { headers: { authorization: `Bearer ${access_token}` } });
    if (!infoRes.ok) throw new SignInError(`Google sign-in failed (user info ${infoRes.status}). Try again.`);
    const info = await infoRes.json() as { email?: string; email_verified?: boolean };
    return info.email && info.email_verified === true ? info.email.trim().toLowerCase() : null;
  }

  /** Google sends the visitor back here with a one-time code; an allowed, verified email gets a session. */
  async function callback(req: http.IncomingMessage, res: http.ServerResponse, url: URL) {
    const clearState = cookie(STATE_COOKIE, '', 0);
    const expected = readCookies(req).get(STATE_COOKIE);
    const state = url.searchParams.get('state');
    const code = url.searchParams.get('code');
    if (!expected || !state || !sameText(state, expected) || !code) {
      return sendPage(res, 400, 'Sign-in expired', 'That sign-in link is old or was opened in another browser. Start again.', [clearState]);
    }
    let email: string | null;
    try {
      email = await googleEmail(code);
    } catch (err) {
      if (!(err instanceof SignInError)) throw err;
      return sendPage(res, 502, 'Sign-in failed', err.message, [clearState]);
    }
    if (!email || !allowed.has(email)) {
      return sendPage(res, 403, 'No access', `${email ?? 'This Google account'} has no access to youtubeIQ. Ask the owner to add it, or sign in with another account.`, [clearState]);
    }
    redirect(res, '/', [clearState, await newSession(email)]);
  }

  /** auth.claude.com sends the visitor back here; an allowed, verified email gets a session. */
  async function claudeCallback(req: http.IncomingMessage, res: http.ServerResponse, url: URL) {
    const clear = cookie(CLAUDE_COOKIE, '', 0);
    let email: string | null | 'mismatch';
    try {
      email = await claude.finish(url, readCookies(req).get(CLAUDE_COOKIE));
    } catch (err) {
      if (!(err instanceof ClaudeSignInError)) throw err;
      return sendPage(res, 502, 'Sign-in failed', err.message, [clear], BACK_TO_LOGIN);
    }
    if (email === 'mismatch') {
      return sendPage(res, 400, 'Sign-in expired', 'That sign-in link is old or was opened in another browser. Start again.', [clear], BACK_TO_LOGIN);
    }
    if (!email || !allowed.has(email)) {
      return sendPage(res, 403, 'No access', `${email ?? 'This Claude account'} has no access to youtubeIQ. Ask the owner to add it, or sign in with another account.`, [clear], BACK_TO_LOGIN);
    }
    redirect(res, '/', [clear, await newSession(email)]);
  }

  return { enabled, user, handle, logout, signInPage };
}
export type Auth = ReturnType<typeof createAuth>;
