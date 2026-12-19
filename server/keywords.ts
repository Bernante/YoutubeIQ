import type { Searches } from './searches.ts';
import { InputError } from './channels.ts';
import { VidiqError, type Vidiq } from './vidiq.ts';
import type { Store } from './store.ts';
import type { VideoInfo, YouTube } from './youtube.ts';

const SUGGEST = 'https://suggestqueries.google.com/complete/search';
const DAY = 86_400_000;
const MONTH_DAYS = 365.25 / 12;

/** Scores for one keyword, from YouTube's top 10 results for it (docs/keywords-rea.md). */
export type KeywordScore = {
  keyword: string;
  words: number;
  /** vidIQ's own numbers (DECISIONS #27); absent: youtubeIQ's own formulas. */
  source?: 'vidiq';
  /** YouTube's total result estimate for the phrase (own numbers only). */
  results: number | null;
  /** Views of the top results, summed (own numbers only). */
  topViews: number | null;
  /** vidIQ's estimated monthly searches; own numbers: views per month of the top results, our stand-in. */
  demand: number;
  volume: number;
  competition: number;
  overall: number;
  /** YouTube's autocomplete knows fewer than 10 phrases for it: vidIQ shows 0 searches for such keywords. */
  rare: boolean;
  updatedAt: string;
};

/** A saved score, unless it comes from the formula before ticket 15 (those have no `rare`). */
export function currentScore(stored: string | null): KeywordScore | null {
  const score: KeywordScore | null = stored ? JSON.parse(stored) : null;
  return score?.rare === undefined ? null : score;
}

export type Idea = { keyword: string; words: number; score: KeywordScore | null };

const SCORED_RESULTS = 10; // demand looks at the first page of results
const AUTOCOMPLETE_MAX = 10; // YouTube gives 10 ideas for anything people often search for

export const SCORE_KEY = 'kw2:'; // a new name when the formula changes, so old scores aren't reused

const round1 = (x: number) => Math.round(x * 10) / 10;
const clamp = (x: number) => Math.min(100, Math.max(0, x));
export const normalize = (q: string) => q.trim().replace(/\s+/g, ' ').toLowerCase();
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

const RESEARCH = 'vidiq_keyword_research';
const FREE_ROWS = 3; // vidIQ's Free plan shows 3 rows of each list (seen live 2026-12-19)
const MAX_ROWS = 100; // the MCP tool's longest list
const PAGE_ROWS = 300; // vidIQ's page asks for 300 (keyword_search limit=300)
const LISTS: Record<string, { mode: string; field: 'relatedKeywords' | 'matchingTerms' | 'questions'; noun: string }> = {
  related: { mode: 'research', field: 'relatedKeywords', noun: 'related keywords' },
  matching: { mode: 'matching_terms', field: 'matchingTerms', noun: 'matching terms' },
  questions: { mode: 'questions', field: 'questions', noun: 'questions' },
};
export const NOT_CONNECTED = "vidIQ not connected: numbers are youtubeIQ's own";
/** One keyword row of a vidiq_keyword_research reply (`question` in questions mode). */
type VidiqRow = { keyword?: string; question?: string; volume: number; competition: number; overall: number; estimatedMonthlySearch: number; metricsAsOf?: string };
type ResearchData = { seedKeyword?: VidiqRow | null; relatedKeywords?: VidiqRow[]; matchingTerms?: VidiqRow[]; questions?: VidiqRow[] };

/** A vidIQ row as a score: vidIQ's numbers unchanged (the page rounds, as vidIQ's does). */
export function fromVidiq(row: VidiqRow, now: Date): KeywordScore {
  const keyword = normalize(row.keyword ?? row.question ?? '');
  return {
    keyword, words: wordCount(keyword), source: 'vidiq', demand: row.estimatedMonthlySearch, volume: row.volume,
    competition: row.competition, overall: row.overall, rare: row.estimatedMonthlySearch === 0, results: null, topViews: null,
    updatedAt: row.metricsAsOf ?? now.toISOString(),
  };
}

