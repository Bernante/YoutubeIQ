import type { DatabaseSync } from 'node:sqlite';
import { nextPacificMidnight, pacificDay } from './pacific.ts';
import type { VideoInfo, YouTube } from './youtube.ts';

const SUGGEST = 'https://suggestqueries.google.com/complete/search';
const DAY = 86_400_000;
const MONTH_DAYS = 365.25 / 12;

/** Scores for one keyword, from YouTube's top 10 results for it (docs/keywords-rea.md). */
export type KeywordScore = {
  keyword: string;
  words: number;
  /** YouTube's total result estimate for the phrase. */
  results: number;
  /** Views of the top results, summed. */
  topViews: number;
  /** Views per month of the top results: our stand-in for vidIQ's monthly searches. */
  demand: number;
  volume: number;
  competition: number;
  overall: number;
  updatedAt: string;
};

export type Idea = { keyword: string; words: number; score: KeywordScore | null };

const round1 = (x: number) => Math.round(x * 10) / 10;
const clamp = (x: number) => Math.min(100, Math.max(0, x));
export const normalize = (q: string) => q.trim().replace(/\s+/g, ' ').toLowerCase();
const wordCount = (q: string) => q.split(' ').filter(Boolean).length;

/**
 * vidIQ's formulas, copied (docs/keywords-rea.md):
 * volume = 100 * ln(demand) / ln(5,000,000), capped at 100; overall = 0.6 * volume + 0.4 * (100 - competition).
 * Competition is our fit of vidIQ's numbers: younger top results, more views per hour and more uploads under 7 days
 * raise it; total views do not.
 */
export function scoreKeyword(keyword: string, results: number, top: VideoInfo[], now: Date): KeywordScore {
  const ages = top.map((v) => Math.max((now.getTime() - Date.parse(v.publishedAt)) / DAY, 1 / 24));
  const topViews = top.reduce((sum, v) => sum + v.views, 0);
  // A video younger than a month counts as one month, so a two-day-old hit doesn't look like a monthly flood.
  const demand = Math.round(top.reduce((sum, v, i) => sum + v.views / Math.max(ages[i] / MONTH_DAYS, 1), 0));
  const volume = demand > 1 ? clamp((100 * Math.log(demand)) / Math.log(5_000_000)) : 0;
  let competition = 0;
  if (top.length) {
    const avgAge = ages.reduce((a, b) => a + b, 0) / top.length;
    const avgVph = Math.max(topViews / top.length / (avgAge * 24), 1);
    const fresh = ages.filter((a) => a < 7).length / top.length;
    competition = clamp(68 - 9 * Math.log10(avgAge) + 4 * Math.log10(avgVph) + 5 * fresh);
  }
  return {
    keyword, words: wordCount(keyword), results, topViews, demand,
    volume: round1(volume), competition: round1(competition),
    overall: round1(0.6 * volume + 0.4 * (100 - competition)),
    updatedAt: now.toISOString(),
  };
}

const CACHE_MS = DAY;
export const SEARCH_LIMIT = 50;

export class KeywordLimitError extends Error {}

