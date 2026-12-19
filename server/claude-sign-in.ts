import { createHash, createPublicKey, verify, type JsonWebKey } from 'node:crypto';
import { randomToken } from './sign-in-tools.ts';

const AUTHORIZE = 'https://auth.claude.com/oauth/authorize';
const TOKEN = 'https://auth.claude.com/v1/oauth/token';
const ISSUER = 'https://identity.anthropic.com/users';
const JWKS = 'https://identity.anthropic.com/users/jwks.json';
const JWKS_MS = 60 * 60_000;

/** Claude could not be reached, or its answer did not check out. */
export class ClaudeSignInError extends Error {}

type Jwk = JsonWebKey & { kid?: string };
const fail = (why: string): never => { throw new ClaudeSignInError(`Claude sign-in failed (${why}). Try again.`); };

/**
 * vidIQ's Continue with Claude: Sign in with Claude (Anthropic's OIDC, platform.claude.com/docs > Sign in with Claude),
 * authorization code + PKCE, confidential client with a client secret. Off unless CLAUDE_CLIENT_ID and
 * CLAUDE_CLIENT_SECRET are set (Claude Console > OAuth apps). Beta at Anthropic.
 */
export function createClaudeSignIn(deps: { env: Record<string, string | undefined>; now: () => Date; fetch: typeof globalThis.fetch; publicUrl: string }) {
  const clientId = deps.env.CLAUDE_CLIENT_ID?.trim() ?? '';
  const clientSecret = deps.env.CLAUDE_CLIENT_SECRET?.trim() ?? '';
  const enabled = Boolean(clientId && clientSecret);
  const redirectUri = deps.publicUrl + '/auth/claude/callback';
  let keys: { fetchedAt: number; list: Jwk[] } | null = null;

  /** Where to send the browser, and the cookie value that ties Claude's answer to it. */
  function start(): { location: string; cookie: string } {
    const state = randomToken(), nonce = randomToken(), verifier = randomToken();
    const to = new URL(AUTHORIZE);
    to.search = new URLSearchParams({
      client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope: 'openid email', state, nonce,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
    }).toString();
    return { location: to.href, cookie: Buffer.from(JSON.stringify({ state, nonce, verifier })).toString('base64url') };
  }

  /** The signing key with this id; the key list is fetched again once an hour or when the id is new. */
  async function key(kid: string) {
    for (const fresh of [false, true]) {
      if (fresh || !keys || deps.now().getTime() - keys.fetchedAt > JWKS_MS) {
        const res = await deps.fetch(JWKS);
        if (!res.ok) fail(`keys ${res.status}`);
        keys = { fetchedAt: deps.now().getTime(), list: ((await res.json()) as { keys?: Jwk[] }).keys ?? [] };
      }
      const jwk = keys.list.find((k) => k.kid === kid);
      if (jwk) return createPublicKey({ key: jwk, format: 'jwk' });
    }
    return fail('unknown key');
  }

  /** Checks the ID token (signature, issuer, audience, time, nonce); returns its claims. */
  async function claimsOf(idToken: string, nonce: string): Promise<Record<string, unknown>> {
    const [head, body, signature] = idToken.split('.');
    if (!head || !body || !signature) fail('bad token');
    const header = JSON.parse(Buffer.from(head, 'base64url').toString('utf8')) as { alg?: string; kid?: string };
    if (header.alg !== 'ES256' || !header.kid) fail('token algorithm');
    const ok = verify('sha256', Buffer.from(`${head}.${body}`), { key: await key(header.kid!), dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url'));
    if (!ok) fail('token signature');
    const claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Record<string, unknown>;
    const nowSec = deps.now().getTime() / 1000;
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (claims.iss !== ISSUER) fail('token issuer');
    if (!aud.includes(clientId)) fail('token audience');
    if (typeof claims.exp !== 'number' || claims.exp <= nowSec) fail('token expired');
    if (typeof claims.nbf === 'number' && claims.nbf > nowSec + 60) fail('token not yet valid');
    if (claims.nonce !== nonce) fail('token nonce');
    return claims;
  }

  /**
   * Claude sends the browser back with a code. Returns the account's verified email, null when it is not verified,
   * or 'mismatch' when the answer isn't for this browser (old or copied link).
   */
  async function finish(url: URL, cookieValue: string | undefined): Promise<string | null | 'mismatch'> {
    let saved: { state?: string; nonce?: string; verifier?: string };
    try { saved = JSON.parse(Buffer.from(cookieValue ?? '', 'base64url').toString('utf8')); } catch { return 'mismatch'; }
    const code = url.searchParams.get('code');
    if (!saved.state || !saved.nonce || !saved.verifier || url.searchParams.get('state') !== saved.state || url.searchParams.get('iss') !== ISSUER || !code) return 'mismatch';
    try {
      const res = await deps.fetch(TOKEN, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, client_id: clientId, client_secret: clientSecret, code_verifier: saved.verifier }).toString(),
      });
      if (!res.ok) fail(`token ${res.status}`);
      const { id_token } = await res.json() as { id_token?: string };
      if (!id_token) fail('no ID token');
      const claims = await claimsOf(id_token!, saved.nonce);
      // email_verified is true or absent; absent means unverified (Anthropic's docs).
      return typeof claims.email === 'string' && claims.email_verified === true ? claims.email.trim().toLowerCase() : null;
    } catch (err) {
      if (err instanceof ClaudeSignInError) throw err;
      console.error('Claude sign-in:', err); // no connection, or an answer that isn't what the docs describe
      return fail('unreadable answer');
    }
  }

  return { enabled, start, finish };
}
