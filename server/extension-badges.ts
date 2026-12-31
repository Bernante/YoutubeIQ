import { InputError } from './channels.ts';
import type { ExtensionUnits, Paused } from './extension-units.ts';
import { createOutlierSearch } from './outlier-search.ts';
import { outlierScores, scoreOf } from './outliers.ts';
import type { Searches } from './searches.ts';
import type { Store } from './store.ts';
import { newVideo, snapshotInterval, type Tracker } from './tracker.ts';
import { YouTubeError, type ChannelInfo, type VideoInfo } from './youtube.ts';

const HOUR = 3_600_000;
/** One videos.list call takes 50. */
const MAX_IDS = 50;
/** Where the numbers of videos nobody follows wait, for a day (searches.ts, pruneYouTubeData). */
const NUMBERS = 'badge-numbers:', CHANNEL = 'badge-channel:', USUAL = 'badge-usual:';

const VIDEO_ID = /^[\w-]{11}$/;
/** One video ID as a page sent it. Nothing else it sends along is ever used. */
export function videoId(id: unknown): string {
  if (typeof id !== 'string' || !VIDEO_ID.test(id)) throw new InputError('Send { "id": "<video ID>" }');
  return id;
}

/** 1 to 50 video IDs as a page sent them, each once. */
export function videoIds(ids: unknown): string[] {
  if (!Array.isArray(ids) || !ids.length || ids.length > MAX_IDS || !ids.every((id) => typeof id === 'string' && VIDEO_ID.test(id))) throw new InputError(`Send { "ids": [1 to ${MAX_IDS} video IDs] }`);
  return [...new Set(ids as string[])];
}

/** The numbers on one video card. `since`: views per hour since the video came out, or between our last two checks. `outlier`: 'ask' when it takes a click; null when there is none. */
export type Badge = { id: string; channelId: string; vph: number | null; since: 'published' | 'check'; outlier: number | null | 'ask'; subscribers: number | null; views: number; likes: number | null; comments: number | null; short: boolean; /** Length; null: not known yet. */ seconds: number | null; channelTitle: string; /** Likely a paid ad: it has no outlier score and doesn't count for the others. */ ad: boolean; publishedAt: string; checkedAt: string };
export type Badges = { videos: Badge[]; paused: Paused | null };

type Numbers = Pick<ReturnType<typeof newVideo>, 'id' | 'channelId' | 'channelTitle' | 'durationSec' | 'isShort' | 'publishedAt' | 'views' | 'likes' | 'comments' | 'vph' | 'likelyAd'> & { updatedAt: string };
/** `video` null: YouTube doesn't show it, or not yet. */
type Kept = { video: Numbers | null; updatedAt: string };

/**
 * The numbers the Chrome extension puts on YouTube's video cards. What we have stored comes first; the rest is asked from YouTube within a
 * daily limit of its own (extension-units.ts, DECISIONS #65).
 */
export function createExtensionBadges(deps: { store: Store; searches: Searches; tracker: Tracker; units: ExtensionUnits; now: () => Date }) {
  const { store, searches, tracker } = deps, { youtube, ifPossible } = deps.units;
  const outliers = createOutlierSearch({ youtube, searches, tracker, now: deps.now });

  /** Keeps what YouTube just said about the videos `asked`; one missing in `videos` it doesn't show, or not yet. */
  async function learnVideos(asked: string[], videos: VideoInfo[]): Promise<Map<string, Numbers>> {
    const updatedAt = deps.now().toISOString(), found = new Map(videos.filter((v) => !v.upcoming).map((v) => {
      const { id, channelId, channelTitle, durationSec, isShort, publishedAt, views, likes, comments, vph, likelyAd } = newVideo(v, null, updatedAt);
      return [id, { id, channelId, channelTitle, durationSec, isShort, publishedAt, views, likes, comments, vph, likelyAd, updatedAt }] as const;
    }));
    await searches.keepAll(new Map(asked.map((id) => [NUMBERS + id, { video: found.get(id) ?? null, updatedAt } satisfies Kept])));
    return found;
  }
  /** The same for channels: their subscribers. */
  async function learnChannels(asked: string[], channels: ChannelInfo[]): Promise<Map<string, number | null>> {
    const updatedAt = deps.now().toISOString(), found = new Map(channels.map((c) => [c.id, c.subscribers])), all = new Map(asked.map((id) => [id, found.get(id) ?? null]));
    await searches.keepAll(new Map([...all].map(([id, subscribers]) => [CHANNEL + id, { id, subscribers, updatedAt }])));
    return all;
  }

  /** Videos nobody of mine follows: from the last day's answers while they are fresh, else asked. */
  async function strangers(ids: string[]): Promise<{ found: Map<string, Numbers>; paused: Paused | null }> {
    const now = deps.now().getTime();
    const kept = await searches.cachedAll<Kept>(ids.map((id) => NUMBERS + id)), found = new Map([...kept.values()].flatMap(({ video }) => (video ? [[video.id, video]] : [])));
    const old = ids.filter((id) => {
      const known = kept.get(NUMBERS + id);
      return !known || now - Date.parse(known.updatedAt) >= (known.video ? snapshotInterval(now - Date.parse(known.video.publishedAt)) : HOUR);
    });
    const paused = !old.length ? null : await ifPossible(async () => {
      const videos = await learnVideos(old, await youtube.getVideos(old));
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
      for (const [id, count] of await learnChannels(missing, await youtube.getChannels(missing))) subscribers.set(id, count);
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
        if (mine) return [{ id, channelId: mine.channelId, vph: mine.vph, since: mine.vphSince, outlier: mine.outlierScore, subscribers: mine.channelSubscribers, views: mine.views, likes: mine.likes, comments: mine.comments, short: mine.isShort, seconds: mine.durationSec, channelTitle: mine.channelTitle, ad: mine.likelyAd, publishedAt: mine.publishedAt, checkedAt: mine.checkedAt }];
        return v ? [{ id, channelId: v.channelId, vph: v.vph, since: 'published', outlier: outlier(v), subscribers: counts.subscribers.get(v.channelId) ?? null, views: v.views, likes: v.likes, comments: v.comments, short: v.isShort, seconds: v.durationSec ?? null, channelTitle: v.channelTitle ?? '', ad: v.likelyAd, publishedAt: v.publishedAt, checkedAt: v.updatedAt }] : [];
      }),
      paused: paused ?? counts.paused,
    };
  }

  return {
    badges, learnVideos, learnChannels,

    /** Numbers for up to 50 videos; those YouTube doesn't show, or that must wait for tomorrow's units, are left out. */
    videos: async ({ ids }: Record<string, unknown>): Promise<Badges> => badges(videoIds(ids)),

    /** The outlier score of one video, whoever's: 4 to 7 units when we don't know it yet, then free for a day. It stays 'ask' when YouTube doesn't answer. */
    async score(sent: Record<string, unknown>): Promise<Badges> {
      const id = videoId(sent.id);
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
export type ExtensionBadges = ReturnType<typeof createExtensionBadges>;
