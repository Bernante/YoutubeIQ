import { createHash } from 'node:crypto';
import type { Queries, Store } from './store.ts';
import { hashToken, randomToken } from './sign-in-tools.ts';

/** The only thing an app can be allowed: to read. */
export const SCOPE = 'read';
export const ACCESS_SECONDS = 3_600;
const MINUTE = 60_000, HOUR = 60 * MINUTE;
const LIFE = { code: 2 * MINUTE, access: ACCESS_SECONDS * 1_000, refresh: 30 * 24 * HOUR }; // unused for 30 days: over, like a session
/** An app whose answer got lost may ask again with the same refresh token for this long. Later it counts as stolen. */
const ASK_AGAIN = MINUTE;
const MAX_ADDRESSES = 5, MAX_ADDRESS = 200, MAX_NAME = 60;

/** An app as it registered itself. Its ID holds all of this, so nothing is stored and strangers can't fill the database. */
export type Client = { id: string; name: string; redirectUris: string[] };

const onThisComputer = (url: URL) => url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
/** Where Claude and ChatGPT take their answers, from their own docs (read on 2026-12-28). */
const WEB_APPS: [address: RegExp, name: string][] = [
  [/^https:\/\/claude\.ai\/api\/mcp\/auth_callback$/, 'Claude'],
  [/^https:\/\/chatgpt\.com\/(connector_platform_oauth_redirect|connector\/oauth\/[\w-]{1,100})$/, 'ChatGPT'],
];

/**
 * Who gets the answer at this address: Claude, ChatGPT, or a program on the person's own computer. Null: nobody we know, so a
 * stranger's page can never ask for access, whatever it calls itself.
 */
export function receiver(address: string): { app: string | null } | null {
  if (address.length > MAX_ADDRESS || !URL.canParse(address)) return null;
  const url = new URL(address);
  // Written another way than the browser reads it (user names, dots, a "#"): never taken.
  if (url.href !== address || url.username || url.password || url.hash || address.includes('#')) return null;
  const web = WEB_APPS.find(([known]) => known.test(address));
  return web ? { app: web[1] } : onThisComputer(url) ? { app: null } : null;
}

/** An app from what it says about itself; null when it may not have access. */
export function makeClient(name: unknown, redirectUris: unknown): Client | null {
  if (!Array.isArray(redirectUris) || !redirectUris.length || redirectUris.length > MAX_ADDRESSES) return null;
  if (!redirectUris.every((u): u is string => typeof u === 'string' && receiver(u) !== null)) return null;
  const plain = typeof name === 'string' ? [...name.replace(/[^\p{L}\p{N} .()_-]/gu, '').trim()].slice(0, MAX_NAME).join('').trim() : '';
  return { id: Buffer.from(JSON.stringify([plain, ...redirectUris])).toString('base64url'), name: plain, redirectUris };
}

export function readClient(id: string): Client | null {
  if (id.length > 2_000) return null;
  let parts: unknown;
  try { parts = JSON.parse(Buffer.from(id, 'base64url').toString('utf8')); } catch { return null; }
  if (!Array.isArray(parts)) return null;
  const client = makeClient(parts[0], parts.slice(1));
  return client?.id === id ? client : null;
}

/** Exactly one of the app's own addresses. Only the port of a program on this computer may differ: it takes a free one (RFC 8252, 7.3). */
export function mayGoTo({ redirectUris }: Client, address: string): boolean {
  if (!receiver(address)) return false;
  const withoutPort = (raw: string) => { const url = new URL(raw); if (onThisComputer(url)) url.port = ''; return url.href; };
  return redirectUris.some((own) => withoutPort(own) === withoutPort(address));
}

/** A token or code that doesn't work: unknown, used, over, or not for this app. The app gets no more than that. */
export class InvalidGrantError extends Error {}

export type Tokens = { access: string; refresh: string };
export type ConnectedApp = { id: number; app: string; connectedAt: string; usedAt: string | null };
type Row = { access_id: number; email: string; client_id: string; expires_at: string; used_at: string | null; challenge: string | null; redirect_uri: string | null };

