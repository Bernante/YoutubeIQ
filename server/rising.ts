import { myId } from './accounts.ts';
import { InputError } from './channels.ts';
import { currentScore, normalize, SCORE_KEY, scoreKeyword, wordCount, type KeywordScore } from './keywords.ts';
import { pacificDay } from './pacific.ts';
import type { Store } from './store.ts';
import type { VideoInfo, YouTube } from './youtube.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const MIN_HOURS = 12; // between two counts: YouTube adds views in batches, so a short gap says nothing about an hour
const TOP = 10; // the top 10 results of a keyword's search, as Demand uses
const KEEP_DAYS = 30; // YouTube's storage rule; also how long a keyword stays followed after its last search or chart
const CHART_KEYWORDS = 300; // vidIQ asks keyword_trends for limit=300
const MIN_CHART_VIDEOS = 2; // a tag on one video is that video, not a trend
const MAX_TAG_WORDS = 4;
const MAX_TAG_LENGTH = 60;

/** vidIQ's pickers (chunk q4J2DFr1): All keywords or my niche; daily or weekly growth (monthly needs 60 days, #7). */
export const RISING_SCOPES = ['all', 'niche'] as const;
export const RISING_PERIODS = { day: 1, week: 7 } as const;
/** vidIQ's language picker; `all` = any. */
export const RISING_LANGUAGES = ['all', 'en', 'ru', 'es', 'pt', 'ar', 'hi', 'it', 'ja', 'ko', 'tr'] as const;
export type RisingQuery = {
  scope: (typeof RISING_SCOPES)[number]; period: keyof typeof RISING_PERIODS;
  language: (typeof RISING_LANGUAGES)[number]; topic: string | null;
};

/** One of `allowed`, its first when the query leaves it out; anything else is a 400. */
function choice<T extends string>(q: URLSearchParams, name: string, allowed: readonly T[]): T {
  const raw = q.get(name) || allowed[0];
  if (!(allowed as readonly string[]).includes(raw)) throw new InputError(`${name} must be ${allowed.join(', ')}`);
  return raw as T;
}

/** The page's pickers; like vidIQ: All keywords in English, any topic. Weekly until a monthly view is possible. */
export function parseRisingQuery(q: URLSearchParams): RisingQuery {
  return {
    scope: choice(q, 'scope', RISING_SCOPES),
    period: choice(q, 'period', ['week', 'day'] as const),
    language: choice(q, 'language', ['en', ...RISING_LANGUAGES.filter((l) => l !== 'en')]),
    topic: q.get('topic') || null,
  };
}

/** Where a niche keyword comes from, one each: Saved wins over For you, For you over a plain search. */
export type RisingSource = 'saved' | 'for-you' | 'searched';

/** YouTube's US video categories: our stand-in for vidIQ's topics. */
const CATEGORY_NAMES: Record<string, string> = {
  1: 'Film & Animation', 2: 'Autos & Vehicles', 10: 'Music', 15: 'Pets & Animals', 17: 'Sports', 19: 'Travel & Events',
  20: 'Gaming', 22: 'People & Blogs', 23: 'Comedy', 24: 'Entertainment', 25: 'News & Politics', 26: 'Howto & Style',
  27: 'Education', 28: 'Science & Technology', 29: 'Nonprofits & Activism',
};

type Snapshot = { video_id: string; day: string; views: number; published_at: string; taken_at: string | null };
/** One daily count: its Pacific day and when it ran. */
type Count = { day: string; at: number };

/** `day` minus `n` days, both Pacific YYYY-MM-DD. */
const daysBefore = (day: string, n: number) => new Date(Date.parse(day) - n * DAY).toISOString().slice(0, 10);
const round1 = (x: number) => Math.round(x * 10) / 10;
const change = (now: number, before: number) => (before > 0 ? round1(((now - before) / before) * 100) : null);

