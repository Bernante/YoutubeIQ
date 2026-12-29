import { InputError } from './channels.ts';
import { createOutlierSearch } from './outlier-search.ts';
import { outlierScores, scoreOf } from './outliers.ts';
import { nextPacificMidnight, pacificDay } from './pacific.ts';
import { QuotaExceededError, type createQuotaLedger } from './quota.ts';
import type { Searches } from './searches.ts';
import { readSetting, writeSetting } from './settings.ts';
import type { Store } from './store.ts';
import { newVideo, snapshotInterval, type Tracker } from './tracker.ts';
import { YouTubeError, type createYouTube } from './youtube.ts';

const HOUR = 3_600_000;
const VIDEO_ID = /^[\w-]{11}$/;
/** One videos.list call takes 50. */
const MAX_IDS = 50;
/** YouTube units a day for all extensions together: what I get, and the most I can set. The site's own jobs need about 1,100 of the 10,000. */
const DEFAULT_UNITS = 2_000, MAX_UNITS = 5_000;
const LIMIT = 'extension_daily_units'; // settings table
/** Where the numbers of videos nobody follows wait, for a day (searches.ts, pruneYouTubeData). */
const NUMBERS = 'badge:', CHANNEL = 'badge-channel:', USUAL = 'badge-usual:';

/** Today's units for the extension. */
export type Units = { used: number; limit: number; resetsAt: string };
/** `limit`: today's units for the extension are used. `reserve`: the rest of YouTube's 10,000 is for the site itself. */
type Paused = { why: 'limit' | 'reserve'; limit: number; resetsAt: string };
class PausedError extends Error {
  readonly paused: Paused;
  constructor(paused: Paused) {
    super('Badges pause for today.');
    this.paused = paused;
  }
}

/** The numbers on one video card. `since`: views per hour since the video came out, or between our last two checks. `outlier`: 'ask' when it takes a click; null when there is none. */
export type Badge = { id: string; vph: number | null; since: 'published' | 'check'; outlier: number | null | 'ask'; subscribers: number | null; short: boolean; publishedAt: string; checkedAt: string };
export type Badges = { videos: Badge[]; paused: Paused | null };

type Numbers = Pick<ReturnType<typeof newVideo>, 'id' | 'channelId' | 'isShort' | 'publishedAt' | 'views' | 'vph' | 'likelyAd'> & { updatedAt: string };
/** `video` null: YouTube doesn't show it, or not yet. */
type Kept = { video: Numbers | null; updatedAt: string };

/**
 * The numbers the Chrome extension puts on YouTube's video cards. What we have stored comes first; the rest is asked from YouTube within a
 * daily limit of its own, because a key in a browser can be misused (DECISIONS #65).
 */
