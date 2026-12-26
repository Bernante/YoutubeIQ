import { myChannel, myId } from './accounts.ts';
import { SearchLimitError, type Searches } from './searches.ts';
import { InputError } from './channels.ts';
import { MAX_KEYWORDS, normalize, tidy } from './keyword-list.ts';
import { QuotaExceededError } from './quota.ts';
import type { Store } from './store.ts';
import { addTags } from './video-text.ts';
import { YouTubeError, type VideoInfo, type YouTube } from './youtube.ts';

export { normalize };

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
  /** Views per month of the top results. Not a search volume: YouTube gives that to nobody. */
  demand: number;
  volume: number;
  competition: number;
  overall: number;
  /** YouTube's autocomplete knows fewer than 10 phrases for it, so few people search it (docs/calibration.md). */
  rare: boolean;
  updatedAt: string;
};

/** A stored score, unless it comes from the formula before ticket 15 (those have no `rare`) or from vidIQ (DECISIONS #31). */
export function currentScore(stored: string | null): KeywordScore | null {
  const score: (KeywordScore & { source?: string }) | null = stored ? JSON.parse(stored) : null;
  return score?.rare === undefined || score.source === 'vidiq' ? null : score;
}

export type Idea = { keyword: string; words: number; score: KeywordScore | null };

const SCORED_RESULTS = 10; // demand looks at the first page of results
const AUTOCOMPLETE_MAX = 10; // YouTube gives 10 ideas for anything people often search for

export const SCORE_KEY = 'kw2:'; // a new name when the formula changes, so old scores aren't reused

const round1 = (x: number) => Math.round(x * 10) / 10;
const clamp = (x: number) => Math.min(100, Math.max(0, x));
export const wordCount = (q: string) => q.split(' ').filter(Boolean).length;

/**
 * vidIQ's formulas, copied (docs/keywords-rea.md):
 * volume = 100 * ln(demand) / ln(5,000,000), capped at 100; overall = 0.6 * volume + 0.4 * (100 - competition).
 * Competition and the rarely-searched rule are our fit of 46 real vidIQ keywords (docs/calibration.md): competition
 * rises with the monthly views of the results that name the keyword in their title.
 * `found`: the top 50 in order; `ideas`: YouTube's autocomplete, null when it couldn't be read.
 */
export function scoreKeyword(keyword: string, results: number, found: VideoInfo[], ideas: string[] | null, now: Date): KeywordScore {
  const top = found.slice(0, SCORED_RESULTS);
  // A video younger than a month counts as one month, so a two-day-old hit doesn't look like a monthly flood.
  const monthly = (videos: VideoInfo[]) =>
    videos.reduce((sum, v) => sum + v.views / Math.max((now.getTime() - Date.parse(v.publishedAt)) / DAY / MONTH_DAYS, 1), 0);
  const words = keyword.split(' ');
  const named = found.filter((v) => words.every((w) => v.title.toLowerCase().includes(w)));
  const topViews = top.reduce((sum, v) => sum + v.views, 0);
  const demand = Math.round(monthly(top));
  const rare = ideas !== null && ideas.length < AUTOCOMPLETE_MAX;
  const volume = !rare && demand > 1 ? clamp((100 * Math.log(demand)) / Math.log(5_000_000)) : 0;
  const competition = clamp(33.2 + 1.41 * Math.log(Math.max(monthly(named), 1)));
  return {
    keyword, words: wordCount(keyword), results, topViews, demand,
    volume: round1(volume), competition: round1(competition),
    overall: round1(0.6 * volume + 0.4 * (100 - competition)), rare,
    updatedAt: now.toISOString(),
  };
}

/** Question words asked before a keyword (the Questions list). */
const QUESTION_WORDS = ['how', 'what', 'why', 'when', 'can', 'is'];
const MAX_RANKED = 100;
const LETTERS = [...'abcdefghijklmnopqrstuvwxyz'];
/** Each list of ideas: what autocomplete is asked for a keyword, and which of its answers belong in the list. */
const LISTS: Record<string, { ask: (keyword: string) => string[]; keep: (idea: string, keyword: string) => boolean }> = {
  related: { ask: (k) => [k], keep: () => true },
  matching: { ask: (k) => [k, ...LETTERS.map((l) => `${k} ${l}`)], keep: (idea, k) => k.split(' ').every((w) => idea.split(' ').includes(w)) },
  questions: { ask: (k) => QUESTION_WORDS.map((w) => `${w} ${k}`), keep: (idea) => QUESTION_WORDS.includes(idea.split(' ')[0]) },
};

/**
 * How close an idea is to the keyword, 0-100, our own measure: half for the words they share (of all words in either),
 * half for its place in YouTube's autocomplete (`place` 0 is the first; each place later costs 5 of the 50 points).
 */
function relatedScore(idea: string, keyword: string, place: number): number {
  const [a, b] = [new Set(idea.split(' ')), new Set(keyword.split(' '))];
  return Math.round((50 * a.intersection(b).size) / a.union(b).size + Math.max(0, 50 - 5 * place));
}

