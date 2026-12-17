import { nextPacificMidnight, pacificDay } from './pacific.ts';
import type { Store } from './store.ts';

const CACHE_MS = 86_400_000;
export const SEARCH_LIMIT = 50;

export class SearchLimitError extends Error {}

/** Everything cached carries when its data was fetched. */
type Dated = { updatedAt: string };

/** The team's 50 YouTube searches a day (100 units each) and the 24-hour cache that keeps repeats free. */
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

  /** `key` from the cache, else made and cached. Two requests at the same moment make it once (per server process). */
  function once<T extends Dated>(key: string, make: () => Promise<T>): Promise<T> {
    const going = running.get(key);
    if (going) return going as Promise<T>;
    const work = (async () => {
      const hit = await cached<T>(key);
      if (hit) return hit;
      const made = await make();
      await store.run(`INSERT INTO keyword_cache (cache_key, payload, fetched_at) VALUES ($1, $2, $3)
        ON CONFLICT (cache_key) DO UPDATE SET payload = excluded.payload, fetched_at = excluded.fetched_at`, [key, JSON.stringify(made), made.updatedAt]);
      return made;
    })().finally(() => running.delete(key));
    running.set(key, work);
    return work;
  }

  /** Like `once`, for a search.list call: a fresh one takes 1 of the day's 50, given back when YouTube fails. */
  function search<T>(key: string, call: () => Promise<T>): Promise<T & Dated> {
    return once(key, async () => {
      const day = pacificDay(deps.now());
      // One conditional statement, so two requests at once can't both take the 50th search.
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
  }

  return { limit, cached, once, search };
}

export type Searches = ReturnType<typeof createSearches>;
