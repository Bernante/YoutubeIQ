import { reason } from './alerts.ts';
import type { Store } from './store.ts';

const HOUR = 3_600_000, DAY = 24 * HOUR;
const KEPT_MS = 30 * DAY; // YouTube's storage rule (DECISIONS #7)
const EFFECT_DAYS = 3;
const MIN_VIEWS = 100; // with fewer views before a change, chance decides the percentage
const AT_ONCE = 10, TIMEOUT_MS = 10_000, MAX_PICTURE = 200 * 1024;
const NEWEST = 20; // changes shown of each kind: each picture change is two pictures, and some channels change them all the time
const PER_INSERT = 50; // a picture is about 16 KB as text

type Kind = 'title' | 'thumbnail';
type Look = { video_id: string; kind: Kind; value: string; mark: string | null };
export type Check = { takenAt: string; views: number };
type Rate = { middle: number; hours: number; perHour: number };

/** Mean of `value`, each rate counting for as long as it lasted. */
const mean = (rates: Rate[], value: (r: Rate) => number) => rates.reduce((sum, r) => sum + value(r) * r.hours, 0) / rates.reduce((sum, r) => sum + r.hours, 0);

/**
 * How many percent views per hour moved after a change: up to 3 days after against up to 3 days before, whole days
 * only, so the time of day doesn't count as an effect. A video already slowing down is compared with where it was heading: 0.6 of its own decay (never faster than halving every 24 hours)
 * over the time between the two. The check that found the change is left out, because its hours are part old, part new.
 * Null without a full day of view checks on both sides, or with too few views (docs/calibration.md).
 */
function vphChange(changedAt: string, checks: Check[]): number | null {
  const changed = Date.parse(changedAt);
  const rates = checks.slice(1).flatMap((check, i): Rate[] => {
    const from = Date.parse(checks[i].takenAt), to = Date.parse(check.takenAt), hours = (to - from) / HOUR;
    return hours > 0 && to !== changed ? [{ middle: (from + to) / 2, hours, perHour: Math.max(0, check.views - checks[i].views) / hours }] : [];
  });
  const lastBefore = checks.findLast((c) => Date.parse(c.takenAt) < changed);
  if (!lastBefore) return null;
  const until = Date.parse(lastBefore.takenAt);
  const wholeDays = (ms: number) => Math.min(EFFECT_DAYS, Math.floor(ms / DAY)) * DAY;
  const back = wholeDays(until - Date.parse(checks[0].takenAt)), ahead = wholeDays(Date.parse(checks.at(-1)!.takenAt) - changed);
  const before = rates.filter((r) => r.middle < until && r.middle > until - back);
  const after = rates.filter((r) => r.middle > changed && r.middle < changed + ahead);
  if (!before.length || !after.length || before.reduce((sum, r) => sum + r.perHour * r.hours, 0) < MIN_VIEWS) return null;

  let baseline = mean(before, (r) => r.perHour);
  const viewed = before.filter((r) => r.perHour > 0);
  if (viewed.length >= 4) {
    // Least-squares slope of log(views per hour) over time.
    const x = mean(viewed, (r) => r.middle), y = mean(viewed, (r) => Math.log(r.perHour));
    const spread = mean(viewed, (r) => (r.middle - x) ** 2);
    const slope = spread ? mean(viewed, (r) => (r.middle - x) * (Math.log(r.perHour) - y)) / spread : 0;
    const decay = Math.min(0, Math.max(slope, Math.log(0.5) / DAY));
    baseline *= Math.exp(0.6 * decay * (mean(after, (r) => r.middle) - mean(before, (r) => r.middle)));
  }
  return baseline > 0 ? Math.round((mean(after, (r) => r.perHour) / baseline - 1) * 100) : null;
}

