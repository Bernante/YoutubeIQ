import { CHANNEL_ID, InputError, type Channels } from './channels.ts';
import type { DayTotals } from './compare.ts';
import type { Competitors } from './competitors.ts';
import type { ExtensionBadges } from './extension-badges.ts';
import type { About, ExtensionPanel, Kept, Shown, Tag } from './extension-panel.ts';
import type { ExtensionUnits, Paused, Units } from './extension-units.ts';
import { outlierScores } from './outliers.ts';
import type { Searches } from './searches.ts';
import { newVideo, type Tracker } from './tracker.ts';

const HOUR = 3_600_000, DAY = 24 * HOUR;
/** Kept for a day at most, like the badges (searches.ts, pruneYouTubeData). */
const SUMMARY = 'badge-uploads:', NAMES = 'badge-similar:';
/** What is best now changes faster than that, so it is read again after this. */
const FRESH = 6 * HOUR;
const BEST = 10, KEYWORDS = 50, SIMILAR = 10, PACE_DAYS = 90;
/** With fewer tags in common, chance decides. */
const MIN_SHARED = 3;

type Video = { id: string; title: string; short: boolean; views: number; vph: number | null; /** Its outlier score. */ score: number | null; publishedAt: string; seconds: number };
type Keyword = { tag: string; /** How many of the videos have it. */ count: number };
/** `of`: how many videos this rests on: the newest 50, or for a channel I follow all we count. `perWeek`: videos a week in the last 90 days. */
type Summary<K = Keyword> = { of: number; perWeek: number; averageSeconds: { video: number | null; short: number | null }; vph: Video[]; views: Video[]; outliers: Video[]; keywords: K[] };
/** What a channel's page shows. `days`: our daily counts, only for a channel I follow. Null: YouTube doesn't give it, or it waits for tomorrow's units (`paused`). */
export type ChannelPage = { channel: Shown<About> | null; followed: boolean; mine: boolean; days: DayTotals[]; videos: (Summary<Keyword & Tag> & { checkedAt: string }) | null; units: Units; paused: Paused | null };

export type ListedVideo = Pick<Video, 'id' | 'title' | 'short' | 'publishedAt' | 'seconds' | 'views'> & { likes: number | null; comments: number | null; tags: string[] };
/** Up to 50 of a channel's videos; `next` asks for those after them. Not `ok`: YouTube didn't answer, or the units are used. */
export type Batch = { videos: ListedVideo[]; next: string | null; ok: boolean; paused: Paused | null };

/** `searches`: my searches that found both channels; `tags`: what both use, known for channels I follow. */
export type SimilarChannel = Pick<About, 'id' | 'title' | 'handle' | 'subscribers'> & { tracked: boolean; searches: string[]; tags: string[] };
export type Similar = { channels: SimilarChannel[]; paused: Paused | null };

/** YouTube lets handles use letters of all scripts. */
const HANDLE = /^@[\p{L}\p{M}\p{N}_.·-]{2,60}$/u, PAGE = /^[\w=-]{1,200}$/;
function channelId(sent: unknown): string {
  if (typeof sent !== 'string' || !CHANNEL_ID.test(sent)) throw new InputError('Send { "channel": "<channel ID>" }');
  return sent;
}

type Summed = Omit<Video, 'score'> & { tags: string[]; likelyAd: boolean };
function summaryOf(videos: Summed[], channel: string, videoCount: number, now: number): Summary {
  const scores = outlierScores(videos.map((v) => ({ ...v, channelId: channel, isShort: v.short })));
  const all = videos.map(({ tags, likelyAd, ...v }): Video => ({ ...v, score: scores.get(v.id) ?? null }));
  const best = (of: 'vph' | 'views' | 'score') => all.filter((v) => (v[of] ?? 0) > 0).sort((a, b) => b[of]! - a[of]!).slice(0, BEST);
  const average = (short: boolean) => {
    const its = all.filter((v) => v.short === short && v.seconds > 0);
    return its.length ? Math.round(its.reduce((sum, v) => sum + v.seconds, 0) / its.length) : null;
  };
  // Of a channel with more videos than these, only the time they cover is known.
  const oldest = Math.min(now, ...all.map((v) => Date.parse(v.publishedAt))), days = all.length < videoCount ? Math.min(PACE_DAYS, Math.max(1, (now - oldest) / DAY)) : PACE_DAYS;
  const recent = all.filter((v) => now - Date.parse(v.publishedAt) <= days * DAY).length;
  const counts = new Map<string, number>();
  for (const { tags } of videos) for (const tag of new Set(tags.map((it) => it.trim().toLowerCase()).filter(Boolean))) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return {
    of: all.length, perWeek: Math.round((70 * recent) / days) / 10, averageSeconds: { video: average(false), short: average(true) },
    vph: best('vph'), views: best('views'), outliers: best('score'),
    keywords: [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count).slice(0, KEYWORDS),
  };
}