export function createKeywords(deps: { store: Store; youtube: YouTube; searches: Searches; fetch: typeof globalThis.fetch; now: () => Date }) {
  const { store, searches } = deps;

  /** Scores of the keywords searched in the last 24 hours; the rest are missing. */
  async function cachedScores(keywords: string[]): Promise<Map<string, KeywordScore>> {
    const found = await searches.cachedAll<KeywordScore>(keywords.map((k) => SCORE_KEY + k));
    return new Map([...found].map(([key, score]) => [key.slice(SCORE_KEY.length), score]));
  }

  /** Rows of a keyword list: an idea has a score only once it was searched (a score costs a search). */
  async function toIdeas(keywords: string[]): Promise<Idea[]> {
    const scores = await cachedScores(keywords);
    return keywords.map((k) => ({ keyword: k, words: wordCount(k), score: scores.get(k) ?? null }));
  }

  /** YouTube's autocomplete (free, no quota); null when it fails, and the typed phrase still works. */
  async function suggestions(q: string): Promise<string[] | null> {
    try {
      const url = new URL(SUGGEST);
      for (const [k, v] of Object.entries({ client: 'firefox', ds: 'yt', q })) url.searchParams.set(k, v);
      const res = await deps.fetch(url);
      if (!res.ok) return null;
      const body = JSON.parse(await res.text());
      return Array.isArray(body?.[1]) ? body[1].filter((s: unknown): s is string => typeof s === 'string') : null;
    } catch {
      return null;
    }
  }

  /** YouTube's top 50 for a keyword: from the last 24 hours, else one search. */
  const results = (keyword: string) => searches.search('search:' + keyword, () => deps.youtube.searchVideos(keyword));

  /** From the cache when fresh (costs nothing), else the keyword's search results + one videos.list (1 unit). */
  async function score(keyword: string): Promise<KeywordScore> {
    const scored = await searches.once(SCORE_KEY + keyword, async () => {
      const [{ total, ids, updatedAt }, ideas] = await Promise.all([results(keyword), suggestions(keyword)]);
      const byId = new Map((await deps.youtube.getVideos(ids)).map((v) => [v.id, v]));
      // As old as its search: a score from a rank check's search must not stay longer than that search.
      return { ...scoreKeyword(keyword, total, ids.flatMap((id) => byId.get(id) ?? []), ideas, deps.now()), updatedAt };
    });
    await searches.note('search:' + keyword); // mine too when the score was still there from another channel's search
    // A saved keyword keeps its latest score past the cache's cleanup, whoever saved it.
    await store.run('UPDATE channel_keywords SET score = $1 WHERE keyword = $2', [JSON.stringify(scored), keyword]);
    return scored;
  }

  /** The answers without the keyword itself, blanks and repeats. */
  const distinct = (answers: string[], keyword: string) => [...new Set(answers.map(normalize))].filter((k) => k && k !== keyword);

  /** The typed keyword scored (one search); its ideas come from `list`. */
  async function search(raw: string) {
    return { keyword: await score(normalize(raw)), searchesLeft: (await searches.limit()).left };
  }

  /**
   * The Related, Matching or Questions list: the keyword, then what YouTube's autocomplete adds to it. Free, and kept 24
   * hours once every answer came; `incomplete`: some did not, and the next visit asks again. Related is sorted by its
   * related score; the keyword itself has none.
   */
  async function list(raw: string, tab: string) {
    if (!Object.hasOwn(LISTS, tab)) throw new InputError('The list is related, matching or questions.');
    const { ask, keep } = LISTS[tab];
    const keyword = normalize(raw);
    const key = `ideas:${tab}:${keyword}`;
    let found = (await searches.cached<{ ideas: string[]; updatedAt: string }>(key))?.ideas;
    let incomplete = false;
    if (!found) {
      const answers = await Promise.all(ask(keyword).map(suggestions));
      const ideas = distinct(answers.flatMap((a) => a ?? []), keyword).filter((idea) => keep(idea, keyword));
      incomplete = answers.includes(null);
      if (!incomplete) await searches.once(key, async () => ({ ideas, updatedAt: deps.now().toISOString() }));
      found = ideas;
    }
    const rows = await toIdeas([keyword, ...found]);
    if (tab !== 'related') return { rows, incomplete };
    const [self, ...ideas] = rows.map((r, i) => ({ ...r, related: i ? relatedScore(r.keyword, keyword, i - 1) : null }));
    return { rows: [self, ...ideas.sort((a, b) => b.related! - a.related!)], incomplete };
  }

  /** The keywords of a bulk search: 1 to MAX_KEYWORDS different ones. */
  function bulkList(raw: unknown): string[] {
    const keywords = Array.isArray(raw) && raw.every((k) => typeof k === 'string') ? tidy(raw) : [];
    if (!keywords.length || keywords.length > MAX_KEYWORDS) throw new InputError(`Send 1 to ${MAX_KEYWORDS} keywords.`);
    return keywords;
  }

  /** Several keywords side by side, from what the last 24 hours know; costs nothing. `free`: a score would cost no search. */
  async function bulk(raw: unknown, errors = new Map<string, string>()) {
    const keywords = bulkList(raw);
    const [scores, searched, limit] = await Promise.all([cachedScores(keywords), searches.cachedAll(keywords.map((k) => 'search:' + k)), searches.limit()]);
    return {
      rows: keywords.map((k) => ({
        keyword: k, words: wordCount(k), score: scores.get(k) ?? null, free: scores.has(k) || searched.has('search:' + k), error: errors.get(k) ?? null,
      })),
      searches: limit,
    };
  }

  /**
   * Scores several keywords, one by one in the given order; one that fails says why and the rest go on. `cost`: the
   * searches the page showed before the click. When it takes more by now, nothing is spent (`costChanged`).
   */
  async function scoreBulk({ keywords, cost }: Record<string, unknown>) {
    if (!Number.isInteger(cost)) throw new InputError('Send the cost the page showed, in searches.');
    const before = await bulk(keywords);
    if (Math.min(before.rows.filter((r) => !r.free).length, before.searches.left) > (cost as number)) return { ...before, costChanged: true };
    const errors = new Map<string, string>();
    for (const { keyword } of before.rows) {
      try {
        await score(keyword);
      } catch (err) {
        if (!(err instanceof SearchLimitError || err instanceof QuotaExceededError || err instanceof YouTubeError)) throw err;
        errors.set(keyword, err.message);
      }
    }
    return { ...(await bulk(keywords, errors)), costChanged: false };
  }

  /** Saves a keyword with its latest score, if it has one. Returns the normalized keyword, or null when blank. */
  async function save(raw: string): Promise<string | null> {
    const keyword = normalize(raw);
    if (!keyword) return null;
    const score = (await cachedScores([keyword])).get(keyword);
    await store.run(`INSERT INTO channel_keywords (channel_id, keyword, saved_at, score) VALUES ($1, $2, $3, $4)
      ON CONFLICT (channel_id, keyword) DO UPDATE SET score = coalesce(excluded.score, channel_keywords.score)`,
    [myChannel().id, keyword, deps.now().toISOString(), score ? JSON.stringify(score) : null]);
    return keyword;
  }

  /** Saved keywords, newest first, each with its freshest score (null if never searched). */
  async function saved(): Promise<Idea[]> {
    const rows = await store.all<{ keyword: string; score: string | null }>('SELECT keyword, score FROM channel_keywords WHERE channel_id = $1 ORDER BY saved_at DESC, added DESC', [myId()]);
    const scores = await cachedScores(rows.map((r) => r.keyword));
    return rows.map((r) => ({ keyword: r.keyword, words: wordCount(r.keyword), score: scores.get(r.keyword) ?? currentScore(r.score) }));
  }

  const unsave = async (raw: string) => (await store.run('DELETE FROM channel_keywords WHERE channel_id = $1 AND keyword = $2', [myId(), normalize(raw)])) > 0;

  /** Where a video stands in YouTube's results for a keyword; null when it isn't in the top 50. */
  async function rank(videoId: string, raw: string) {
    const keyword = normalize(raw);
    const { ids, updatedAt } = await results(keyword);
    const at = ids.indexOf(videoId);
    return { videoId, keyword, position: at < 0 ? null : at + 1, checked: ids.length, updatedAt, searchesLeft: (await searches.limit()).left };
  }

  /** Overall score of each tag searched in the last 24 hours; null for the rest (a score costs a search). */
  async function scoreTags(tags: string[]) {
    const scores = await cachedScores(tags.map(normalize));
    return tags.map((tag) => ({ tag, score: scores.get(normalize(tag))?.overall ?? null }));
  }

  /** Tags with their overall score where one is known (searched in the last 24 hours, or saved), the best first, then the rest in their order, as many as fit in YouTube's limit together. Free. */
  async function rankTags(raw: unknown): Promise<{ tag: string; score: number | null }[]> {
    if (!Array.isArray(raw) || raw.length > MAX_RANKED || !raw.every((t) => typeof t === 'string' && t.length <= 100)) throw new InputError(`Send at most ${MAX_RANKED} tags of at most 100 characters.`);
    const kept = new Map((await saved()).map((k) => [k.keyword, k.score?.overall ?? null]));
    const ranked = (await scoreTags(raw)).map(({ tag, score }) => ({ tag, score: score ?? kept.get(normalize(tag)) ?? null }))
      .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
    const fit = new Set(addTags([], ranked.map((r) => r.tag)));
    return ranked.filter((r) => fit.has(r.tag));
  }

  /** Whether a keyword was searched in the last 24 hours, so scoring it is free. */
  const isSearched = async (keyword: string) => (await searches.cached('search:' + keyword)) !== null;

  return {
    search, list, bulk, scoreBulk, save, saved, unsave, rank, scoreTags, rankTags, suggestions, cachedScores, isSearched, score,
  };
}

export type Keywords = ReturnType<typeof createKeywords>;