/** A video's views on `day`: its latest snapshot by then; 0 if it came out after that day; undefined if unknown. */
function viewsOn(snaps: Snapshot[], day: string): number | undefined {
  let views: number | undefined;
  for (const s of snaps) if (s.day <= day) views = s.views; // snaps are sorted by day
  if (views !== undefined || !snaps.length) return views;
  return pacificDay(new Date(snaps[0].published_at)) > day ? 0 : undefined;
}

/** When a day's views were counted; counts from before migration 012 may have no time: noon Pacific. */
const countedAt = (day: string, takenAt: string | null) => Date.parse(takenAt ?? day + 'T20:00:00Z');

/** A video's views at `count` and when they were read: 0 if it came out later; undefined if that count missed it (it wasn't followed then). */
function viewsAt(snaps: Snapshot[], count: Count): { views: number; at: number } | undefined {
  const snap = snaps.find((s) => s.day === count.day);
  if (snap) return { views: snap.views, at: countedAt(snap.day, snap.taken_at) };
  return snaps.length && Date.parse(snaps[0].published_at) > count.at ? { views: 0, at: count.at } : undefined;
}

/** Each video's views per hour up to `counts[i]`, since the last count at least MIN_HOURS before; undefined where one of the two missed it. */
function hourly(videos: Snapshot[][], counts: Count[], i: number): (number | undefined)[] {
  const to = counts[i], from = to && counts.findLast((c) => c.at <= to.at - MIN_HOURS * HOUR);
  return videos.map((snaps) => {
    const a = from && viewsAt(snaps, from), b = from && viewsAt(snaps, to);
    return a && b ? ((b.views - a.views) * HOUR) / (b.at - a.at) : undefined;
  });
}

const sum = (list: number[]) => list.reduce((s, x) => s + x, 0);

/**
 * A keyword's numbers up to the last of `counts`. Growth %: views gained in the last `days` against the `days` before
 * (only videos known on all three days count); null while it is followed for less than 2 x `days`.
 * VPH: views per hour between the last two counts (12 hours apart or more); its growth: against 7 days before, over the videos known both times,
 * so a changed top 10 is not growth; history: VPH at each count, with how many of the videos it covers.
 */
export function measure(videos: Snapshot[][], counts: Count[], since: string, days: number) {
  const latest = counts.at(-1)?.day ?? since;
  const collecting = since > daysBefore(latest, 2 * days);
  const [end, mid, start] = [0, days, 2 * days].map((n) => daysBefore(latest, n));
  let last = 0, before = 0;
  for (const snaps of videos) {
    const [a, b, c] = [start, mid, end].map((d) => viewsOn(snaps, d));
    if (a === undefined || b === undefined || c === undefined) continue;
    last += c - b;
    before += b - a;
  }
  const history = counts.flatMap(({ day }, i) => {
    if (day < since) return [];
    const known = hourly(videos, counts, i).filter((x) => x !== undefined);
    return [{ day, vph: known.length ? Math.round(sum(known)) : null, videos: known.length }];
  });
  const now = hourly(videos, counts, counts.length - 1);
  const weekAgo = hourly(videos, counts, counts.findLastIndex((c) => c.day <= daysBefore(latest, 7)));
  const both = now.flatMap((x, i) => (x === undefined || weekAgo[i] === undefined ? [] : [[x, weekAgo[i]]]));
  const vph = history.at(-1)?.vph ?? null, vphBefore = sum(both.map(([, x]) => x));
  return {
    growth: collecting ? null : change(last, before),
    collecting, since, vph,
    vphGrowth: vph === null || vphBefore < 1 ? null : change(sum(both.map(([x]) => x)), vphBefore), history, // from under 1 an hour: noise
  };
}

/** The most common value, or null. */
function mostCommon(values: (string | null)[]): string | null {
  const counts = new Map<string, number>();
  for (const v of values) if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
}

