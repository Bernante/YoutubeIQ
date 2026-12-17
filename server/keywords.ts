import type { Searches } from './searches.ts';
import type { Store } from './store.ts';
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

const SCORED_RESULTS = 10; // vidIQ-style scores look at the first page of results

export function createKeywords(deps: { store: Store; youtube: YouTube; searches: Searches; fetch: typeof globalThis.fetch; now: () => Date }) {
  const { store, searches } = deps;

  /** A score fetched in the last 24 hours, or null. */
  const cached = (keyword: string) => searches.cached<KeywordScore>('kw:' + keyword);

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

  /** YouTube's top 50 for a keyword: from the last 24 hours, else one search (100 units, 1 of the day's 50). */
  const results = (keyword: string) => searches.search('search:' + keyword, () => deps.youtube.searchVideos(keyword));

  /** From the cache when fresh (costs nothing), else the keyword's search results + one videos.list (1 unit). */
  async function score(keyword: string): Promise<KeywordScore> {
    const scored = await searches.once('kw:' + keyword, async () => {
      const { total, ids, updatedAt } = await results(keyword);
      const top = await deps.youtube.getVideos(ids.slice(0, SCORED_RESULTS));
      // As old as its search: a score from a rank check's search must not stay longer than that search.
      return { ...scoreKeyword(keyword, total, top, deps.now()), updatedAt };
    });
    // A saved keyword keeps its latest score past the cache's cleanup.
    await store.run('UPDATE saved_keywords SET score = $1 WHERE keyword = $2', [JSON.stringify(scored), keyword]);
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
      list.push({ keyword: s, words: wordCount(s), score: await cached(s) });
    }
    return { keyword: scored, ideas: list, searchesLeft: (await searches.limit()).left };
  }

  /** Saves a keyword with its latest score, if it has one. Returns the normalized keyword, or null when blank. */
  async function save(raw: string): Promise<string | null> {
    const keyword = normalize(raw);
    if (!keyword) return null;
    const score = await cached(keyword);
    await store.run(`INSERT INTO saved_keywords (keyword, saved_at, score) VALUES ($1, $2, $3)
      ON CONFLICT (keyword) DO UPDATE SET score = coalesce(excluded.score, saved_keywords.score)`,
    [keyword, deps.now().toISOString(), score ? JSON.stringify(score) : null]);
    return keyword;
  }

  /** Saved keywords, newest first, each with its freshest score (null if never searched). */
  async function saved(): Promise<Idea[]> {
    const rows = await store.all<{ keyword: string; score: string | null }>('SELECT keyword, score FROM saved_keywords ORDER BY saved_at DESC, added DESC');
    return Promise.all(rows.map(async (r) => ({
      keyword: r.keyword, words: wordCount(r.keyword), score: (await cached(r.keyword)) ?? (r.score ? JSON.parse(r.score) : null),
    })));
  }

  const unsave = async (raw: string) => (await store.run('DELETE FROM saved_keywords WHERE keyword = $1', [normalize(raw)])) > 0;

  /** Where a video stands in YouTube's results for a keyword; null when it isn't in the top 50. */
  async function rank(videoId: string, raw: string) {
    const keyword = normalize(raw);
    const { ids, updatedAt } = await results(keyword);
    const at = ids.indexOf(videoId);
    return { videoId, keyword, position: at < 0 ? null : at + 1, checked: ids.length, updatedAt, searchesLeft: (await searches.limit()).left };
  }

  /** Overall score of each tag searched in the last 24 hours; null for the rest (a score costs a search). */
  const scoreTags = (tags: string[]) =>
    Promise.all(tags.map(async (tag) => ({ tag, score: (await cached(normalize(tag)))?.overall ?? null })));

  return { search, save, saved, unsave, rank, scoreTags };
}

export type Keywords = ReturnType<typeof createKeywords>;
