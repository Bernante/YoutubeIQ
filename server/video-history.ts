import { InputError } from './channels.ts';
import { parseVideoInput, VideoNotFoundError } from './tags.ts';
import type { Tracker } from './tracker.ts';
import type { VideoLooks } from './video-looks.ts';

const HOUR = 3_600_000;
/** Chart tabs: hours after publishing each one shows ("All": up to now). */
const PERIOD_HOURS = { '24h': 24, '7d': 7 * 24, '28d': 28 * 24, all: null } as const;
const MAX_DETAILS = 50;

/** A tracked video's history and details, from our own view checks (kept 30 days, DECISIONS #7). */
export function createVideoHistory({ tracker, looks }: { tracker: Tracker; looks: Pick<VideoLooks, 'changes'> }) {
  async function followed(videoId: string) {
    const video = await tracker.getVideo(videoId);
    if (!video) throw new VideoNotFoundError("youtubeIQ doesn't follow this video, so it has no history of it.");
    return video;
  }

  /** Views, likes and comments at each of our checks, over one chart tab. */
  async function history(videoId: string, period: string) {
    if (!Object.hasOwn(PERIOD_HOURS, period)) throw new InputError('period must be 24h, 7d, 28d or all');
    const video = await followed(videoId);
    const hours = PERIOD_HOURS[period as keyof typeof PERIOD_HOURS];
    const to = hours === null ? null : new Date(Date.parse(video.publishedAt) + hours * HOUR).toISOString();
    return { points: video.snapshots.filter((p) => to === null || p.takenAt <= to).map(({ takenAt, ...p }) => ({ at: takenAt, ...p })) };
  }

  /** Numbers for a page of video cards (up to 50). Videos we don't follow are left out. */
  async function details(rawIds: string) {
    const ids = [...new Set(rawIds.split(',').map(parseVideoInput))];
    if (ids.length > MAX_DETAILS) throw new InputError(`Ask for at most ${MAX_DETAILS} videos at once.`);
    const own = new Map((await tracker.videos()).map((v) => [v.id, v]));
    return {
      videos: ids.flatMap((id) => own.get(id) ?? []).map((v) => ({
        id: v.id, title: v.title, channelId: v.channelId, channelTitle: v.channelTitle, publishedAt: v.publishedAt, thumbnail: v.thumbnail,
        views: v.views, likes: v.likes, comments: v.comments, vph: v.vph, outlierScore: v.outlierScore,
        engagementRate: v.likes === null || !v.views ? null : (v.likes + (v.comments ?? 0)) / v.views,
      })),
    };
  }

  /** Title and thumbnail changes of the last 30 days. */
  const changes = async (videoId: string) => looks.changes(videoId, (await followed(videoId)).snapshots);

  return { history, changes, details };
}