export function createExtensionBadges(deps: { store: Store; searches: Searches; tracker: Tracker; quota: ReturnType<typeof createQuotaLedger>; youtube: (quota: Pick<ReturnType<typeof createQuotaLedger>, 'charge'>) => ReturnType<typeof createYouTube>; stopAt: number; now: () => Date }) {
  const { store, searches, tracker } = deps;

  const limitNow = async () => (await readSetting<number>(store, LIMIT)) ?? DEFAULT_UNITS;
  async function units(): Promise<Units> {
    const row = await store.get<{ units: number }>('SELECT units FROM extension_units WHERE day = $1', [pacificDay(deps.now())]);
    return { used: row?.units ?? 0, limit: await limitNow(), resetsAt: nextPacificMidnight(deps.now()).toISOString() };
  }

  /** Every question to YouTube from here is taken from the extension's own units first. */
  const youtube = deps.youtube({
    async charge(n) {
      const limit = await limitNow();
      // One conditional statement, so many questions at once can't slip past the limit.
      const taken = await store.run(`INSERT INTO extension_units (day, units) SELECT $1, $2::int
        WHERE $2::int <= $3::int AND coalesce((SELECT units FROM quota_ledger WHERE day = $1), 0) + $2::int <= $4::int
        ON CONFLICT (day) DO UPDATE SET units = extension_units.units + excluded.units WHERE extension_units.units + excluded.units <= $3::int`, [pacificDay(deps.now()), n, limit, deps.stopAt]);
      if (!taken) {
        const { used, resetsAt } = await units();
        throw new PausedError({ why: used + n > limit ? 'limit' : 'reserve', limit, resetsAt });
      }
      await deps.quota.charge(n);
    },
  });
  const outliers = createOutlierSearch({ youtube, searches, tracker, now: deps.now });

  /** What YouTube says, or nothing when it doesn't answer or the units are used: then we show what we have. */
  async function ifPossible(ask: () => Promise<void>): Promise<Paused | null> {
    try {
      await ask();
    } catch (err) {
      if (err instanceof PausedError) return err.paused;
      if (!(err instanceof YouTubeError || err instanceof QuotaExceededError)) throw err;
    }
    return null;
  }

  /** Videos nobody of mine follows: from the last day's answers while they are fresh, else asked. */
  async function strangers(ids: string[]): Promise<{ found: Map<string, Numbers>; paused: Paused | null }> {
    const now = deps.now().getTime(), updatedAt = new Date(now).toISOString();
    const kept = await searches.cachedAll<Kept>(ids.map((id) => NUMBERS + id)), found = new Map([...kept.values()].flatMap(({ video }) => (video ? [[video.id, video]] : [])));
    const old = ids.filter((id) => {
      const known = kept.get(NUMBERS + id);
      return !known || now - Date.parse(known.updatedAt) >= (known.video ? snapshotInterval(now - Date.parse(known.video.publishedAt)) : HOUR);
    });
    const paused = !old.length ? null : await ifPossible(async () => {
      const videos = new Map((await youtube.getVideos(old)).filter((v) => !v.upcoming).map((v) => {
        const { id, channelId, isShort, publishedAt, views, vph, likelyAd } = newVideo(v, null, updatedAt);
        return [id, { id, channelId, isShort, publishedAt, views, vph, likelyAd, updatedAt }] as const;
      }));
      await searches.keepAll(new Map(old.map((id) => [NUMBERS + id, { video: videos.get(id) ?? null, updatedAt } satisfies Kept])));
      for (const id of old) found.delete(id);
      for (const [id, video] of videos) found.set(id, video);
    });
    return { found, paused };
  }

  /** Subscribers by channel: our own daily count, else YouTube's of the last day. */
  async function subscribersOf(channelIds: string[]): Promise<{ subscribers: Map<string, number | null>; paused: Paused | null }> {
    if (!channelIds.length) return { subscribers: new Map(), paused: null };
    const ours = await store.all<{ id: string; subscribers: number | null }>('SELECT id, subscribers FROM channels WHERE id IN (SELECT jsonb_array_elements_text($1::text::jsonb))', [JSON.stringify(channelIds)]);
    const kept = await searches.cachedAll<{ id: string; subscribers: number | null; updatedAt: string }>(channelIds.map((id) => CHANNEL + id));
    const subscribers = new Map([...kept.values(), ...ours].map((c) => [c.id, c.subscribers])), missing = channelIds.filter((id) => !subscribers.has(id));
    const paused = !missing.length ? null : await ifPossible(async () => {
      const found = new Map((await youtube.getChannels(missing)).map((c) => [c.id, c.subscribers])), updatedAt = deps.now().toISOString();
      for (const id of missing) subscribers.set(id, found.get(id) ?? null);
      await searches.keepAll(new Map(missing.map((id) => [CHANNEL + id, { id, subscribers: found.get(id) ?? null, updatedAt }])));
    });
    return { subscribers, paused };
  }

  async function badges(ids: string[]): Promise<Badges> {
    const stored = await tracker.channelsOf(ids);
    const { found, paused } = await strangers(ids.filter((id) => !stored.has(id)));
    const others = [...found.values()], follows = await tracker.followed([...new Set([...stored.values(), ...others.map((v) => v.channelId)])]);
    const ours = new Map((await Promise.all(follows.map(async (id) => [id, await tracker.videos(id)] as const))));
    const all = new Map([...ours.values()].flat().map((v) => [v.id, v]));
    const counts = await subscribersOf([...new Set(others.map((v) => v.channelId))]);
    const usual = await searches.cachedAll<{ usual: number | null; updatedAt: string }>(others.map((v) => USUAL + v.id));

    const outlier = (v: Numbers): Badge['outlier'] => {
      if (v.likelyAd) return null;
      const channel = ours.get(v.channelId);
      if (channel) return outlierScores([...channel, v]).get(v.id) ?? null; // a video of a channel we know, not stored yet
      const asked = usual.get(USUAL + v.id);
      return !asked ? 'ask' : asked.usual === null ? null : scoreOf(v.views, asked.usual);
    };
    return {
      videos: ids.flatMap((id): Badge[] => {
        const mine = all.get(id), v = found.get(id);
        if (mine) return [{ id, vph: mine.vph, since: mine.vphSince, outlier: mine.outlierScore, subscribers: mine.channelSubscribers, short: mine.isShort, publishedAt: mine.publishedAt, checkedAt: mine.checkedAt }];
        return v ? [{ id, vph: v.vph, since: 'published', outlier: outlier(v), subscribers: counts.subscribers.get(v.channelId) ?? null, short: v.isShort, publishedAt: v.publishedAt, checkedAt: v.updatedAt }] : [];
      }),
      paused: paused ?? counts.paused,
    };
  }

  return {
    units,

    async setLimit({ units: wanted }: Record<string, unknown>) {
      if (!Number.isInteger(wanted) || (wanted as number) < 0 || (wanted as number) > MAX_UNITS) throw new InputError(`Type a whole number from 0 to ${MAX_UNITS.toLocaleString('en-US')}.`);
      await writeSetting(store, LIMIT, wanted);
      return units();
    },

    /** Numbers for up to 50 videos; those YouTube doesn't show, or that must wait for tomorrow's units, are left out. */
    async videos({ ids }: Record<string, unknown>): Promise<Badges> {
      if (!Array.isArray(ids) || !ids.length || ids.length > MAX_IDS || !ids.every((id) => typeof id === 'string' && VIDEO_ID.test(id))) throw new InputError(`Send { "ids": [1 to ${MAX_IDS} video IDs] }`);
      return badges([...new Set(ids as string[])]);
    },

    /** The outlier score of one video, whoever's: 4 to 7 units when we don't know it yet, then free for a day. It stays 'ask' when YouTube doesn't answer. */
    async score({ id }: Record<string, unknown>): Promise<Badges> {
      if (typeof id !== 'string' || !VIDEO_ID.test(id)) throw new InputError('Send { "id": "<video ID>" }');
      const before = await badges([id]), [video] = before.videos;
      if (video?.outlier !== 'ask') return before;
      let answered = false;
      const paused = await ifPossible(async () => {
        await searches.once(USUAL + id, async () => { // two clicks at once cost it once
          const usual = (await outliers.usualViews([id], video.short ? 'short' : 'video')).get(id);
          if (usual === undefined) throw new YouTubeError('YouTube did not give the videos of this channel.');
          return { usual, updatedAt: deps.now().toISOString() };
        });
        answered = true;
      });
      return answered ? badges([id]) : { ...before, paused };
    },
  };
}