/** What apps may read of an account. `mayUse`: whether this email still may use youtubeIQ. */
export function createAppAccess(deps: { store: Store; now: () => Date; mayUse: (email: string) => boolean }) {
  const { store } = deps;
  const iso = (ahead = 0) => new Date(deps.now().getTime() + ahead).toISOString();

  async function give(q: Queries, accessId: number, kind: keyof typeof LIFE, challenge: string | null = null, redirectUri: string | null = null) {
    const token = randomToken();
    await q.run('INSERT INTO app_tokens (token_hash, access_id, kind, expires_at, challenge, redirect_uri) VALUES ($1, $2, $3, $4, $5, $6)', [hashToken(token), accessId, kind, iso(LIFE[kind]), challenge, redirectUri]);
    return token;
  }
  const end = (accessId: number) => store.run('DELETE FROM app_access WHERE id = $1', [accessId]);
  /** One that works for somebody who still may use youtubeIQ. */
  async function find(token: string, kind: keyof typeof LIFE) {
    const row = await store.get<Row>('SELECT t.*, a.email, a.client_id FROM app_tokens t JOIN app_access a ON a.id = t.access_id WHERE t.token_hash = $1 AND t.kind = $2', [hashToken(token), kind]);
    if (!row || row.expires_at <= iso()) return null;
    if (deps.mayUse(row.email)) return row;
    await end(row.access_id); // like a session: it doesn't come back with the email
    return null;
  }

  /** Takes a code or refresh token out of use and gives new tokens. One used before was copied by somebody: the whole access ends.
   * Known price of asking again: a copy used within that minute isn't noticed. Remove ends it too. */
  async function swap(token: string, row: Row, askAgain: number): Promise<Tokens> {
    const tokens = await store.transaction(async (tx) => {
      // In the order Remove takes them, so that neither waits for the other forever.
      if (!await tx.get('SELECT 1 FROM app_access WHERE id = $1 FOR UPDATE', [row.access_id])) return null;
      const first = await tx.run('UPDATE app_tokens SET used_at = $2 WHERE token_hash = $1 AND used_at IS NULL', [hashToken(token), iso()]);
      if (!first) {
        const now = await tx.get<{ used_at: string }>('SELECT used_at FROM app_tokens WHERE token_hash = $1', [hashToken(token)]);
        if (!askAgain || !now || now.used_at <= iso(-askAgain)) return null;
      }
      await tx.run('DELETE FROM app_tokens WHERE access_id = $1 AND expires_at <= $2', [row.access_id, iso()]);
      return { access: await give(tx, row.access_id, 'access'), refresh: await give(tx, row.access_id, 'refresh') };
    });
    if (tokens) return tokens;
    await end(row.access_id);
    throw new InvalidGrantError();
  }

  return {
    /** The person said yes: a code the app swaps for tokens within 2 minutes. */
    allow: (email: string, client: Client, redirectUri: string, challenge: string) => store.transaction(async (tx) => {
      await tx.run('DELETE FROM app_tokens WHERE expires_at <= $1', [iso()]);
      await tx.run('DELETE FROM app_access a WHERE NOT EXISTS (SELECT 1 FROM app_tokens t WHERE t.access_id = a.id)');
      const made = await tx.get<{ id: number }>('INSERT INTO app_access (email, client_id, app, made_at) VALUES ($1, $2, $3, $4) RETURNING id', [email, client.id, receiver(redirectUri)?.app ?? (client.name || 'An app on a computer'), iso()]);
      return give(tx, made!.id, 'code', challenge, redirectUri);
    }),

    async byCode(clientId: string, code: string, verifier: string, redirectUri: string | null): Promise<Tokens> {
      const row = await find(code, 'code');
      if (!row || row.client_id !== clientId || (redirectUri !== null && redirectUri !== row.redirect_uri)) throw new InvalidGrantError();
      if (!/^[\w.~-]{43,128}$/.test(verifier) || createHash('sha256').update(verifier).digest('base64url') !== row.challenge) throw new InvalidGrantError();
      return swap(code, row, 0);
    },

    async byRefresh(clientId: string, refresh: string): Promise<Tokens> {
      const row = await find(refresh, 'refresh');
      if (!row || row.client_id !== clientId) throw new InvalidGrantError();
      return swap(refresh, row, ASK_AGAIN);
    },

    /** The account an app may read with this token; null: it doesn't work, or no longer. */
    async emailOf(token: string): Promise<string | null> {
      const row = await find(token, 'access');
      if (!row) return null;
      await store.run('UPDATE app_access SET used_at = $2 WHERE id = $1 AND (used_at IS NULL OR used_at <= $3)', [row.access_id, iso(), iso(-HOUR)]);
      return row.email;
    },

    /** The app signs itself out, with either of its tokens. */
    async revoke(clientId: string | null, token: string) {
      await store.run('DELETE FROM app_access a USING app_tokens t WHERE t.access_id = a.id AND t.token_hash = $1 AND ($2::text IS NULL OR a.client_id = $2)', [hashToken(token), clientId]);
    },

    list: async (email: string): Promise<ConnectedApp[]> => (await store.all<{ id: number; app: string; made_at: string; used_at: string | null }>(
      "SELECT id, app, made_at, used_at FROM app_access a WHERE email = $1 AND EXISTS (SELECT 1 FROM app_tokens t WHERE t.access_id = a.id AND t.kind = 'refresh' AND t.expires_at > $2) ORDER BY id DESC", [email, iso()]))
      .map((r) => ({ id: r.id, app: r.app, connectedAt: r.made_at, usedAt: r.used_at })),

    remove: async (email: string, id: number) => (await store.run('DELETE FROM app_access WHERE id = $1 AND email = $2', [id, email])) > 0,
  };
}
export type AppAccess = ReturnType<typeof createAppAccess>;