/** Channels for the Chrome extension, within its own daily limit (DECISIONS #65, #70): at most 3 units for one, then free for 6 hours. */
export function createExtensionChannel(deps: {
  searches: Searches; tracker: Tracker; channels: Pick<Channels, 'list' | 'isMine' | 'dailyTotals'>; competitors: Pick<Competitors, 'pastSearches'>;
  badges: ExtensionBadges; panel: Pick<ExtensionPanel, 'aboutOf' | 'aboutNamed' | 'shown'>; units: ExtensionUnits; now: () => Date;
}) {
  const { searches, tracker, channels, badges, panel } = deps, { youtube, ifPossible } = deps.units;

  const readPage = async (id: string, page?: string) => {
    const { uploads, next } = await youtube.getUploadsPage('UU' + id.slice(2), page), ids = uploads.map((u) => u.videoId);
    return { ids, videos: (await youtube.getVideos(ids)).filter((v) => !v.upcoming), next: next ?? null };
  };

  /** The channel's best videos and tags: from our own counts when I follow it, else from its newest 50 videos for 2 units. */
  async function summary(id: string, videoCount: number): Promise<Kept<Summary> & { checkedAt: string }> {
    const now = deps.now(), ours = await tracker.videos(id);
    if (ours.length) {
      const videos = (await tracker.withTags(ours)).map((v) => ({ id: v.id, title: v.title, short: v.isShort, views: v.views, vph: v.vph, publishedAt: v.publishedAt, seconds: v.durationSec, tags: v.tags, likelyAd: v.likelyAd }));
      const checkedAt = ours.map((v) => v.checkedAt).sort().at(-1)!;
      return { it: summaryOf(videos, id, videoCount, now.getTime()), updatedAt: checkedAt, checkedAt };
    }
    return searches.once(SUMMARY + id, async () => {
      const { ids, videos } = await readPage(id), checkedAt = now.toISOString();
      await badges.learnVideos(ids, videos); // the same answer, so their badges cost nothing more
      const its = videos.map((v) => ({ ...newVideo(v, null, checkedAt), tags: v.tags })).map((v) => ({ id: v.id, title: v.title, short: v.isShort, views: v.views, vph: v.vph, publishedAt: v.publishedAt, seconds: v.durationSec, tags: v.tags, likelyAd: v.likelyAd }));
      return { it: summaryOf(its, id, videoCount, now.getTime()), checkedAt, updatedAt: new Date(now.getTime() - DAY + FRESH).toISOString() };
    });
  }

  return {
    /** `brief`: only the channel, for the small card at its name. */
    async page({ channel: sent, brief }: Record<string, unknown>): Promise<ChannelPage> {
      if (typeof sent !== 'string' || !(CHANNEL_ID.test(sent) || HANDLE.test(sent))) throw new InputError('Send { "channel": "<@handle or channel ID>" }');
      const got: { about: Kept<About> | null; videos: Awaited<ReturnType<typeof summary>> | null } = { about: null, videos: null };
      const known = sent.startsWith('@') ? (await channels.list()).channels.find((c) => c.handle.toLowerCase() === sent.toLowerCase())?.id : sent;
      const waits = [await ifPossible(async () => { got.about = await (known ? panel.aboutOf(known) : panel.aboutNamed(sent)); })];
      const about = got.about?.it, id = about?.id ?? known, followed = id !== undefined && (await tracker.followed([id])).length > 0;
      if (about && brief !== true) waits.push(await ifPossible(async () => { got.videos = await summary(about.id, about.videoCount); }));
      const videos = got.videos?.it && { ...got.videos.it, checkedAt: got.videos.checkedAt };
      const scores = videos ? (await panel.shown({ it: { tags: videos.keywords.map((k) => k.tag) }, updatedAt: '' }))!.tags : [];
      return {
        channel: await panel.shown(got.about), followed, mine: id !== undefined && channels.isMine({ id }), days: followed ? (await channels.dailyTotals()).get(id!) ?? [] : [],
        videos: videos ? { ...videos, keywords: videos.keywords.map((k, i) => ({ ...k, score: scores[i].score })) } : null,
        units: await deps.units.units(), paused: waits.find(Boolean) ?? null,
      };
    },

    /** All of a channel's videos for a file, 50 for 2 units. Nothing of it is kept. */
    async batch({ channel, page }: Record<string, unknown>): Promise<Batch> {
      const id = channelId(channel);
      if (page !== undefined && (typeof page !== 'string' || !PAGE.test(page))) throw new InputError('page must be the "next" of the videos before');
      let got: Awaited<ReturnType<typeof readPage>> | null = null;
      const paused = await ifPossible(async () => { got = await readPage(id, page as string | undefined); });
      const read = got as Awaited<ReturnType<typeof readPage>> | null;
      if (!read) return { videos: [], next: null, ok: false, paused };
      const at = deps.now().toISOString();
      return { videos: read.videos.map((v) => ({ id: v.id, title: v.title, short: newVideo(v, null, at).isShort, publishedAt: v.publishedAt, seconds: v.durationSec, views: v.views, likes: v.likes, comments: v.comments, tags: v.tags })), next: read.next, ok: true, paused: null };
    },

    /** Channels like this one, from what my searches found and what I follow: at most 1 unit, for the names of those I don't follow. */
    async similar({ channel }: Record<string, unknown>): Promise<Similar> {
      const id = channelId(channel), mine = (await channels.list()).channels, found = new Map<string, { searches: Set<string>; tags: string[] }>();
      const of = (other: string) => found.get(other) ?? found.set(other, { searches: new Set(), tags: [] }).get(other)!;
      for (const { phrase, found: its } of await deps.competitors.pastSearches()) {
        if (its.some((it) => it.channelId === id)) for (const it of its) of(it.channelId).searches.add(phrase);
      }
      const all = await tracker.tagSets(), kept = all.has(id) ? null : await searches.cached<Kept<Summary>>(SUMMARY + id), tags = all.get(id) ?? new Set(kept?.it?.keywords.map((k) => k.tag));
      for (const [other, theirs] of all) {
        const shared = [...tags].filter((tag) => theirs.has(tag));
        if (shared.length >= MIN_SHARED) of(other).tags = shared.slice(0, BEST);
      }
      const best = [...found].filter(([other]) => other !== id && !channels.isMine({ id: other })).sort(([, a], [, b]) => b.searches.size - a.searches.size || b.tags.length - a.tags.length).slice(0, SIMILAR);
      const names = new Map(mine.map((c) => [c.id, c] as const as [string, Pick<About, 'id' | 'title' | 'handle' | 'subscribers'>])), tracked = new Set(names.keys()), missing = best.map(([other]) => other).filter((other) => !tracked.has(other)).sort();
      const paused = !missing.length ? null : await ifPossible(async () => {
        const { its } = await searches.once(NAMES + missing.join(), async () => {
          const those = await youtube.getChannels(missing);
          await badges.learnChannels(missing, those);
          return { its: those.map(({ id: its, title, handle, subscribers }) => ({ id: its, title, handle, subscribers })), updatedAt: deps.now().toISOString() };
        });
        for (const c of its) names.set(c.id, c);
      });
      return {
        channels: best.flatMap(([other, why]) => {
          const c = names.get(other);
          return c ? [{ id: c.id, title: c.title, handle: c.handle, subscribers: c.subscribers, tracked: tracked.has(c.id), searches: [...why.searches].sort(), tags: why.tags }] : [];
        }),
        paused,
      };
    },
  };
}