/** Tags shared by 2+ chart videos, most shared first (then most viewed): each with its most viewed 10 videos. */
function chartKeywords(videos: { id: string; tags: string; views: number }[]): Map<string, string[]> {
  const byTag = new Map<string, { id: string; views: number }[]>();
  for (const v of videos) {
    const tags = new Set((JSON.parse(v.tags) as string[]).map(normalize));
    for (const tag of tags) {
      if (!tag || tag.length > MAX_TAG_LENGTH || wordCount(tag) > MAX_TAG_WORDS) continue;
      byTag.set(tag, [...(byTag.get(tag) ?? []), { id: v.id, views: v.views }]);
    }
  }
  const views = (list: { views: number }[]) => sum(list.map((v) => v.views));
  const shared = [...byTag].filter(([, list]) => list.length >= MIN_CHART_VIDEOS)
    .sort((a, b) => b[1].length - a[1].length || views(b[1]) - views(a[1]) || a[0].localeCompare(b[0])).slice(0, CHART_KEYWORDS);
  return new Map(shared.map(([tag, list]) => [tag, list.sort((a, b) => b.views - a.views).slice(0, TOP).map((v) => v.id)]));
}

type Row = {
  keyword: string; video_ids: string | null; first_at: string | null; saved: boolean; topic: string | null;
  cached: string | null; saved_score: string | null; idea_score: string | null;
};
type ChartRow = { keyword: string; video_ids: string; first_at: string; score: string; language: string | null; category: string | null };

/**
 * Keywords > Rising (docs/keywords-rea.md, DECISIONS #25). vidIQ ranks keywords by its own search estimates across
 * YouTube, which nobody else gets. Ours counts views daily instead: All keywords are tags shared by videos on YouTube's
 * US trending charts; Niche keywords are my channel's Saved ones, For you ideas and those searched in the last 30 days, each
 * measured on its search's top 10. A top 10 is good for 30 days after its search (YouTube's storage rule, and it goes
 * stale): a Saved keyword not searched since waits for a new search, as no search.list is spent here.
 */
