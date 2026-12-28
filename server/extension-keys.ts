import type { Store } from './store.ts';
import { InputError } from './channels.ts';
import { hashToken, randomToken } from './sign-in-tools.ts';
import { createHash } from 'node:crypto';

const MINUTE = 60_000, HOUR = 60 * MINUTE;
const CODE_LIFE = 2 * MINUTE, UNUSED_LIFE = 90 * 24 * HOUR, MAX_KEYS = 20;

export type ExtensionKey = { id: number; browser: string; connectedAt: string; usedAt: string | null };

/** "Chrome on Windows", from what the browser says about itself. */
function browserName(userAgent: string): string {
  const system = ([[/Windows/, 'Windows'], [/CrOS/, 'a Chromebook'], [/Mac OS X/, 'Mac'], [/Linux/, 'Linux']] as const).find(([says]) => says.test(userAgent))?.[1];
  return (/ Edg\//.test(userAgent) ? 'Edge' : 'Chrome') + (system ? ' on ' + system : '');
}

/**
 * The Chrome extension's keys (DECISIONS #64). I click Connect on our page: the extension makes a secret and gives the page only its hash,
 * the page swaps that for a code, and the extension swaps code and secret for its key. So the key never is on any page, ours included.
 * `mayUse`: whether this email still may use youtubeIQ.
 */
export function createExtensionKeys(deps: { store: Store; now: () => Date; mayUse: (email: string) => boolean }) {
  const { store } = deps;
  const iso = (ahead = 0) => new Date(deps.now().getTime() + ahead).toISOString();

  return {
    async begin(email: string, { challenge }: Record<string, unknown>, userAgent: string): Promise<string> {
      if (typeof challenge !== 'string' || !/^[\w-]{43}$/.test(challenge)) throw new InputError('The extension did not say who it is. Reload it and try again.');
      const code = randomToken();
      // The oldest make room, so that nobody fills the table.
      await store.run('DELETE FROM extension_keys WHERE ends_at <= $1 OR id IN (SELECT id FROM extension_keys WHERE email = $2 ORDER BY id DESC OFFSET $3)', [iso(), email, MAX_KEYS - 1]);
      await store.run('INSERT INTO extension_keys (email, browser, made_at, ends_at, code_hash, challenge) VALUES ($1, $2, $3, $4, $5, $6)', [email, browserName(userAgent), iso(), iso(CODE_LIFE), hashToken(code), challenge]);
      return code;
    },

    async finish({ code, verifier }: Record<string, unknown>): Promise<string> {
      const key = randomToken();
      const made = typeof code === 'string' && typeof verifier === 'string' && await store.run(
        'UPDATE extension_keys SET key_hash = $1, code_hash = NULL, challenge = NULL, made_at = $2, ends_at = $3 WHERE code_hash = $4 AND challenge = $5 AND ends_at > $2',
        [hashToken(key), iso(), iso(UNUSED_LIFE), hashToken(code), createHash('sha256').update(verifier).digest('base64url')]);
      if (!made) throw new InputError('Connecting took too long. Click Connect again.');
      return key;
    },

    /** The account a key is for; null: it doesn't work, or no longer. */
    async emailOf(key: string): Promise<string | null> {
      const row = await store.get<{ id: number; email: string }>('SELECT id, email FROM extension_keys WHERE key_hash = $1 AND ends_at > $2', [hashToken(key), iso()]);
      if (!row) return null;
      if (!deps.mayUse(row.email)) {
        await store.run('DELETE FROM extension_keys WHERE id = $1', [row.id]); // like a session: it doesn't come back with the email
        return null;
      }
      await store.run('UPDATE extension_keys SET used_at = $2, ends_at = $3 WHERE id = $1 AND (used_at IS NULL OR used_at <= $4)', [row.id, iso(), iso(UNUSED_LIFE), iso(-HOUR)]);
      return row.email;
    },

    /** The extension signs itself out. */
    end: (key: string) => store.run('DELETE FROM extension_keys WHERE key_hash = $1', [hashToken(key)]),

    list: async (email: string): Promise<ExtensionKey[]> => (await store.all<{ id: number; browser: string; made_at: string; used_at: string | null }>(
      'SELECT id, browser, made_at, used_at FROM extension_keys WHERE email = $1 AND key_hash IS NOT NULL AND ends_at > $2 ORDER BY id DESC', [email, iso()]))
      .map((r) => ({ id: r.id, browser: r.browser, connectedAt: r.made_at, usedAt: r.used_at })),

    remove: async (email: string, id: number) => (await store.run('DELETE FROM extension_keys WHERE id = $1 AND email = $2', [id, email])) > 0,
  };
}
