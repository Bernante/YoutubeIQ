import type { Analytics, Report } from './analytics.ts';
import { PERIODS } from './analytics-periods.ts';
import { InputError, type Channels } from './channels.ts';
import { estimateBestHour } from './best-time.ts';
import { pacificDay } from './pacific.ts';
import { QuotaExceededError } from './quota.ts';
import { privateKey, type Searches } from './searches.ts';
import { parseVideoInput, VideoNotFoundError } from './tags.ts';
import { isShort, type Tracker } from './tracker.ts';
import { parseTranscript, type Line } from './transcript.ts';
import { NoAccessError, YouTubeError, type CaptionTrack, type VideoInfo, type YouTube } from './youtube.ts';

const DAY = 86_400_000;
/** YouTube counts the last days late: reports end at the last day it has counted, at most this many days ago. */
export const LATE_DAYS = 3;
/** Since this day YouTube counts a view from the first frame, so `views` runs higher; `engagedViews` did not change. */
const VIEWS_CHANGED = '2026-08-27';
const BEFORE_YOUTUBE = '2005-01-01'; // a report from here on covers a video's whole life

type Captions = { title: string; durationSec: number; language: string; lines: Line[]; updatedAt: string };
class NoCaptionsError extends Error {}

/** A day's numbers that can be added up: our name, and YouTube's. */
const SUMS = {
  views: 'views', engagedViews: 'engagedViews', minutes: 'estimatedMinutesWatched', subscribersGained: 'subscribersGained',
  subscribersLost: 'subscribersLost', likes: 'likes', comments: 'comments', shares: 'shares',
} as const;
type Sum = keyof typeof SUMS;
type DayRow = Record<Sum | 'averageViewPercentage', number> & { day: string };
type Totals = Record<Sum, number> & { averageViewDuration: number | null; averageViewPercentage: number | null };

/** A report's rows as objects keyed by YouTube's column names. */
export function table(report: Report): Record<string, string | number | null>[] {
  if (!Array.isArray(report.columnHeaders)) throw new YouTubeError('The channel analytics came in a form youtubeIQ cannot read.');
  const names = report.columnHeaders.map((h) => h.name);
  return (report.rows ?? []).map((row) => Object.fromEntries(names.map((name, i) => [name, row[i]])));
}

/** By the day they go or went public, else were uploaded. */
const newestFirst = <T extends { publishedAt: string; publishAt: string | null }>(videos: T[]) => {
  const when = (v: T) => Date.parse(v.publishAt ?? v.publishedAt);
  return videos.sort((a, b) => when(b) - when(a));
};

const round = (n: number) => Math.round(n * 10) / 10;

function totals(rows: DayRow[]): Totals {
  const sum = (key: Sum) => rows.reduce((all, r) => all + r[key], 0);
  const sums = Object.fromEntries((Object.keys(SUMS) as Sum[]).map((key) => [key, sum(key)])) as Record<Sum, number>;
  return {
    ...sums,
    averageViewDuration: sums.views ? round((sums.minutes * 60) / sums.views) : null, // seconds
    averageViewPercentage: sums.views ? round(rows.reduce((all, r) => all + r.averageViewPercentage * r.views, 0) / sums.views) : null,
  };
}

/** Percent change of each number; null when there is nothing before to compare with. */
function changes(now: Totals, before: Totals, viewsFrom: 'views' | 'engagedViews') {
  const percent = (a: number | null, b: number | null) => (a === null || !b ? null : Math.round(((a - b) / b) * 100));
  const out = Object.fromEntries((Object.keys(now) as (keyof Totals)[]).map((key) => [key, percent(now[key], before[key])])) as Record<keyof Totals, number | null>;
  if (viewsFrom === 'views') return out;
  return { ...out, views: out.engagedViews, averageViewDuration: null, averageViewPercentage: null }; // averages are per view, so they moved too
}

/**
 * The captions in the language that is spoken: written ones, else YouTube's automatic ones; else any (a translation).
 * Automatic ones are always in a spoken language; the video's own setting may be the language of its title.
 */