export function createKeywords(deps: { db: DatabaseSync; youtube: YouTube; fetch: typeof globalThis.fetch; now: () => Date }) {
  const readCache = deps.db.prepare('SELECT payload, fetched_at FROM keyword_cache WHERE cache_key = ?');
  const writeCache = deps.db.prepare(`INSERT INTO keyword_cache (cache_key, payload, fetched_at) VALUES (?, ?, ?)
    ON CONFLICT (cache_key) DO UPDATE SET payload = excluded.payload, fetched_at = excluded.fetched_at`);
  const cacheKey = (keyword: string) => 'kw:' + keyword;
  const countOn = deps.db.prepare('SELECT count FROM keyword_searches WHERE day = ?');
  // One conditional statement, so two requests at once can't both take the 50th search.
  const take = deps.db.prepare(`INSERT INTO keyword_searches (day, count) VALUES (?, 1)
    ON CONFLICT (day) DO UPDATE SET count = count + 1 WHERE count + 1 <= ${SEARCH_LIMIT}`);
  const giveBack = deps.db.prepare('UPDATE keyword_searches SET count = count - 1 WHERE day = ? AND count > 0');

  const saveRow = deps.db.prepare(`INSERT INTO saved_keywords (keyword, saved_at, score) VALUES (?, ?, ?)
    ON CONFLICT (keyword) DO UPDATE SET score = coalesce(excluded.score, score)`);
  const refreshSaved = deps.db.prepare('UPDATE saved_keywords SET score = ? WHERE keyword = ?');
  const unsaveRow = deps.db.prepare('DELETE FROM saved_keywords WHERE keyword = ?');
  const savedRows = deps.db.prepare('SELECT keyword, score FROM saved_keywords ORDER BY saved_at DESC, rowid DESC');

  /** Today's team-wide keyword searches (owner and members together, docs/DECISIONS.md #16). */
  function limit() {
    const t = deps.now();
    const used = (countOn.get(pacificDay(t)) as { count: number } | undefined)?.count ?? 0;
    return { used, limit: SEARCH_LIMIT, left: SEARCH_LIMIT - used, resetsAt: nextPacificMidnight(t).toISOString() };
  }

  /** A score fetched in the last 24 hours, or null. */
  function cached(keyword: string): KeywordScore | null {
    const row = readCache.get(cacheKey(keyword)) as { payload: string; fetched_at: string } | undefined;
    if (!row || deps.now().getTime() - Date.parse(row.fetched_at) >= CACHE_MS) return null;
    return JSON.parse(row.payload);
  }

  /** YouTube's autocomplete (free, no quota). Any failure gives no ideas; the typed phrase still works. */
  async function suggestions(q: string): Promise<string[]> {
    try {
      const url = new URL(SUGGEST);
      for (const [k, v] of Object.entries({ client: 'firefox', ds: 'yt', q })) url.searchParams.set(k, v);
      const res = await deps.fetch(url);
      if (!res.ok) return [];
      const body = JSON.parse(await res.text());
      return Array.isArray(body?.[1]) ? body[1].filter((s: unknown): s is string => typeof s === 'string') : [];
    } catch {
      return [];
    }
  }

  /** From the cache when fresh (costs nothing), else one search.list + one videos.list (101 units). */
  async function score(keyword: string): Promise<KeywordScore> {
    const hit = cached(keyword);
    if (hit) return hit;
    const day = pacificDay(deps.now());
    if (take.run(day).changes === 0) {
      throw new KeywordLimitError(`All ${SEARCH_LIMIT} keyword searches for today are used. They reset at midnight Pacific time; saved and recent keywords still open.`);
    }
    let total: number, videos: VideoInfo[];
    try {
      const found = await deps.youtube.searchVideos(keyword);
      total = found.total;
      videos = await deps.youtube.getVideos(found.ids);
    } catch (err) {
      giveBack.run(day); // a failed search shouldn't use up one of the 50
      throw err;
    }
    const scored = scoreKeyword(keyword, total, videos, deps.now());
    writeCache.run(cacheKey(keyword), JSON.stringify(scored), scored.updatedAt);
    refreshSaved.run(JSON.stringify(scored), keyword); // a saved keyword keeps its latest score past the cache's cleanup
    return scored;
  }

  /** The typed keyword scored (one search) and its autocomplete ideas, unscored until clicked (vidIQ shows "-"). */
  async function search(raw: string) {
    const keyword = normalize(raw);
    const [scored, ideas] = await Promise.all([score(keyword), suggestions(keyword)]);
    const seen = new Set([keyword]);
    const list: Idea[] = [];
    for (const s of ideas.map(normalize)) {
      if (!s || seen.has(s)) continue;
      seen.add(s);
      list.push({ keyword: s, words: wordCount(s), score: cached(s) });
    }
    return { keyword: scored, ideas: list, searchesLeft: limit().left };
  }

  /** Saves a keyword with its latest score, if it has one. Returns the normalized keyword, or null when blank. */
  function save(raw: string): string | null {
    const keyword = normalize(raw);
    if (!keyword) return null;
    const score = cached(keyword);
    saveRow.run(keyword, deps.now().toISOString(), score ? JSON.stringify(score) : null);
    return keyword;
  }

  /** Saved keywords, newest first, each with its freshest score (null if never searched). */
  function saved(): Idea[] {
    return (savedRows.all() as { keyword: string; score: string | null }[]).map((r) => ({
      keyword: r.keyword, words: wordCount(r.keyword), score: cached(r.keyword) ?? (r.score ? JSON.parse(r.score) : null),
    }));
  }

  const unsave = (raw: string) => unsaveRow.run(normalize(raw)).changes > 0;

  return { search, limit, save, saved, unsave };
}