export function createKeywords(deps: {
  store: Store; youtube: YouTube; searches: Searches; vidiq: Pick<Vidiq, 'callTool' | 'peek' | 'connected' | 'cutForPlan'>;
  fetch: typeof globalThis.fetch; now: () => Date;
}) {
  const { store, searches, vidiq } = deps;
  const researchArgs = (keyword: string) => ({ mode: 'research', keyword });
  const widget = (reply: object) => ((reply as { _meta?: { widgetData?: ResearchData } })._meta?.widgetData ?? {});

  /** vidIQ's research reply for a keyword (5 credits, or free from the 24-hour cache) and its seed row as a score. */
  async function vidiqResearch(keyword: string) {
    const reply = await vidiq.callTool(RESEARCH, researchArgs(keyword));
    const data = widget(reply);
    if (!data.seedKeyword) throw new VidiqError(`vidIQ has no numbers for "${keyword}".`);
    return { score: fromVidiq(data.seedKeyword, deps.now()), data, notice: reply.notice };
  }

  /**
   * A score fetched in the last 24 hours, or null. With vidIQ connected, only vidIQ's (from its reply cache: free,
   * never a call), so saved keywords, For you and tags never mix youtubeIQ's numbers into vidIQ's.
   */
  async function cached(keyword: string): Promise<KeywordScore | null> {
    if (!(await vidiq.connected())) return searches.cached<KeywordScore>(SCORE_KEY + keyword);
    const reply = await vidiq.peek(RESEARCH, researchArgs(keyword));
    const seed = reply && widget(reply).seedKeyword;
    return seed ? fromVidiq(seed, deps.now()) : null;
  }

  /** A saved keyword's stored score; with vidIQ connected only a vidIQ one. */
  const stored = async (score: string | null) => {
    const s = currentScore(score);
    return s && (s.source === 'vidiq' || !(await vidiq.connected())) ? s : null;
  };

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

  /** YouTube's top 50 for a keyword: from the last 24 hours, else one search (100 units, 1 of the day's 50). */
  const results = (keyword: string) => searches.search('search:' + keyword, () => deps.youtube.searchVideos(keyword));

  /** From the cache when fresh (costs nothing), else the keyword's search results + one videos.list (1 unit). */
  async function score(keyword: string, ideas: Promise<string[] | null>): Promise<KeywordScore> {
    const scored = await searches.once(SCORE_KEY + keyword, async () => {
      const { total, ids, updatedAt } = await results(keyword);
      const byId = new Map((await deps.youtube.getVideos(ids)).map((v) => [v.id, v]));
      // As old as its search: a score from a rank check's search must not stay longer than that search.
      return { ...scoreKeyword(keyword, total, ids.flatMap((id) => byId.get(id) ?? []), await ideas, deps.now()), updatedAt };
    });
    // A saved keyword keeps its latest score past the cache's cleanup.
    await store.run('UPDATE saved_keywords SET score = $1 WHERE keyword = $2', [JSON.stringify(scored), keyword]);
    return scored;
  }

  /** The typed keyword scored (one search) and its autocomplete ideas, unscored until clicked (vidIQ shows "-"). */
  async function search(raw: string) {
    const keyword = normalize(raw);
    if (await vidiq.connected()) {
      const { score: scored, notice } = await vidiqResearch(keyword);
      await store.run('UPDATE saved_keywords SET score = $1 WHERE keyword = $2', [JSON.stringify(scored), keyword]);
      const related = await vidiqList(keyword, 'related'); // the same research reply: free
      return { keyword: scored, ideas: related.rows.slice(1), more: related.more, searchesLeft: (await searches.limit()).left, ...(notice ? { notice } : {}) };
    }
    const autocomplete = suggestions(keyword);
    const [scored, ideas] = await Promise.all([score(keyword, autocomplete), autocomplete]);
    const seen = new Set([keyword]);
    const list: Idea[] = [];
    for (const s of (ideas ?? []).map(normalize)) {
      if (!s || seen.has(s)) continue;
      seen.add(s);
      list.push({ keyword: s, words: wordCount(s), score: await cached(s) });
    }
    return { keyword: scored, ideas: list, searchesLeft: (await searches.limit()).left, notice: NOT_CONNECTED };
  }

  /**
   * vidIQ's Related, Matching terms or Questions list under the searched keyword, as vidIQ's page shows it: the keyword
   * first, then the list cut to the plan's rows with vidIQ's "Don't miss out on N more ..." line.
   */
  async function vidiqList(raw: string, tab: string) {
    const kind = LISTS[tab];
    if (!kind) throw new InputError('The list is related, matching or questions.');
    if (!(await vidiq.connected())) return { rows: [] as Idea[], more: null, notice: NOT_CONNECTED };
    const keyword = normalize(raw);
    const seed = await vidiqResearch(keyword);
    const reply = kind.mode === 'research' ? seed : { data: widget(await vidiq.callTool(RESEARCH, { mode: kind.mode, keyword, limit: MAX_ROWS })) };
    const all = (reply.data[kind.field] ?? []).map((r) => fromVidiq(r, deps.now())).filter((s) => s.keyword !== keyword);
    const { rows, locked } = await vidiq.cutForPlan(all, FREE_ROWS);
    // vidIQ's page asks for up to 300 rows and the MCP tool gives at most 100: a full list stands for vidIQ's full 300.
    // shortcut: a keyword with 100-299 matches shows 297 more where vidIQ shows fewer; no tool gives vidIQ's total.
    const more = locked && (kind.mode !== 'research' && all.length >= MAX_ROWS ? PAGE_ROWS - FREE_ROWS : locked);
    const idea = (s: KeywordScore): Idea => ({ keyword: s.keyword, words: s.words, score: s });
    return { rows: [seed.score, ...rows].map(idea), more: more ? `Don't miss out on ${more} more ${kind.noun}` : null };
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
      keyword: r.keyword, words: wordCount(r.keyword), score: (await cached(r.keyword)) ?? await stored(r.score),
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

  /** Whether a keyword was searched in the last 24 hours, so scoring it is free. */
  const isSearched = async (keyword: string) => (await searches.cached('search:' + keyword)) !== null;

  return {
    search, list: vidiqList, save, saved, unsave, stored, rank, scoreTags, suggestions, cached, isSearched,
    score: (keyword: string) => score(keyword, suggestions(keyword)),
  };
}

export type Keywords = ReturnType<typeof createKeywords>;
