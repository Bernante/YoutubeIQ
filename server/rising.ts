import { currentScore, SCORE_KEY, wordCount } from './keywords.ts';
import { pacificDay } from './pacific.ts';
import type { Store } from './store.ts';
import type { YouTube } from './youtube.ts';

const DAY = 86_400_000;
const TOP = 10; // the top 10 results of a keyword's search, as Demand uses
const WEEK = 7;
const KEEP_DAYS = 30; // YouTube's storage rule; also how long a keyword only searched stays followed

/** Where a Rising keyword comes from, one each: Saved wins over For you, For you over a plain search. */
export const RISING_SOURCES = ['saved', 'for-you', 'searched'] as const;
export type RisingSource = (typeof RISING_SOURCES)[number];

type Snapshot = { video_id: string; day: string; views: number; published_at: string };

/** `day` minus `n` days, both Pacific YYYY-MM-DD. */
const daysBefore = (day: string, n: number) => new Date(Date.parse(day) - n * DAY).toISOString().slice(0, 10);
const round1 = (x: number) => Math.round(x * 10) / 10;

/** A video's views on `day`: its latest snapshot by then; 0 if it came out after that day; undefined if unknown. */
function viewsOn(snaps: Snapshot[], day: string): number | undefined {
  let views: number | undefined;
  for (const s of snaps) if (s.day <= day) views = s.views; // snaps are sorted by day
  if (views !== undefined || !snaps.length) return views;
  return pacificDay(new Date(snaps[0].published_at)) > day ? 0 : undefined;
}

/**
 * Growth % of a keyword: (views its top 10 gained in the last 7 days - views gained in the 7 days before) / the
 * latter * 100, up to `latest`, the last daily snapshot. Null until it has 14 days of snapshots (`collecting`), or
 * when the 7 days before gained nothing. Only videos whose views are known on all three days count.
 */
export function growthOf(videos: Snapshot[][], latest: string) {
  const since = videos.flatMap((s) => s.slice(0, 1).map((x) => x.day)).sort()[0] ?? null;
  const collecting = since === null || since > daysBefore(latest, 2 * WEEK);
  let last = 0, before = 0;
  for (const snaps of videos) {
    const [end, mid, start] = [0, WEEK, 2 * WEEK].map((n) => viewsOn(snaps, daysBefore(latest, n)));
    if (end === undefined || mid === undefined || start === undefined) continue;
    last += end - mid;
    before += mid - start;
  }
  const growth = collecting || before <= 0 ? null : round1(((last - before) / before) * 100);
  return { growth, since, collecting };
}

type Row = { keyword: string; video_ids: string | null; saved: boolean; topic: string | null; cached: string | null; saved_score: string | null; idea_score: string | null };

/**
 * Keywords > Rising, our own measure (docs/keywords-rea.md): vidIQ ranks by its search estimates across YouTube,
 * which nobody else gets. We follow the keywords we know (Saved, For you ideas, searched in the last 30 days), take
 * the views of each one's top 10 videos daily, and rank by how much faster they grew this week than the week before.
 * A top 10 is good for 30 days after its search (YouTube's storage rule, and it goes stale): a Saved keyword not
 * searched since waits for a new search, as no search.list is spent here.
 */
export function createRising(deps: { store: Store; youtube: YouTube; now: () => Date }) {
  const { store } = deps;
  const cutoff = () => new Date(deps.now().getTime() - KEEP_DAYS * DAY).toISOString();

  /** Saved keywords, For you ideas and those searched in the last 30 days; `video_ids` null: no top 10 that recent. */
  const followed = () => store.all<Row>(`
    WITH known AS (
      SELECT keyword FROM rising_keywords WHERE ids_at >= $1
      UNION SELECT keyword FROM saved_keywords
      UNION SELECT keyword FROM for_you_ideas)
    SELECT known.keyword, r.video_ids, s.keyword IS NOT NULL AS saved, f.topic, k.payload AS cached, s.score AS saved_score, f.score AS idea_score
    FROM known
    LEFT JOIN rising_keywords r ON r.keyword = known.keyword AND r.ids_at >= $1
    LEFT JOIN saved_keywords s ON s.keyword = known.keyword
    LEFT JOIN for_you_ideas f ON f.keyword = known.keyword
    LEFT JOIN keyword_cache k ON k.cache_key = $2 || known.keyword`, [cutoff(), SCORE_KEY]);
  const topTen = (r: Row): string[] => (r.video_ids ? JSON.parse(r.video_ids) : []);

  /**
   * The daily step: every keyword's newest top 10 from the search cache (the Keywords page, the rank checker and
   * For you all search through it), then one videos.list per 50 videos (1 unit each). No search.list.
   */
  async function snapshot() {
    const searches = await store.all<{ cache_key: string; payload: string; fetched_at: string }>(
      `SELECT cache_key, payload, fetched_at FROM keyword_cache WHERE cache_key LIKE 'search:%'`);
    for (const s of searches) {
      const ids: unknown = JSON.parse(s.payload)?.ids;
      if (!Array.isArray(ids)) continue;
      await store.run(`INSERT INTO rising_keywords (keyword, video_ids, ids_at) VALUES ($1, $2, $3)
        ON CONFLICT (keyword) DO UPDATE SET video_ids = excluded.video_ids, ids_at = excluded.ids_at
        WHERE rising_keywords.ids_at < excluded.ids_at`, [s.cache_key.slice('search:'.length), JSON.stringify(ids.slice(0, TOP)), s.fetched_at]);
    }
    const ids = [...new Set((await followed()).flatMap(topTen))];
    if (!ids.length) return;
    const day = pacificDay(deps.now());
    const videos = await deps.youtube.getVideos(ids);
    await store.transaction(async (tx) => {
      for (const v of videos) {
        await tx.run(`INSERT INTO rising_views (video_id, day, views, published_at) VALUES ($1, $2, $3, $4)
          ON CONFLICT (video_id, day) DO UPDATE SET views = excluded.views`, [v.id, day, v.views, v.publishedAt]);
      }
    });
  }

  /** The Rising list, fastest growing first; keywords still collecting or waiting for a search after those. */
  async function page(source: RisingSource | null) {
    const snaps = await store.all<Snapshot>('SELECT video_id, day, views, published_at FROM rising_views ORDER BY day');
    const byVideo = Map.groupBy(snaps, (s) => s.video_id);
    const latest = snaps.at(-1)?.day ?? pacificDay(deps.now());
    const rows = (await followed()).map((r) => {
      // Its latest score: the cache keeps it 30 days (fresh for 24 hours); Saved and For you keep their own copy.
      const score = currentScore(r.cached) ?? currentScore(r.saved_score) ?? currentScore(r.idea_score);
      return {
        keyword: r.keyword, source: (r.saved ? 'saved' : r.topic !== null ? 'for-you' : 'searched') as RisingSource,
        topic: r.topic, words: wordCount(r.keyword), score,
        ...(r.video_ids === null ? { growth: null, since: null, collecting: false, needsSearch: true }
          : { ...growthOf(topTen(r).map((id) => byVideo.get(id) ?? []), latest), needsSearch: false }),
      };
    });
    const list = rows.filter((r) => !source || r.source === source);
    list.sort((a, b) => (b.growth ?? -Infinity) - (a.growth ?? -Infinity) || a.keyword.localeCompare(b.keyword));
    return { keywords: list, latest: snaps.length ? latest : null };
  }

  return { snapshot, page };
}

export type Rising = ReturnType<typeof createRising>;
