import { nextPacificMidnight, pacificDay } from './pacific.ts';
import { myChannel, myId, unlessSwitched } from './accounts.ts';
import type { Store } from './store.ts';

const CACHE_MS = 86_400_000;
const PRIVATE_CACHE = 'mine:';
/** What the cache keys of data only a channel's connection gives begin with, such as captions: it goes when the connection goes. */
export const privateOf = (channelId: string) => `${PRIVATE_CACHE}${channelId}:`;
/** Such a key for my channel. */
export const privateKey = (name: string) => privateOf(myChannel().id) + name;
/** YouTube's own daily limit for search.list, apart from the 10,000 units of the other endpoints (DECISIONS #31). */
export const SEARCH_LIMIT = 100;

export class SearchLimitError extends Error {}

/** Everything cached carries when its data was fetched. */
type Dated = { updatedAt: string };

/** The team's YouTube searches of the day (SEARCH_LIMIT) and the 24-hour cache that keeps repeats free. */
export function createSearches(deps: { store: Store; now: () => Date }) {
  const { store } = deps;
  const running = new Map<string, Promise<Dated>>();

  /** Today's team-wide searches (owner and members together, docs/DECISIONS.md #16). */
  async function limit() {
    const t = deps.now();
    const used = (await store.get<{ count: number }>('SELECT count FROM keyword_searches WHERE day = $1', [pacificDay(t)]))?.count ?? 0;
    return { used, limit: SEARCH_LIMIT, left: SEARCH_LIMIT - used, resetsAt: nextPacificMidnight(t).toISOString() };
  }

  /** What was stored under `key` in the last 24 hours, or null. */
  async function cached<T extends Dated>(key: string): Promise<T | null> {
    const row = await store.get<{ payload: string; fetched_at: string }>('SELECT payload, fetched_at FROM keyword_cache WHERE cache_key = $1', [key]);
    if (!row || deps.now().getTime() - Date.parse(row.fetched_at) >= CACHE_MS) return null;
    return JSON.parse(row.payload);
  }

  /** Like `cached` for many keys in one read; keys without a fresh entry are missing from the answer. */
  async function cachedAll<T extends Dated>(keys: string[]): Promise<Map<string, T>> {
    if (!keys.length) return new Map();
    const rows = await store.all<{ cache_key: string; payload: string }>(`SELECT cache_key, payload FROM keyword_cache
      WHERE cache_key IN (SELECT jsonb_array_elements_text($1::text::jsonb)) AND fetched_at > $2`,
    [JSON.stringify(keys), new Date(deps.now().getTime() - CACHE_MS).toISOString()]);
    return new Map(rows.map((r) => [r.cache_key, JSON.parse(r.payload)]));
  }

  /** What was made in the last 24 hours of searches for my channel, oldest first: `prefix` + a phrase, made of the search `searched` + that phrase. */
  async function recent<T extends Dated>(prefix: string, searched: string): Promise<T[]> {
    const rows = await store.all<{ payload: string }>(`SELECT k.payload FROM keyword_cache k JOIN channel_searches s ON s.channel_id = $3 AND s.cache_key = $4 || substr(k.cache_key, length($1) + 1)
      WHERE starts_with(k.cache_key, $1) AND k.fetched_at > $2 ORDER BY k.fetched_at`, [prefix, new Date(deps.now().getTime() - CACHE_MS).toISOString(), myId(), searched]);
    return rows.map((r) => JSON.parse(r.payload));
  }

  /** Keeps many entries at once, for `cachedAll`. */
  async function keepAll(entries: Map<string, Dated>) {
    if (!entries.size) return;
    await store.run(`INSERT INTO keyword_cache (cache_key, payload, fetched_at)
      SELECT r.k, r.p, r.at FROM jsonb_to_recordset($1::text::jsonb) AS r (k text, p text, at text)
      ON CONFLICT (cache_key) DO UPDATE SET payload = excluded.payload, fetched_at = excluded.fetched_at`,
    [JSON.stringify([...entries].map(([k, v]) => ({ k, p: JSON.stringify(v), at: v.updatedAt })))]);
  }

  /** `key` from the cache, else made and cached. Two requests at the same moment make it once (per server process). */
  function once<T extends Dated>(key: string, make: () => Promise<T>): Promise<T> {
    const going = running.get(key);
    if (going) return going as Promise<T>;
    const work = (async () => {
      const hit = await cached<T>(key);
      if (hit) return hit;
      const made = key.startsWith(PRIVATE_CACHE) ? await unlessSwitched(store, make) : await make();
      await store.run(`INSERT INTO keyword_cache (cache_key, payload, fetched_at) VALUES ($1, $2, $3)
        ON CONFLICT (cache_key) DO UPDATE SET payload = excluded.payload, fetched_at = excluded.fetched_at`, [key, JSON.stringify(made), made.updatedAt]);
      return made;
    })().finally(() => running.delete(key));
    running.set(key, work);
    return work;
  }

  /** Remembers that my channel's account searched this: suggestions, Rising and breakout channels go by one's own searches. */
  async function note(key: string) {
    if (myId()) await store.run(`INSERT INTO channel_searches (channel_id, cache_key, searched_at) VALUES ($1, $2, $3)
      ON CONFLICT (channel_id, cache_key) DO UPDATE SET searched_at = excluded.searched_at`, [myId(), key, deps.now().toISOString()]);
  }

  /** Like `once`, for a search.list call: a fresh one takes 1 of the day's searches, given back when YouTube fails. */
  async function search<T>(key: string, call: () => Promise<T>): Promise<T & Dated> {
    const found = await once(key, async () => {
      const day = pacificDay(deps.now());
      // One conditional statement, so two requests at once can't both take the last search.
      const taken = await store.run(`INSERT INTO keyword_searches (day, count) VALUES ($1, 1)
        ON CONFLICT (day) DO UPDATE SET count = keyword_searches.count + 1 WHERE keyword_searches.count + 1 <= ${SEARCH_LIMIT}`, [day]);
      if (taken === 0) {
        throw new SearchLimitError(`All ${SEARCH_LIMIT} keyword searches for today are used. They reset at midnight Pacific time; saved and recent keywords still open.`);
      }
      try {
        return { ...(await call()), updatedAt: deps.now().toISOString() };
      } catch (err) {
        await store.run('UPDATE keyword_searches SET count = count - 1 WHERE day = $1 AND count > 0', [day]);
        throw err;
      }
    });
    await note(key);
    return found;
  }

  return { limit, cached, cachedAll, recent, keepAll, once, search, note };
}

export type Searches = ReturnType<typeof createSearches>;
