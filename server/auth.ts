import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type http from 'node:http';
import { ConfigError, isVercelLive, isVercelPreview, LOCAL_HOSTS, serverSettings } from './config.ts';
import type { Store } from './store.ts';

export type User = { email: string; role: 'owner' | 'member' };

const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO = 'https://openidconnect.googleapis.com/v1/userinfo';
const STATE_COOKIE = 'yiq_state';
const SESSION_COOKIE = 'yiq_session';
const SESSION_DAYS = 30;
const DAY_MS = 86_400_000;
const STATE_MAX_AGE = 10 * 60; // seconds to finish signing in at Google

/** A cookie only our own pages can read: not scripts (HttpOnly), only over HTTPS (Secure), not sent by other sites' forms. */
export function cookie(name: string, value: string, maxAgeSeconds: number): string {
  return `${name}=${value}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=Lax`;
}

export const randomToken = () => randomBytes(32).toString('base64url');
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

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


const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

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

/** Google's "G", as on vidIQ's Continue with Google button. */
const GOOGLE_G = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 6.9-10.3 6.9-17.7z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-4.9 2.3-8.2 2.3-6.3 0-11.6-4.1-13.5-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>';

/**
 * The sign-in page, copied from vidIQ's (app.vidiq.com/auth/login, measured at 1426x788 on 2026-12-19): dark page,
 * 435 px card 64 px from the top in the right column, 40 px logo, "Welcome to ..." / "Sign in or sign up", blue pill button.
 * Left out because youtubeIQ can't offer them or they aren't ours: ChatGPT / Claude / email sign-in, the creator quote, the terms line.
 */
export function sendSignIn(res: http.ServerResponse) {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sign in · youtubeIQ</title>
<style>*{box-sizing:border-box}body{margin:0;min-height:100vh;background:rgb(10,13,21);color:#fff;font:400 16px/24px Helvetica,Arial,sans-serif}
.wrap{width:868px;max-width:100%;margin:0 auto;padding-top:64px;display:flex;justify-content:flex-end}
main{width:435px;max-width:100%;padding:36px;border-radius:24px;background:rgb(22,25,34)}
.logo{width:40px;height:40px;display:grid;place-items:center;border-radius:8px;background:rgb(11,94,229);font:700 16px/1 Helvetica,Arial,sans-serif}
h1{margin:16px 0 0;font-size:24px;line-height:36px;font-weight:660}p{margin:0 0 24px;color:rgb(130,137,155);font-weight:460}
a.google{display:flex;align-items:center;justify-content:center;gap:12px;height:46.4px;padding:12px 16px;border-radius:999px;background:rgb(11,94,229);color:#fff;font-weight:660;line-height:22.4px;text-decoration:none}
@media (max-width:900px){.wrap{justify-content:center;padding:24px 16px}}</style></head>
<body><div class="wrap"><main><div class="logo" aria-hidden="true">IQ</div><h1>Welcome to youtubeIQ</h1><p>Sign in or sign up</p>
<a class="google" href="/auth/login">${GOOGLE_G}<span>Continue with Google</span></a></main></div></body></html>`);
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
  async function handle(req: http.IncomingMessage, res: http.ServerResponse, url: URL): Promise<boolean> {
    if (!enabled || req.method !== 'GET') return false;
    if (url.pathname === '/auth/login') return login(res), true;
    if (url.pathname === '/auth/callback') return await callback(req, res, url), true;
    return false;
  }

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
    const token = randomToken();
    const now = deps.now();
    await store.run('INSERT INTO sessions (token_hash, email, created_at, expires_at) VALUES ($1, $2, $3, $4)',
      [hashToken(token), email, now.toISOString(), new Date(now.getTime() + SESSION_DAYS * DAY_MS).toISOString()]);
    redirect(res, '/', [clearState, cookie(SESSION_COOKIE, token, SESSION_DAYS * 86_400)]);
  }

  return { enabled, user, handle, logout };
}
export type Auth = ReturnType<typeof createAuth>;
