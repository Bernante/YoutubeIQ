import { MIN_BASE } from './compare.ts';
import { videoId, type Badge, type ExtensionBadges } from './extension-badges.ts';
import type { ExtensionUnits, Paused } from './extension-units.ts';
import type { Keywords } from './keywords.ts';
import { median } from './outliers.ts';
import { riskWords, type Risk } from './risk-words.ts';
import { earlier, MIN_COMPARED, viewsAtAge, type Counts } from './same-age.ts';
import type { Searches } from './searches.ts';
import { seoScore, type SeoScore } from './seo-score.ts';
import { splitKeywords } from './tags.ts';
import type { Tracker } from './tracker.ts';
import type { ChannelInfo } from './youtube.ts';

const HOUR = 3_600_000;
/** Kept for a day, like the badges (searches.ts, pruneYouTubeData). */
const TEXTS = 'badge-texts:', ABOUT = 'badge-about:';

/** `score`: our overall keyword score, null when nobody searched the tag here in the last 24 hours. */
export type Tag = { tag: string; score: number | null };
type Texts = { channelId: string; tags: string[]; seo: SeoScore; risks: Risk[] };
type About = Pick<ChannelInfo, 'id' | 'title' | 'handle' | 'subscribers' | 'views' | 'videoCount' | 'createdAt'> & { tags: string[] };
type Shown<T extends { tags: string[] }> = Omit<T, 'tags'> & { tags: Tag[]; checkedAt: string };
/** Our counts of a video, 30 days at most. `age`: its age then, in ms; `usual`: what the channel's earlier videos usually had at that age; `times`: the newest count against it. */
export type History = { points: { age: number; views: number; usual: number | null }[]; times: number | null };

/** What the panel next to a video shows. Null: YouTube doesn't give it, or it must wait for tomorrow's units (`paused`). `history` is null for a channel I don't follow. */
export type Panel = { video: Badge | null; texts: Omit<Shown<Texts>, 'channelId'> | null; channel: Shown<About> | null; followed: boolean; history: History | null; paused: Paused | null };

/**
 * One video in full for the Chrome extension: 1 unit for the video and 1 for its channel, then free for a day, but for the numbers of a video
 * nobody follows, which are asked again as on its badge. All of it within the extension's own daily limit (DECISIONS #65, #66).
 */
export function createExtensionPanel(deps: { searches: Searches; tracker: Tracker; keywords: Pick<Keywords, 'scoreTags'>; badges: ExtensionBadges; units: ExtensionUnits; now: () => Date }) {
  const { searches, tracker, badges } = deps, { youtube, ifPossible } = deps.units;
  type Kept<T> = { it: T | null; updatedAt: string };
  /** What YouTube doesn't show may be there soon, so it is kept for an hour and not for a day. */
  const kept = <T>(it: T | null): Kept<T> => ({ it, updatedAt: new Date(deps.now().getTime() - (it ? 0 : 23 * HOUR)).toISOString() });

  const textsOf = (id: string) => searches.once<Kept<Texts>>(TEXTS + id, async () => {
    const [v] = await youtube.getVideos([id]);
    await badges.learnVideos([id], v ? [v] : []); // the same answer, so its badge costs nothing more
    return kept(v ? { channelId: v.channelId, tags: v.tags, seo: seoScore(v, v.durationSec), risks: riskWords(v) } : null);
  });

  const aboutOf = (channelId: string) => searches.once<Kept<About>>(ABOUT + channelId, async () => {
    const c = await youtube.getChannelWithKeywords(channelId);
    await badges.learnChannels([channelId], c ? [c] : []);
    if (!c) return kept<About>(null);
    const { id, title, handle, subscribers, views, videoCount, createdAt, keywords } = c;
    return kept({ id, title, handle, subscribers, views, videoCount, createdAt, tags: splitKeywords(keywords) });
  });

  async function historyOf(id: string, channelId: string): Promise<History> {
    const videos = await tracker.videos(channelId), video = videos.find((v) => v.id === id);
    if (!video) return { points: [], times: null };
    const others = earlier(videos, video), checks = await tracker.viewChecks(channelId, [id, ...others.map((v) => v.id)]);
    const counts = new Map([...checks].map(([its, all]): [string, Counts] => [its, all.map((c) => ({ at: Date.parse(c.takenAt), views: c.views }))]));
    const points = (counts.get(id) ?? []).map(({ at, views }) => {
      const age = at - Date.parse(video.publishedAt), then = viewsAtAge(others, (other) => counts.get(other) ?? [], age), usual = then.length < MIN_COMPARED ? 0 : Math.round(median(then));
      return { age, views, usual: usual < MIN_BASE ? null : usual };
    });
    const last = points.at(-1);
    return { points, times: last?.usual ? Math.round((100 * last.views) / last.usual) / 100 : null };
  }

  return {
    async video(sent: Record<string, unknown>): Promise<Panel> {
      const id = videoId(sent.id), got: { texts: Kept<Texts> | null; about: Kept<About> | null } = { texts: null, about: null };
      const waits = [await ifPossible(async () => { got.texts = await textsOf(id); })];
      const channelId = got.texts?.it?.channelId ?? (await tracker.channelsOf([id])).get(id);
      if (channelId) waits.push(await ifPossible(async () => { got.about = await aboutOf(channelId); }));
      const { videos: [video = null], paused } = await badges.badges([id]);
      const followed = channelId !== undefined && (await tracker.followed([channelId])).length > 0;

      /** With our scores for its tags. */
      const shown = async <T extends { tags: string[] }>(from: Kept<T> | null) => (from?.it ? { ...from.it, tags: await deps.keywords.scoreTags(from.it.tags), checkedAt: from.updatedAt } : null);
      const texts = await shown(got.texts);
      return {
        video, texts: texts && { tags: texts.tags, seo: texts.seo, risks: texts.risks, checkedAt: texts.checkedAt }, channel: await shown(got.about),
        followed, history: followed ? await historyOf(id, channelId) : null, paused: waits.find(Boolean) ?? paused,
      };
    },
  };
}