/** The titles and thumbnails of the videos we follow, as our view checks find them. */
export function createVideoLooks(deps: { store: Store; fetch: typeof globalThis.fetch; now: () => Date }) {
  const { store } = deps;

  /** The picture at `url`, or null when it is the one with `mark` or the video has none. Throws when it can't be read. */
  async function picture(url: string, mark: string | null) {
    const res = await deps.fetch(url, { headers: mark ? { 'if-none-match': mark } : {}, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (res.status === 304 || res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer()), type = res.headers.get('content-type') ?? '';
    if (!/^image\/[\w.+-]+$/.test(type) || bytes.length > MAX_PICTURE) throw new Error('not a small picture');
    return { value: `data:${type};base64,${bytes.toString('base64')}`, mark: res.headers.get('etag') };
  }

  /**
   * Stores each video's title and thumbnail when it differs from the last one stored. A thumbnail that can't be read is
   * tried again at the next check; when a whole group fails, the rest is not asked and the job is told.
   */
  async function record(videos: { id: string; title: string; thumbnail: string | null }[], seenAt: string) {
    if (!videos.length) return;
    // Titles whole, pictures only by their mark: hundreds of pictures would be megabytes at every check.
    const rows = await store.all<{ video_id: string; kind: Kind; title: string | null; mark: string | null }>(`
      SELECT DISTINCT ON (video_id, kind) video_id, kind, mark, CASE WHEN kind = 'title' THEN value END AS title
      FROM video_looks WHERE video_id IN (SELECT jsonb_array_elements_text($1::text::jsonb))
      ORDER BY video_id, kind, seen_at DESC`, [JSON.stringify(videos.map((v) => v.id))]);
    const last = new Map(rows.map((r) => [r.kind + r.video_id, r]));

    const fresh: Look[] = videos.filter((v) => last.get('title' + v.id)?.title !== v.title)
      .map((v) => ({ video_id: v.id, kind: 'title', value: v.title, mark: null }));
    let down: string | null = null;
    const pictured = videos.filter((v) => v.thumbnail);
    for (let i = 0; i < pictured.length && !down; i += AT_ONCE) {
      const group = pictured.slice(i, i + AT_ONCE);
      const found = await Promise.allSettled(group.map((v) => picture(v.thumbnail!, last.get('thumbnail' + v.id)?.mark ?? null)));
      for (const [n, result] of found.entries()) {
        const id = group[n].id;
        if (result.status === 'fulfilled' && result.value) {
          // YouTube sometimes serves the same picture anew: a new mark, no change.
          const same = last.has('thumbnail' + id) && await store.run(`
            UPDATE video_looks SET mark = $1 WHERE video_id = $2 AND kind = 'thumbnail' AND value = $3
              AND seen_at = (SELECT MAX(seen_at) FROM video_looks WHERE video_id = $2 AND kind = 'thumbnail')`, [result.value.mark, id, result.value.value]);
          if (!same) fresh.push({ video_id: id, kind: 'thumbnail', ...result.value });
        }
      }
      const failed = found.filter((r) => r.status === 'rejected');
      if (failed.length === AT_ONCE) down = reason(failed[0].reason);
    }
    for (let i = 0; i < fresh.length; i += PER_INSERT) {
      await store.run(`
        INSERT INTO video_looks (video_id, kind, seen_at, value, mark)
        SELECT r.video_id, r.kind, $2, r.value, r.mark FROM jsonb_to_recordset($1::text::jsonb) AS r (video_id text, kind text, value text, mark text)
        JOIN videos v ON v.id = r.video_id
        ON CONFLICT DO NOTHING`, [JSON.stringify(fresh.slice(i, i + PER_INSERT)), seenAt]);
    }
    if (down) throw new Error(`Thumbnails could not be read (${down}).`);
  }

  /**
   * A video's title and thumbnail changes (the newest 20 of each) of the last 30 days, newest first, with their effect on views per hour,
   * its thumbnail now, and since when we have watched each (null: no thumbnail read yet).
   */
  async function changes(videoId: string, checks: Check[]) {
    const kept = new Date(deps.now().getTime() - KEPT_MS).toISOString();
    const looks = await store.all<{ kind: Kind; seen_at: string; value: string; first: string }>(`
      SELECT kind, seen_at, value, first FROM (
        SELECT kind, seen_at, value, MIN(seen_at) OVER (PARTITION BY kind) AS first, ROW_NUMBER() OVER (PARTITION BY kind ORDER BY seen_at DESC) AS nth
        FROM video_looks WHERE video_id = $1) l
      WHERE nth <= $2 ORDER BY seen_at`, [videoId, NEWEST + 1]);
    const of = (kind: Kind) => looks.filter((l) => l.kind === kind);
    const since = (kind: Kind) => { const first = of(kind)[0]?.first; return first === undefined ? null : first > kept ? first : kept; };
    return {
      changes: (['title', 'thumbnail'] as const).flatMap((kind) => of(kind).slice(1).map((look, i) => ({
        kind, changedAt: look.seen_at, before: of(kind)[i].value, after: look.value, vphChange: vphChange(look.seen_at, checks),
      }))).filter((c) => c.changedAt >= kept).sort((a, b) => b.changedAt.localeCompare(a.changedAt)),
      thumbnail: of('thumbnail').at(-1)?.value ?? null,
      since: { title: since('title'), thumbnail: since('thumbnail') },
    };
  }

  return { record, changes };
}

export type VideoLooks = ReturnType<typeof createVideoLooks>;
export type Looks = Awaited<ReturnType<VideoLooks['changes']>>;
