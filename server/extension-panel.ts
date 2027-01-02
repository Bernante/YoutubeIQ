import { MIN_BASE } from './compare.ts';
import { videoId, type Badge, type ExtensionBadges } from './extension-badges.ts';
import type { ExtensionUnits, Paused } from './extension-units.ts';
import type { Keywords } from './keywords.ts';
import { median } from './outliers.ts';
import { riskWords, type Risk } from './risk-words.ts';
import { countsIn, earlier, MIN_COMPARED, viewsAtAge } from './same-age.ts';
import type { Searches } from './searches.ts';
import { seoScore, type SeoScore } from './seo-score.ts';
import { splitKeywords } from './tags.ts';
import type { Tracker } from './tracker.ts';
import type { Looks, VideoLooks } from './video-looks.ts';
import type { ChannelInfo, ChannelRef } from './youtube.ts';

const HOUR = 3_600_000;
/** Kept for a day, like the badges (searches.ts, pruneYouTubeData). */
const TEXTS = 'badge-texts:', ABOUT = 'badge-about:', NAMED = 'badge-named:';

/** `score`: our overall keyword score, null when nobody searched the tag here in the last 24 hours. */
export type Tag = { tag: string; score: number | null };
type Texts = { channelId: string; tags: string[]; seo: SeoScore; risks: Risk[] };
export type About = Pick<ChannelInfo, 'id' | 'title' | 'handle' | 'subscribers' | 'views' | 'videoCount' | 'createdAt' | 'country'> & { tags: string[] };
export type Shown<T extends { tags: string[] }> = Omit<T, 'tags'> & { tags: Tag[]; checkedAt: string };
/** Our counts of a video, 30 days at most. `age`: its age then, in ms; `usual`: what the channel's earlier videos usually had at that age; `times`: the newest count against it. */
export type History = { points: { age: number; views: number; usual: number | null }[]; times: number | null };

export type Kept<T> = { it: T | null; updatedAt: string };

/** What the panel next to a video shows. Null: YouTube doesn't give it, or it must wait for tomorrow's units (`paused`). `history` is null for a channel I don't follow, `looks` also for a video we haven't counted yet. */
export type Panel = { video: Badge | null; texts: Omit<Shown<Texts>, 'channelId'> | null; channel: Shown<About> | null; followed: boolean; history: History | null; looks: Looks | null; paused: Paused | null };

/**
 * One video in full for the Chrome extension: 1 unit for the video and 1 for its channel, then free for a day, but for the numbers of a video
 * nobody follows, which are asked again as on its badge. All of it within the extension's own daily limit (DECISIONS #65, #66).
 */
export function createExtensionPanel(deps: { searches: Searches; tracker: Tracker; keywords: Pick<Keywords, 'scoreTags'>; badges: ExtensionBadges; units: ExtensionUnits; looks: Pick<VideoLooks, 'changes'>; now: () => Date }) {
  const { searches, tracker, badges } = deps, { youtube, ifPossible } = deps.units;
  /** What YouTube doesn't show may be there soon, so it is kept for an hour and not for a day. */
  const kept = <T>(it: T | null): Kept<T> => ({ it, updatedAt: new Date(deps.now().getTime() - (it ? 0 : 23 * HOUR)).toISOString() });

  const textsOf = (id: string) => searches.once<Kept<Texts>>(TEXTS + id, async () => {
    const [v] = await youtube.getVideos([id]);
    await badges.learnVideos([id], v ? [v] : []); // the same answer, so its badge costs nothing more
    return kept(v ? { channelId: v.channelId, tags: v.tags, seo: seoScore(v, v.durationSec), risks: riskWords(v) } : null);
  });

  async function readAbout(ref: ChannelRef): Promise<Kept<About>> {
    const c = await youtube.getChannelWithKeywords(ref);
    if (c || 'id' in ref) await badges.learnChannels([c?.id ?? (ref as { id: string }).id], c ? [c] : []);
    if (!c) return kept<About>(null);
    const { id, title, handle, subscribers, views, videoCount, createdAt, country, keywords } = c;
    return kept({ id, title, handle, subscribers, views, videoCount, createdAt, country, tags: splitKeywords(keywords) });
  }
  const aboutOf = (id: string) => searches.once<Kept<About>>(ABOUT + id, () => readAbout({ id }));
  /** The same by its @handle, which YouTube answers together with the rest. */
  async function aboutNamed(handle: string): Promise<Kept<About>> {
    const { it: id, updatedAt } = await searches.once<Kept<string>>(NAMED + handle.toLowerCase(), async () => {
      const about = await readAbout({ handle });
      if (about.it) await searches.keepAll(new Map([[ABOUT + about.it.id, about]]));
      return { it: about.it?.id ?? null, updatedAt: about.updatedAt };
    });
    return id ? aboutOf(id) : { it: null, updatedAt };
  }

  /** With our scores for its tags. */
  const shown = async <T extends { tags: string[] }>(from: Kept<T> | null) => (from?.it ? { ...from.it, tags: await deps.keywords.scoreTags(from.it.tags), checkedAt: from.updatedAt } : null);

  /** What our own checks say about a video of a channel I follow. */
  async function ownOf(id: string, channelId: string): Promise<{ history: History; looks: Looks | null }> {
    const videos = await tracker.videos(channelId), video = videos.find((v) => v.id === id);
    if (!video) return { history: { points: [], times: null }, looks: null };
    const others = earlier(videos, video), checks = await tracker.viewChecks(channelId, [id, ...others.map((v) => v.id)]), counts = countsIn(checks);
    const points = counts(id).map(({ at, views }) => {
      const age = at - Date.parse(video.publishedAt), then = viewsAtAge(others, counts, age), usual = then.length < MIN_COMPARED ? 0 : Math.round(median(then));
      return { age, views, usual: usual < MIN_BASE ? null : usual };
    });
    const last = points.at(-1);
    return { history: { points, times: last?.usual ? Math.round((100 * last.views) / last.usual) / 100 : null }, looks: await deps.looks.changes(id, checks.get(id) ?? []) };
  }

  return {
    aboutOf, aboutNamed, shown,

    async video(sent: Record<string, unknown>): Promise<Panel> {
      const id = videoId(sent.id), got: { texts: Kept<Texts> | null; about: Kept<About> | null } = { texts: null, about: null };
      const waits = [await ifPossible(async () => { got.texts = await textsOf(id); })];
      const theirs = got.texts?.it?.channelId ?? (await tracker.channelsOf([id])).get(id);
      if (theirs) waits.push(await ifPossible(async () => { got.about = await aboutOf(theirs); }));
      const { videos: [video = null], paused } = await badges.badges([id]); // last, because it learned from the two
      const channelId = theirs ?? video?.channelId, followed = channelId !== undefined && (await tracker.followed([channelId])).length > 0;
      const texts = await shown(got.texts);
      return {
        video, texts: texts && { tags: texts.tags, seo: texts.seo, risks: texts.risks, checkedAt: texts.checkedAt }, channel: await shown(got.about),
        followed, ...(followed ? await ownOf(id, channelId!) : { history: null, looks: null }), paused: waits.find(Boolean) ?? paused,
      };
    },
  };
}
export type ExtensionPanel = ReturnType<typeof createExtensionPanel>;