function bestTrack(tracks: CaptionTrack[], setting: string | null): CaptionTrack | undefined {
  const base = (language: string | null | undefined) => language?.toLowerCase().split('-')[0];
  const automatic = tracks.filter((t) => t.automatic);
  const spoken = automatic.length && !automatic.some((t) => base(t.language) === base(setting)) ? automatic[0].language : setting;
  const same = tracks.filter((t) => base(t.language) === base(spoken));
  return same.find((t) => !t.automatic) ?? same[0] ?? tracks[0];
}

/**
 * My own channel's numbers: YouTube Analytics through the Google connection, and the videos we follow. `youtube` sees
 * what is public; `myYoutube` asks as me, so it sees my private videos and captions too.
 */
export function createMyChannel(deps: {
  analytics: Analytics; channels: Channels; tracker: Tracker; searches: Searches; youtube: YouTube; myYoutube: YouTube; now: () => Date;
}) {
  /** `ask` YouTube as me; when that isn't allowed, `missing` says why and `otherwise` stands in: without it, what is public. */
  async function asMe<T>(ask: (youtube: YouTube) => Promise<T>, otherwise: () => T | Promise<T> = () => ask(deps.youtube)): Promise<{ got: T; missing: string | null }> {
    let missing = await deps.analytics.missing();
    if (!missing) {
      try { return { got: await ask(deps.myYoutube), missing }; } catch (err) {
        if (!(err instanceof NoAccessError)) throw err;
        missing = await deps.analytics.missing() ?? 'Google did not accept the connection just now. Try again.'; // it has just ended
      }
    }
    return { got: await otherwise(), missing };
  }

  function period(q: URLSearchParams): number {
    const days = Number(q.get('days') ?? 28);
    if (!(PERIODS as readonly number[]).includes(days)) throw new InputError('days must be 7, 28 or 90');
    return days;
  }

  /** The last `days` Pacific days, today included. */
  const lastDays = (days: number) => ({ startDate: pacificDay(new Date(deps.now().getTime() - (days - 1) * DAY)), endDate: pacificDay(deps.now()) });

  /** My channel's row on Competitors; undefined when it isn't followed. */
  const followedMine = async () => (await deps.channels.list()).channels.find((c) => c.isMine);

  /** The last 7, 28 or 90 days day by day, their totals, and the change against as many days before: one call for all of it. */
  async function analytics(q: URLSearchParams) {
    const days = period(q);
    const now = deps.now();
    const back = (n: number, from = Date.parse(pacificDay(now))) => new Date(from - n * DAY).toISOString().slice(0, 10);
    const length = 2 * days + LATE_DAYS; // both periods, wherever in the last days they end
    const answer = await deps.analytics.report({
      startDate: back(length - 1), endDate: back(0), dimensions: ['day'], metrics: [...Object.values(SUMS), 'averageViewPercentage'],
      sort: 'day', maxResults: length,
    });
    if (!answer.connected) return answer;

    const list = table(answer.report).map((r): DayRow => ({
      day: String(r.day), averageViewPercentage: Number(r.averageViewPercentage ?? 0),
      ...Object.fromEntries((Object.keys(SUMS) as Sum[]).map((key) => [key, Number(r[SUMS[key]] ?? 0)])) as Record<Sum, number>,
    })).sort((a, b) => a.day.localeCompare(b.day));
    const oldest = back(LATE_DAYS), last = list.at(-1)?.day ?? oldest;
    const end = last > oldest ? last : oldest;
    const start = back(days - 1, Date.parse(end)), before = back(2 * days - 1, Date.parse(end));
    const current = list.filter((r) => r.day >= start && r.day <= end), previous = list.filter((r) => r.day >= before && r.day < start);
    const viewsChangeFrom = before < VIEWS_CHANGED && end >= VIEWS_CHANGED ? 'engagedViews' as const : 'views' as const;
    const sums = totals(current), then = totals(previous);
    return { connected: true as const, start, end, current: sums, previous: then, change: changes(sums, then, viewsChangeFrom), viewsChangeFrom, days: current };
  }

  /** Where the views of the last 7, 28 or 90 days came from, most views first. */
  async function traffic(q: URLSearchParams) {
    const answer = await deps.analytics.report({
      ...lastDays(period(q)),
      metrics: ['views', 'engagedViews', 'estimatedMinutesWatched'], dimensions: ['insightTrafficSourceType'], sort: '-views', maxResults: 50,
    });
    if (!answer.connected) return answer;
    return {
      connected: true as const, traffic: table(answer.report).map((r) => ({
        from: String(r.insightTrafficSourceType), views: Number(r.views), engagedViews: Number(r.engagedViews ?? 0), minutes: Number(r.estimatedMinutesWatched ?? 0),
      })).sort((a, b) => b.views - a.views),
    };
  }

  /**
   * Videos of others next to which people picked one of mine in the last 28 days, most views first: YouTube names 25 at most. 1 unit
   * more for their titles; kept for a day. Throws NoAccessError without a connection.
   */
  const trafficVideos = () => deps.searches.once(privateKey('traffic-videos'), async () => {
    const answer = await deps.analytics.report({
      ...lastDays(28), metrics: ['views'], dimensions: ['insightTrafficSourceDetail'], filters: 'insightTrafficSourceType==RELATED_VIDEO', sort: '-views', maxResults: 25,
    });
    if (!answer.connected) throw new NoAccessError();
    const sent = new Map(table(answer.report).map((r) => [String(r.insightTrafficSourceDetail), Number(r.views)])), mine = (await deps.channels.mine()).id;
    const videos = sent.size ? await deps.youtube.getVideos([...sent.keys()]) : [];
    return {
      videos: videos.filter((v) => v.channelId !== mine).map((v) => ({ id: v.id, title: v.title, channelTitle: v.channelTitle, thumbnail: v.thumbnail, sent: sent.get(v.id) ?? 0 })).sort((a, b) => b.sent - a.sent),
      updatedAt: deps.now().toISOString(),
    };
  });

  /** Every video watched in the last 7, 28 or 90 days with its own numbers, most views first (YouTube gives 200 at most). */
  async function videoNumbers(q: URLSearchParams) {
    const answer = await deps.analytics.report({
      ...lastDays(period(q)),
      metrics: ['views', 'engagedViews', 'estimatedMinutesWatched', 'averageViewDuration', 'averageViewPercentage', 'subscribersGained', 'subscribersLost', 'likes', 'comments', 'shares'],
      dimensions: ['video'], sort: '-views', maxResults: 200,
    });
    if (!answer.connected) return answer;
    const rows = table(answer.report), mine = await followedMine();
    const known = new Map<string, { title: string; thumbnail: string | null; publishedAt: string }>(mine ? (await deps.tracker.videos(mine.id)).map((v) => [v.id, v]) : []);
    const unknown = rows.map((r) => String(r.video)).filter((id) => !known.has(id));
    let missing: string | null = null;
    try {
      if (unknown.length) {
        const found = await asMe((youtube) => youtube.getVideos(unknown)); // 1 unit per 50
        for (const v of found.got) known.set(v.id, v);
        if (found.got.length < unknown.length) missing = found.missing ? `Videos without a title are private or deleted. ${found.missing}` : 'Videos without a title are deleted.';
      }
    } catch (err) {
      if (!(err instanceof YouTubeError || err instanceof QuotaExceededError)) throw err;
      missing = err instanceof QuotaExceededError ? "Some titles are missing: today's YouTube units are used up." : 'Some titles are missing: YouTube could not be asked just now.';
    }
    return {
      connected: true as const, missing, videos: rows.map((r) => {
        const v = known.get(String(r.video)), num = (name: string) => Number(r[name] ?? 0);
        return {
          id: String(r.video), title: v?.title ?? null, thumbnail: v?.thumbnail ?? null, publishedAt: v?.publishedAt ?? null,
          views: num('views'), engagedViews: num('engagedViews'), minutes: num('estimatedMinutesWatched'),
          averageViewDuration: num('averageViewDuration'), averageViewPercentage: num('averageViewPercentage'), // seconds, percent
          subscribersGained: num('subscribersGained'), subscribersLost: num('subscribersLost'), likes: num('likes'), comments: num('comments'), shares: num('shares'),
        };
      }).sort((a, b) => b.views - a.views),
    };
  }

  /**
   * Audience retention of one of my videos over its whole life: at each part of the video (0 to 1) how many are watching
   * (1 = every view; more when parts are watched again), and how that compares to videos of the same length (0.5 = as most).
   */
  async function curve(q: URLSearchParams) {
    const video = parseVideoInput(q.get('video') ?? '');
    const answer = await deps.analytics.report({
      startDate: BEFORE_YOUTUBE, endDate: pacificDay(deps.now()), dimensions: ['elapsedVideoTimeRatio'],
      metrics: ['audienceWatchRatio', 'relativeRetentionPerformance'], filters: 'video==' + video,
    });
    if (!answer.connected) return answer;
    const points = table(answer.report).map((r) => ({
      at: Number(r.elapsedVideoTimeRatio), watching: Number(r.audienceWatchRatio), comparedToOthers: r.relativeRetentionPerformance === null ? null : Number(r.relativeRetentionPerformance),
    })).sort((a, b) => a.at - b.at);
    if (points.length) return { connected: true as const, points };
    return { connected: true as const, points, notice: "YouTube has no retention curve for this video: it has too few views so far, or it isn't on your channel." };
  }

  /** One page of 50 of my videos `youtube` sees, newest first (2 units). */
  async function videoPage(youtube: YouTube, pageToken?: string) {
    const { uploads, next } = await youtube.getUploadsPage((await deps.channels.mine()).uploadsPlaylist, pageToken);
    const found = uploads.length ? await youtube.getVideos(uploads.map((u) => u.videoId)) : [];
    return {
      nextPageToken: next ?? null, videos: newestFirst(found).map((v) => ({
        id: v.id, title: v.title, description: v.description, tags: v.tags, visibility: v.visibility, upcoming: v.upcoming, publishedAt: v.publishedAt, publishAt: v.publishAt, durationSec: v.durationSec,
        type: isShort(v.durationSec) ? 'short' as const : 'long' as const, thumbnail: v.thumbnail, views: v.views, likes: v.likes, comments: v.comments,
      })),
    };
  }

  /** My 50 newest videos without the ones that aren't out yet, as everybody sees them: needs no connection. */
  const publicVideos = async (pageToken?: string) => {
    const page = await videoPage(deps.youtube, pageToken);
    return { ...page, videos: page.videos.filter((v) => v.visibility !== 'scheduled') };
  };

  const publicOnly = (missing: string | null) => missing && `Private, unlisted and scheduled videos are not in this list. ${missing}`;

  /** My channel's videos, 50 a page: all of them, or the public ones when `missing` says why. */
  async function videos(q: URLSearchParams) {
    const pageToken = q.get('pageToken') || undefined;
    const { got, missing } = await asMe((youtube) => videoPage(youtube, pageToken), () => publicVideos(pageToken));
    return { ...got, missing: publicOnly(missing) };
  }

  /** Every one of my videos, newest first, or the public ones when `missing` says why; `units`: what reading them costs (2 per 50 videos). */
  async function allVideos() {
    async function everyPage(page: (pageToken?: string) => ReturnType<typeof videoPage>) {
      const found = new Map<string, MyVideo>(); // by ID: an upload in between moves videos to the next page
      let units = 0, next: string | null = null;
      do {
        const { videos, nextPageToken } = await page(next ?? undefined);
        for (const v of videos) found.set(v.id, v);
        units += 2;
        next = nextPageToken;
      } while (next);
      return { videos: newestFirst([...found.values()]), units };
    }
    const { got, missing } = await asMe(async (youtube) => {
      const all = await everyPage((pageToken) => videoPage(youtube, pageToken));
      if (await deps.analytics.missing()) throw new NoAccessError(); // removed meanwhile: keep nothing private
      return all;
    }, () => everyPage(publicVideos));
    return { ...got, missing: publicOnly(missing) };
  }

  /** Published comment threads with their first replies, 100 a page (1 unit): of all my videos, or of one video. `missing`: why only the public videos' ones. */
  async function comments(q: URLSearchParams) {
    const order = q.get('order') ?? 'time';
    if (order !== 'time' && order !== 'relevance') throw new InputError('order must be time or relevance');
    const video = q.get('video') ? parseVideoInput(q.get('video')!) : null;
    if (order === 'relevance' && !video) throw new InputError('YouTube sorts by relevance for one video only (?video=...)');
    try {
      const about = video ? { videoId: video } : { channelId: (await deps.channels.mine()).id };
      const { got: { comments, next }, missing } = await asMe((youtube) => youtube.getComments(about, order, q.get('pageToken') || undefined));
      return { comments, nextPageToken: next ?? null, missing, notice: null };
    } catch (err) {
      const reason = err instanceof YouTubeError ? err.reason : undefined;
      if (reason === 'commentsDisabled') return { comments: [], nextPageToken: null, missing: null, notice: 'Comments are turned off here.' };
      if (reason === 'videoNotFound') throw new VideoNotFoundError();
      throw err;
    }
  }

  /** The best hour to post: our own estimate from how my videos' views grew hour by hour. */
  async function audience(q: URLSearchParams) {
    const timezone = q.get('timezone') || 'UTC';
    try { new Intl.DateTimeFormat('en-US', { timeZone: timezone }); } catch { throw new InputError('timezone must be a name like Asia/Manila'); }
    const mine = await followedMine();
    return estimateBestHour(mine ? [...(await deps.tracker.viewChecks(mine.id)).values()] : null, timezone);
  }

  /** Reads one of my videos' captions: 251 units. */
  async function readCaptions(youtube: YouTube, id: string): Promise<Captions> {
    const [video] = await youtube.getVideos([id]);
    if (!video) throw new VideoNotFoundError('YouTube has no video with this ID. It may be deleted, or private on another channel.');
    if (video.channelId !== (await deps.channels.mine()).id) throw new InputError('YouTube gives captions only for videos on your own channel.');
    const track = bestTrack(await youtube.getCaptionTracks(id), video.language);
    const lines = track ? parseTranscript(await youtube.getCaptions(track.id)) : [];
    if (!track || !lines.length) throw new NoCaptionsError();
    if (await deps.analytics.missing()) throw new NoAccessError(); // removed meanwhile: keep nothing
    return { title: video.title, durationSec: video.durationSec, language: track.language, lines, updatedAt: deps.now().toISOString() };
  }

  /** The captions of one of my videos as timed lines, kept for a day. `lines` is null when `missing` or `notice` says why. */
  async function transcript(id: string) {
    try {
      const { got, missing } = await asMe<Captions | null>((youtube) => deps.searches.once(privateKey('captions:' + id), () => readCaptions(youtube, id)), () => null);
      if (got) return { ...got, missing: null };
      return { lines: null, missing: `The captions of your own videos can't be read. ${missing}` };
    } catch (err) {
      if (!(err instanceof NoCaptionsError)) throw err;
      return { lines: null, missing: null, notice: 'This video has no captions on YouTube yet. YouTube makes automatic ones some time after the upload.' };
    }
  }

  /** One of my videos as YouTube has it now (1 unit), for the page that changes it. `missing`: why it can't be changed. */
  async function forEdit(id: string) {
    const { got, missing } = await asMe((youtube) => youtube.getForEdit(id));
    if (!got || (missing && got.video.visibility !== 'public')) throw new VideoNotFoundError(`YouTube shows no public video with this ID.${missing ? ` It may be private or unlisted. ${missing}` : ' It may be deleted.'}`);
    if (got.video.channelId !== (await deps.channels.mine()).id) throw new VideoNotFoundError('This video is not on your channel.');
    return { ...got, missing };
  }

  return { analytics, traffic, trafficVideos, 'video-numbers': videoNumbers, curve, videos, publicVideos, allVideos, comments, audience, transcript, forEdit, asMe };
}

export type MyChannel = ReturnType<typeof createMyChannel>;
export type MyVideo = Awaited<ReturnType<MyChannel['publicVideos']>>['videos'][number];