export function createRising(deps: { store: Store; youtube: YouTube; now: () => Date }) {
  const { store } = deps;
  const cutoff = () => new Date(deps.now().getTime() - KEEP_DAYS * DAY).toISOString();

  /** Niche: my channel's Saved keywords, For you ideas and those searched in the last 30 days; `video_ids` null: no recent top 10. */
  const niche = () => store.all<Row>(`
    WITH known AS (
      SELECT k.keyword FROM rising_keywords k JOIN channel_searches m ON m.channel_id = $3 AND m.cache_key = 'search:' || k.keyword AND m.searched_at >= $1
        WHERE k.kind = 'niche' AND k.ids_at >= $1
      UNION SELECT keyword FROM channel_keywords WHERE channel_id = $3
      UNION SELECT keyword FROM for_you_ideas WHERE channel_id = $3)
    SELECT known.keyword, r.video_ids, r.first_at, s.keyword IS NOT NULL AS saved, f.topic,
      k.payload AS cached, s.score AS saved_score, f.score AS idea_score
    FROM known
    LEFT JOIN rising_keywords r ON r.kind = 'niche' AND r.keyword = known.keyword AND r.ids_at >= $1
    LEFT JOIN channel_keywords s ON s.channel_id = $3 AND s.keyword = known.keyword
    LEFT JOIN for_you_ideas f ON f.channel_id = $3 AND f.keyword = known.keyword
    LEFT JOIN keyword_cache k ON k.cache_key = $2 || known.keyword`, [cutoff(), SCORE_KEY, myId()]);
  /** The top 10s of every channel's niche keywords: the daily count is for all of them at once. */
  const nicheTops = () => store.all<{ video_ids: string }>(`SELECT video_ids FROM rising_keywords WHERE kind = 'niche' AND ids_at >= $1`, [cutoff()]);
  const charted = () => store.all<ChartRow>(`SELECT keyword, video_ids, first_at, score, language, category
    FROM rising_keywords WHERE kind = 'chart' AND ids_at >= $1`, [cutoff()]);
  const ids = (json: string | null): string[] => (json ? JSON.parse(json) : []);

  /** Each niche keyword's newest top 10 from the search cache (the Keywords page, rank checker and For you search through it). */
  async function followSearches() {
    const searches = await store.all<{ cache_key: string; payload: string; fetched_at: string }>(
      `SELECT cache_key, payload, fetched_at FROM keyword_cache WHERE cache_key LIKE 'search:%'`);
    for (const s of searches) {
      const found: unknown = JSON.parse(s.payload)?.ids;
      if (!Array.isArray(found)) continue;
      await store.run(`INSERT INTO rising_keywords (kind, keyword, video_ids, ids_at, first_at) VALUES ('niche', $1, $2, $3, $3)
        ON CONFLICT (kind, keyword) DO UPDATE SET video_ids = excluded.video_ids, ids_at = excluded.ids_at
        WHERE rising_keywords.ids_at < excluded.ids_at`, [s.cache_key.slice('search:'.length), JSON.stringify(found.slice(0, TOP)), s.fetched_at]);
    }
  }

  /** Today's chart keywords, scored with ticket 08's formulas on their own chart videos (no search). */
  async function followCharts(trending: Map<string, string[]>, byId: Map<string, VideoInfo>, at: string) {
    await store.transaction(async (tx) => {
      for (const [keyword, list] of trending) {
        const videos = list.flatMap((id) => byId.get(id) ?? []);
        if (!videos.length) continue;
        const score = scoreKeyword(keyword, list.length, videos, null, deps.now());
        const language = mostCommon(videos.map((v) => v.language?.split('-')[0].toLowerCase() ?? null));
        await tx.run(`INSERT INTO rising_keywords (kind, keyword, video_ids, ids_at, first_at, score, language, category)
          VALUES ('chart', $1, $2, $3, $3, $4, $5, $6)
          ON CONFLICT (kind, keyword) DO UPDATE SET video_ids = excluded.video_ids, ids_at = excluded.ids_at,
            score = excluded.score, language = excluded.language, category = excluded.category`,
        [keyword, JSON.stringify(list), at, JSON.stringify(score), language, mostCommon(videos.map((v) => v.categoryId))]);
      }
    });
  }

  /** The daily step: one videos.list per 50 videos of all followed keywords (1 unit each). No search.list. */
  async function snapshot() {
    await followSearches();
    const trending = chartKeywords(await store.all('SELECT id, tags, views FROM chart_videos'));
    const all = [...new Set([...(await nicheTops()).flatMap((r) => ids(r.video_ids)), ...[...trending.values()].flat(),
      ...(await charted()).flatMap((r) => ids(r.video_ids))])];
    if (!all.length) return;
    const at = deps.now().toISOString(), day = pacificDay(new Date(at));
    const videos = await deps.youtube.getVideos(all);
    await store.transaction(async (tx) => {
      for (const v of videos) {
        await tx.run(`INSERT INTO rising_views (video_id, day, views, published_at, taken_at) VALUES ($1, $2, $3, $4, $5)
          ON CONFLICT (video_id, day) DO UPDATE SET views = excluded.views, taken_at = excluded.taken_at`, [v.id, day, v.views, v.publishedAt, at]);
      }
    });
    await followCharts(trending, new Map(videos.map((v) => [v.id, v])), at);
  }

  /** Every daily count of the last 30 days. */
  const allCounts = async (): Promise<Count[]> =>
    (await store.all<{ day: string; at: string | null }>('SELECT day, max(taken_at) AS at FROM rising_views GROUP BY day ORDER BY day'))
      .map(({ day, at }) => ({ day, at: countedAt(day, at) }));

  /**
   * A searched keyword's views per hour, now and day by day, from the daily counts (no search). `since`: followed since
   * that day, null when it isn't followed; `collecting`: two counts of the same videos are still needed.
   */
  async function trend(raw: string) {
    const keyword = normalize(raw);
    // Searched since the last daily job: followed from tonight's count on.
    const row = await store.get<{ video_ids: string; first_at: string }>(
      `SELECT video_ids, first_at FROM rising_keywords WHERE kind = 'niche' AND keyword = $1 AND ids_at >= $2`, [keyword, cutoff()])
      ?? await store.get<{ video_ids: string; first_at: string }>(
        `SELECT payload::jsonb ->> 'ids' AS video_ids, fetched_at AS first_at FROM keyword_cache WHERE cache_key = $1 AND fetched_at >= $2`, ['search:' + keyword, cutoff()]);
    const top = ids(row?.video_ids ?? null).slice(0, TOP);
    if (!row || !top.length) return { keyword, since: null, collecting: false, vph: null, vphGrowth: null, videos: 0, history: [] };
    const snaps = await store.all<Snapshot>(`SELECT video_id, day, views, published_at, taken_at FROM rising_views
      WHERE video_id IN (SELECT jsonb_array_elements_text($1::text::jsonb)) ORDER BY day`, [JSON.stringify(top)]);
    const byVideo = Map.groupBy(snaps, (s) => s.video_id);
    const { since, vph, vphGrowth, history } = measure(top.map((id) => byVideo.get(id) ?? []), await allCounts(), pacificDay(new Date(row.first_at)), RISING_PERIODS.week);
    return { keyword, since, collecting: vph === null, vph, vphGrowth, videos: top.length, history };
  }

  /** The Rising list, fastest growing first; keywords still collecting or waiting for a search after those. */
  async function page(q: RisingQuery) {
    const snaps = await store.all<Snapshot>('SELECT video_id, day, views, published_at, taken_at FROM rising_views ORDER BY day');
    const byVideo = Map.groupBy(snaps, (s) => s.video_id);
    const counts = await allCounts();
    const numbers = (videoIds: string[], firstAt: string) =>
      measure(videoIds.map((id) => byVideo.get(id) ?? []), counts, pacificDay(new Date(firstAt)), RISING_PERIODS[q.period]);
    const waiting = { growth: null, collecting: false, since: null, vph: null, vphGrowth: null, history: [] };

    let topics: { id: string; name: string; count: number }[] = [];
    let rows;
    if (q.scope === 'niche') {
      rows = (await niche()).map((r) => ({
        keyword: r.keyword, source: (r.saved ? 'saved' : r.topic !== null ? 'for-you' : 'searched') as RisingSource,
        topic: r.topic, words: wordCount(r.keyword),
        // Its latest score: the cache keeps it 30 days (fresh for 24 hours); Saved and For you keep their own copy.
        score: currentScore(r.cached) ?? currentScore(r.saved_score) ?? currentScore(r.idea_score),
        needsSearch: r.video_ids === null,
        ...(r.video_ids === null || r.first_at === null ? waiting : numbers(ids(r.video_ids), r.first_at)),
      }));
    } else {
      const inLanguage = (await charted()).filter((r) => q.language === 'all' || r.language === q.language);
      const counts = Map.groupBy(inLanguage.filter((r) => r.category), (r) => r.category!);
      topics = [...counts].map(([id, list]) => ({ id, name: CATEGORY_NAMES[id] ?? `Category ${id}`, count: list.length }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 10);
      rows = inLanguage.filter((r) => !q.topic || r.category === q.topic).map((r) => ({
        keyword: r.keyword, source: null, topic: r.category ? CATEGORY_NAMES[r.category] ?? null : null,
        words: wordCount(r.keyword), score: JSON.parse(r.score) as KeywordScore, needsSearch: false,
        ...numbers(ids(r.video_ids), r.first_at),
      }));
    }
    rows.sort((a, b) => (b.growth ?? -Infinity) - (a.growth ?? -Infinity) || a.keyword.localeCompare(b.keyword));
    return { keywords: rows, topics, latest: counts.at(-1)?.day ?? null };
  }

  /** The followed keyword whose views per hour grew most in 7 days, for the Trending Keyword card; null while none grew. */
  async function trending() {
    const { keywords } = await page({ scope: 'niche', period: 'week', language: 'all', topic: null });
    const best = keywords.filter((r) => r.score && (r.vphGrowth ?? 0) > 0).sort((a, b) => b.vphGrowth! - a.vphGrowth!)[0];
    return { trending: best ? { keyword: best.keyword, score: best.score, vph: best.vph, growth: best.vphGrowth, history: best.history } : null };
  }

  return { snapshot, page, trend, trending };
}

export type Rising = ReturnType<typeof createRising>;
