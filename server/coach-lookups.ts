import { myId } from './accounts.ts';
import type { Analytics } from './analytics.ts';
import type { ChannelAnalysis } from './channel-analysis.ts';
import type { Audits } from './channel-audit.ts';
import { ChannelNotFoundError, InputError, type Channels } from './channels.ts';
import type { Competitors } from './competitors.ts';
import { contentGaps, GAP_CHANNELS, GAP_DAYS } from './content-gaps.ts';
import type { createDrafts } from './drafts.ts';
import type { ForYou } from './for-you.ts';
import type { Keywords } from './keywords.ts';
import type { createMilestones } from './milestones.ts';
import type { MyChannel } from './my-channel.ts';
import type { Optimize } from './optimize.ts';
import type { OutlierSearch } from './outlier-search.ts';
import { median } from './outliers.ts';
import { TIMEZONE } from './best-time.ts';
import type { createPostingTimes } from './posting-times.ts';
import { QuotaExceededError } from './quota.ts';
import type { Rising } from './rising.ts';
import { SearchLimitError } from './searches.ts';
import { VideoNotFoundError } from './tags.ts';
import type { Tracker } from './tracker.ts';
import type { createYouTubeNews } from './youtube-news.ts';
import { NoAccessError, YouTubeError } from './youtube.ts';

const DAY = 86_400_000;
const ROWS = 25, BEST = 10; // videos of a list: the newest, and the most viewed
const FIRST_COUNT = 50; // videos read when a channel is added (server/tracker.ts)
const HITS_FROM = 2, HITS_DAYS = 90; // times the usual views, and how new
const COMMENTS = 40, COMMENT_LENGTH = 300;
/** Characters of a description the AI gets: all of it, so it can write it again without losing its end. */
export const DESCRIPTION = 5_000;
const CURVE_POINTS = 10;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const NOT_CONNECTED = 'The channel is not connected to Google, which gives this: Channel Settings.';

/** What the AI asks for. Fields a lookup doesn't use are empty, 0 or 'any'. */
export type Wish = { name: string; id: string; phrase: string; days: number; type: 'long' | 'short' | 'any' };
/** `what`: for the AI. `page`: where I find the same in the app. `mine`: holds what only my Google connection gives. `free`: whether it costs no YouTube search now; missing: never does. */
type Lookup = { what: string; page: string; mine?: true; title: (w: Wish) => string; /** Its title once we have the data. */ named?: (data: any) => string; free?: (w: Wish) => Promise<boolean>; run: (w: Wish) => Promise<unknown> };

const clock = (seconds: number | null) => {
  if (seconds === null) return null;
  const s = Math.round(seconds), two = (x: number) => String(x).padStart(2, '0');
  return s < 3600 ? `${Math.floor(s / 60)}:${two(s % 60)}` : `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
};
/** As every page about my videos shows it: "2026-12-05 18:00" in Manila. */
const at = (iso: string | null) => iso && new Date(iso).toLocaleString('sv-SE', { timeZone: TIMEZONE, dateStyle: 'short', timeStyle: 'short' });
export const day = (iso: string | null) => at(iso)?.slice(0, 10) ?? null;
const daysOf = ({ days }: Wish) => (days === 7 || days === 90 ? days : 28);
const kindOf = ({ type }: Wish) => (type === 'short' ? 'short' as const : 'video' as const);
const mid = (views: number[]) => (views.length ? Math.round(median(views)) : null);

/** An error whose words are meant for me; any other belongs in the server's log. */
export const isPlain = (err: unknown): err is Error => [InputError, NoAccessError, VideoNotFoundError, ChannelNotFoundError, SearchLimitError, QuotaExceededError, YouTubeError].some((kind) => err instanceof kind);

/** The fixed list of what the coach can look up. Our server runs it; the AI only names it (DECISIONS #55). */
export function createCoachLookups(deps: {
  analysis: Pick<ChannelAnalysis, 'forCoach'>; audit: Audits; optimize: Optimize; myChannel: MyChannel; analytics: Analytics; tracker: Tracker; outlierSearch: OutlierSearch; channels: Channels; forYou: ForYou; competitors: Competitors;
  keywords: Keywords; rising: Rising; drafts: ReturnType<typeof createDrafts>; postingTimes: ReturnType<typeof createPostingTimes>; milestones: ReturnType<typeof createMilestones>; news: ReturnType<typeof createYouTubeNews>; now: () => Date;
}) {
  const { tracker, myChannel } = deps;
  type Counted = Awaited<ReturnType<Tracker['videos']>>[number];
  const params = (w: Wish) => new URLSearchParams({ days: String(daysOf(w)) });
  const since = (days: number) => new Date(deps.now().getTime() - days * DAY).toISOString();

  const row = (v: Counted) => ({
    id: v.id, title: v.title, type: v.isShort ? 'short' : 'long', published: day(v.publishedAt), length: clock(v.durationSec), views: v.views, likes: v.likes, comments: v.comments,
    viewsPerHour: v.vph === null ? null : Math.round(v.vph * 10) / 10, timesUsualViews: v.outlierScore,
  });
  const newest = <T extends { publishedAt: string }>(videos: T[]) => [...videos].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  const most = <T extends { views: number }>(videos: T[]) => [...videos].sort((a, b) => b.views - a.views).slice(0, BEST);
  /** A channel we follow since a short time has only its newest videos here, so there may be more. */
  function inLast30(videos: Counted[]) {
    const recent = videos.filter((v) => v.publishedAt >= since(30)).length;
    return recent === videos.length && recent >= FIRST_COUNT ? `${recent} or more` : recent;
  }
  /** A channel's counted videos: the newest, the most viewed, and how many. */
  const summary = (videos: Counted[]) => ({
    videosCounted: videos.length, inLast30Days: inLast30(videos),
    middleViewsLong: mid(videos.filter((v) => !v.isShort).map((v) => v.views)), middleViewsShorts: mid(videos.filter((v) => v.isShort).map((v) => v.views)),
    newest: newest(videos).slice(0, ROWS).map(row), mostViewed: most(videos).map(row),
  });

  async function myVideos(w: Wish) {
    const [list, counted, numbers] = await Promise.all([deps.optimize.list(), tracker.videos(myId()), myChannel['video-numbers'](params(w))]);
    const scores = new Map(counted.map((v) => [v.id, v.outlierScore])), out = list.videos.filter((v) => v.visibility === 'public');
    const own = (v: (typeof list.videos)[number]) => ({
      id: v.id, title: v.title, type: v.type, visibility: v.visibility, published: day(v.publishAt ?? v.publishedAt), length: clock(v.durationSec), views: v.views, likes: v.likes, comments: v.comments, timesUsualViews: scores.get(v.id) ?? null,
    });
    return {
      videos: list.videos.length, publicVideos: out.length, middleViewsLong: mid(out.filter((v) => v.type === 'long').map((v) => v.views)), middleViewsShorts: mid(out.filter((v) => v.type === 'short').map((v) => v.views)),
      newest: list.videos.slice(0, ROWS).map(own), mostViewed: most(out).map(own),
      analytics: numbers.connected ? { lastDays: daysOf(w), mostViewed: numbers.videos.slice(0, ROWS).map(numbersOf) } : NOT_CONNECTED, note: list.missing,
    };
  }
  type Numbers = Extract<Awaited<ReturnType<MyChannel['video-numbers']>>, { videos: unknown }>['videos'][number];
  const numbersOf = (v: Numbers) => ({
    id: v.id, title: v.title, views: v.views, watchHours: Math.round(v.minutes / 6) / 10, averageWatched: clock(v.averageViewDuration), averagePercentWatched: Math.round(v.averageViewPercentage * 10) / 10,
    subscribersGained: v.subscribersGained, subscribersLost: v.subscribersLost, likes: v.likes, comments: v.comments, shares: v.shares,
  });

  async function video(w: Wish) {
    const own = (await deps.optimize.list()).videos.find((v) => v.id === w.id), counted = await tracker.getVideo(w.id);
    if (!own && !counted) throw new InputError('This is no video of the channel or of a channel it follows.');
    if (!own) return { channel: counted!.channelTitle, ...row(counted!), tags: (await tracker.withTags([counted!]))[0].tags };
    const [{ video: now }, numbers, curve] = await Promise.all([myChannel.forEdit(w.id), myChannel['video-numbers'](new URLSearchParams({ days: '90' })), myChannel.curve(new URLSearchParams({ video: w.id }))]);
    const row90 = numbers.connected ? numbers.videos.find((v) => v.id === w.id) : undefined, points = curve.connected ? curve.points : [];
    return {
      id: w.id, title: now.title, type: own.type, visibility: own.visibility, published: day(own.publishAt ?? own.publishedAt), length: clock(own.durationSec), views: own.views, likes: own.likes, comments: own.comments,
      timesUsualViews: counted?.outlierScore ?? null, description: now.description.slice(0, DESCRIPTION), tags: now.tags,
      last90Days: !numbers.connected ? NOT_CONNECTED : row90 ? numbersOf(row90) : 'YouTube counted no views in the last 90 days.',
      stillWatching: !curve.connected ? NOT_CONNECTED : points.length
        ? points.filter((_, i) => i % Math.ceil(points.length / CURVE_POINTS) === 0).map((p) => ({ at: clock(p.at * own.durationSec), percentOfViews: Math.round(p.watching * 100), against: p.comparedToOthers === null ? null : p.comparedToOthers >= 0.5 ? 'as good as videos of this length, or better' : 'worse than videos of this length' }))
        : 'YouTube has no retention curve for it yet.',
    };
  }

  async function numbers(w: Wish) {
    const got = await myChannel.analytics(params(w));
    if (!got.connected) throw new NoAccessError();
    const [traffic, terms] = await Promise.all([myChannel.traffic(params(w)), deps.analytics.topSearchTerms(daysOf(w))]);
    const total = ({ minutes, averageViewDuration, ...t }: typeof got.current) => ({ ...t, watchHours: Math.round(minutes / 6) / 10, averageWatched: clock(averageViewDuration) });
    const { minutes, averageViewDuration, ...change } = got.change;
    return {
      from: got.start, to: got.end, now: total(got.current), before: total(got.previous), changeInPercent: { ...change, watchHours: minutes, averageWatched: averageViewDuration },
      ...(got.viewsChangeFrom === 'views' ? {} : { note: 'YouTube changed how it counts views between the two periods. So "views" in changeInPercent is the change of engagedViews: never set it next to the two numbers of views.' }),
      ...(daysOf(w) === 90 ? {} : { byDay: got.days.map((d) => ({ day: d.day, views: d.views, subscribersGained: d.subscribersGained })) }),
      whereViewsCameFrom: traffic.connected ? traffic.traffic.map((t) => ({ from: t.from, views: t.views })) : null,
      searchTerms: terms.connected ? terms.terms.slice(0, ROWS).map((t) => ({ term: t.term, views: t.views })) : null,
    };
  }

  async function myAudit() {
    const { channel, score, scoreNote, categories, wins, videos, last28, retentionNote } = await deps.audit.read('');
    const { thumbnail, ...about } = channel;
    return { channel: about, score, scoreNote, categories, quickWins: wins, videosToImprove: videos.slice(0, BEST).map((v) => ({ id: v.id, title: v.title, views: v.views, fixes: v.fixes.map((f) => f.text) })), last28DaysAgainst28Before: last28, retentionNote };
  }

  async function outliers(w: Wish) {
    const followed = await tracker.videos();
    const hits = followed.filter((v) => v.channelId !== myId() && (v.outlierScore ?? 0) >= HITS_FROM && v.publishedAt >= since(HITS_DAYS) && (w.type === 'any' || v.isShort === (w.type === 'short')));
    return { lastDays: HITS_DAYS, atLeastTimesUsualViews: HITS_FROM, found: hits.length, videos: hits.sort((a, b) => b.outlierScore! - a.outlierScore!).slice(0, ROWS).map((v) => ({ channel: v.channelTitle, ...row(v) })) };
  }

  const uploadDays = ({ days }: Wish) => Math.min(90, days > 0 ? days : 7);
  async function newUploads(w: Wish) {
    const found = newest((await tracker.videos()).filter((v) => v.channelId !== myId() && v.publishedAt >= since(uploadDays(w))));
    return { lastDays: uploadDays(w), found: found.length, videos: found.slice(0, 2 * ROWS).map((v) => ({ channel: v.channelTitle, ...row(v) })) };
  }

  async function gaps() {
    const found = contentGaps(await tracker.withTags(await tracker.videos()), myId(), deps.now()).slice(0, BEST);
    return { lastDays: GAP_DAYS, atLeastChannels: GAP_CHANNELS, topics: found.map((g) => ({ topic: g.topic, channels: g.channels, videos: g.videos.slice(0, 5).map((v) => ({ id: v.id, title: v.title, timesUsualViews: v.score })) })) };
  }

  async function searchVideos(w: Wish) {
    const { videos } = await deps.outlierSearch.search(w.phrase, { kind: kindOf(w) }, false);
    return { searchedFor: w.phrase, found: videos.length, videos: videos.sort((a, b) => (b.outlierScore ?? 0) - (a.outlierScore ?? 0)).slice(0, ROWS).map((v) => ({ id: v.id, title: v.title, channelId: v.channelId, channel: v.channelTitle, channelSubscribers: v.channelSubscribers, published: day(v.publishedAt), views: v.views, timesUsualViews: v.outlierScore })) };
  }

  async function competitors() {
    const [{ channels }, videos] = await Promise.all([deps.channels.list(), tracker.videos()]);
    const by = Map.groupBy(videos, (v) => v.channelId);
    return {
      followed: channels.filter((c) => !c.isMine).length, channels: channels.map((c) => {
        const { newest: _, mostViewed, ...numbers } = summary(by.get(c.id) ?? []);
        return { id: c.id, title: c.title, handle: c.handle, isTheOwners: c.isMine, subscribers: c.subscribers, views: c.views, videos: c.videoCount, ...numbers, mostViewedTitle: mostViewed[0]?.title ?? null };
      }),
    };
  }

  async function channelVideos(w: Wish) {
    const channel = (await deps.channels.list()).channels.find((c) => c.id === w.id);
    if (!channel) throw new InputError('The owner does not follow this channel, so its videos are not counted.');
    return { channel: { id: channel.id, title: channel.title, subscribers: channel.subscribers, views: channel.views }, ...summary(await tracker.videos(channel.id)) };
  }

  async function suggested() {
    const { channels } = await deps.competitors.suggested();
    return { note: 'The owner does not follow these yet. They came up in searches of the owner.', channels: channels.map((c) => ({ id: c.id, title: c.title, handle: c.handle, subscribers: c.subscribers, views: c.views, videos: c.videoCount, foundWith: c.why.searches, topicsInCommon: c.why.topics })) };
  }

  type Scored = NonNullable<Awaited<ReturnType<Keywords['saved']>>[number]['score']>;
  const scoreOf = (s: Scored | null) => s && { overall: s.overall, volume: s.volume, competition: s.competition, viewsPerMonthOfTopVideos: s.demand, fewSearchIt: s.rare };
  async function knownKeywords() {
    const [page, saved, growing] = await Promise.all([deps.forYou.page(), deps.keywords.saved(), deps.rising.page({ scope: 'niche', period: 'week', language: 'all', topic: null })]);
    return {
      note: "Scores are youtubeIQ's own estimates from 0 to 100, no search volume of YouTube.", topics: page.topics,
      forYou: page.ideas.slice(0, ROWS).map((k) => ({ keyword: k.keyword, score: scoreOf(k.score) })), saved: saved.slice(0, ROWS).map((k) => ({ keyword: k.keyword, score: scoreOf(k.score) })),
      growing: growing.keywords.filter((k) => (k.vphGrowth ?? 0) > 0).sort((a, b) => b.vphGrowth! - a.vphGrowth!).slice(0, BEST).map((k) => ({ keyword: k.keyword, viewsPerHour: k.vph, growthIn7DaysPercent: Math.round(k.vphGrowth!) })),
    };
  }

  async function calendar() {
    const [{ drafts }, list] = await Promise.all([deps.drafts.list(), deps.optimize.list()]);
    return {
      planned: drafts.map((d) => ({ title: d.title, idea: d.idea, plannedFor: at(d.plannedAt) })),
      scheduledOnYouTube: list.videos.filter((v) => v.publishAt && v.visibility === 'scheduled').map((v) => ({ id: v.id, title: v.title, goesOut: at(v.publishAt) })),
      publishedInLast30Days: list.videos.filter((v) => v.visibility === 'public' && v.publishedAt >= since(30)).map((v) => ({ id: v.id, title: v.title, type: v.type, published: at(v.publishedAt) })), timezone: TIMEZONE, note: list.missing,
    };
  }

  /** Without the names of those who wrote them. */
  async function comments(w: Wish) {
    const titles = new Map((await deps.optimize.list()).videos.map((v) => [v.id, v.title]));
    if (w.id && !titles.has(w.id)) throw new InputError('This is no video of the channel.');
    const got = await myChannel.comments(new URLSearchParams(w.id ? { video: w.id } : {})), theirs = got.comments.filter((c) => c.authorChannelId !== myId());
    return { newest: theirs.slice(0, COMMENTS).map((c) => ({ text: c.text.slice(0, COMMENT_LENGTH), videoId: c.videoId, under: c.videoId && (titles.get(c.videoId) ?? null), on: day(c.publishedAt), likes: c.likes, replies: c.replyCount })), note: got.notice };
  }

  async function bestTime() {
    const { timezone, slotHours, used, mine, tracked, weekdays } = await deps.postingTimes.read(), from = used === 'mine' ? mine : tracked;
    return { timezone, basedOn: used === 'mine' ? "the channel's own videos" : 'the videos of the channels it follows', peaks: from.cells.filter((s) => s.peak).map((s) => ({ day: DAYS[s.day], from: `${s.hour}:00`, to: `${s.hour + slotHours}:00`, videos: s.videos, channels: s.channels.length, timesUsualViews: s.times })), note: [mine.note, from === mine ? '' : tracked.note, 'No peak means no time stands out.'].join(' '), weekdays: 'days' in weekdays ? { averageDayIs1: weekdays.days.map((d) => ({ day: DAYS[d.day], times: d.times })), note: weekdays.note } : NOT_CONNECTED };
  }

  const all: Record<string, Lookup> = {
    'channel-audit': { what: "the channel's size, our audit score with its parts, quick wins, videos to improve, and the last 28 days against the 28 before", page: '#/audit', mine: true, title: () => 'Channel audit', run: myAudit },
    'channel-analysis': { what: 'what the channel is about, who it is for and who watches, and which kinds of videos do best, as the owner corrected it, with the numbers behind each line', page: '#/analysis', mine: true, title: () => 'Channel analysis', run: deps.analysis.forCoach },
    'my-videos': { what: 'the newest and most viewed videos of the channel, with the views, watch time and subscribers of each in the last "days"', page: '#/optimize', mine: true, title: (w) => `My videos, last ${daysOf(w)} days`, run: myVideos },
    'my-analytics': { what: 'views, watch time and subscribers of the whole channel in the last "days" against as many days before, where the views came from, and the search terms', page: '#/feed', mine: true, title: (w) => `My analytics, last ${daysOf(w)} days`, run: numbers },
    video: { what: 'one video ("id"): numbers and tags, and for a video of the channel also its description, last 90 days and how long people watch', page: '#/optimize', mine: true, title: () => 'One video', named: (v) => `Video: “${v.title}”`, run: video },
    comments: { what: 'what viewers wrote lately under all videos of the channel, or under one of them ("id")', page: '#/comments', mine: true, title: (w) => (w.id ? 'Comments of one video' : 'Newest comments'), run: comments },
    calendar: { what: 'planned drafts, scheduled videos, and what came out in the last 30 days', page: '#/calendar', mine: true, title: () => 'Calendar', run: calendar },
    'best-time': { what: 'days and hours at which videos did better', page: '#/best-time', mine: true, title: () => 'Best time to post', run: bestTime },
    milestones: { what: "how far the channel is from YouTube's Partner Program", page: '#/milestones', mine: true, title: () => 'Milestones', run: async () => { const { partner } = await deps.milestones.read(); return { tiers: partner.tiers, counted: partner.counted }; } },
    competitors: { what: 'all channels the owner follows, next to their own: size, videos in 30 days, middle views', page: '#/competitors', title: () => 'Competitors', run: competitors },
    'channel-videos': { what: 'the newest and most viewed videos of one followed channel ("id")', page: '#/competitors', title: () => 'Videos of one channel', named: (c) => `Videos of ${c.channel.title}`, run: channelVideos },
    'suggested-channels': { what: 'channels the owner does not follow yet and may want to track', page: '#/competitors', title: () => 'Suggested competitors', run: suggested },
    outliers: { what: `videos of followed channels from the last ${HITS_DAYS} days with at least ${HITS_FROM} times the usual views of their channel ("type")`, page: '#/research/videos', title: () => 'Outliers of my competitors', run: outliers },
    'new-uploads': { what: 'what followed channels published in the last "days"', page: '#/competitors', title: (w) => `New uploads of competitors, last ${uploadDays(w) === 1 ? 'day' : `${uploadDays(w)} days`}`, run: newUploads },
    'content-gaps': { what: `topics in titles of at least ${GAP_CHANNELS} followed channels in the last ${GAP_DAYS} days that stand in no title or tag of the channel`, page: '#/create', title: () => 'Content gaps', run: gaps },
    'youtube-changes': { what: "what YouTube itself announced lately, read from its policy page, its blog and its channel for creators; a date is a day, or a month where the page gives no more", page: 'https://support.google.com/youtube/answer/10008196', title: () => "YouTube's official news", run: deps.news },
    keywords: { what: 'topics, keyword ideas and saved keywords with the scores we know, and which are growing', page: '#/research/for-you', title: () => 'My keywords', run: knownKeywords },
    'search-videos': { what: 'videos on all of YouTube for a "phrase" ("type"), with their views against the usual of their channel. It costs one of the few YouTube searches of the day and the owner is asked first: only when the free lookups can\'t answer', page: '#/research/videos', title: (w) => `YouTube search: “${w.phrase}”${w.type === 'short' ? ', Shorts' : ''}`, free: (w) => deps.outlierSearch.isFree(w.phrase, kindOf(w)), run: searchVideos },
    'score-keyword': { what: 'the score of one keyword ("phrase"). It costs one YouTube search like search-videos', page: '#/research/keywords', title: (w) => `Keyword score: “${w.phrase}”`, free: async (w) => (await deps.keywords.bulk([w.phrase])).rows[0].free, run: async (w) => { const { keyword } = await deps.keywords.search(w.phrase); return { keyword: keyword.keyword, ...scoreOf(keyword), note: "youtubeIQ's own estimate, no search volume of YouTube." }; } },
  };

  /** Why a wish can't be looked up at all; null: it can. */
  function wrong({ name, id, phrase }: Wish): string | null {
    if (['search-videos', 'score-keyword'].includes(name) && !phrase.trim()) return 'It needs a phrase.';
    if (['video', 'channel-videos'].includes(name) && !id) return 'It needs an ID.';
    return name === 'video' || name === 'comments' ? (id && !/^[\w-]{11}$/.test(id) ? 'This is no video ID.' : null) : null;
  }

  /** The data for the AI. A lookup that can't be made says why; the others stay. */
  async function run(w: Wish): Promise<{ title: string; ok: boolean; data: unknown }> {
    const { title, named, run } = all[w.name], no = (why: string) => ({ title: title(w), ok: false, data: { notAvailable: why } }), bad = wrong(w);
    if (bad) return no(bad);
    try {
      const data = await run(w);
      return { title: named?.(data) ?? title(w), ok: true, data };
    } catch (err) {
      if (isPlain(err)) return no(err.message || NOT_CONNECTED);
      console.error(`Coach, ${w.name}: ${err instanceof Error ? err.message : err}`);
      return no('It could not be read just now.');
    }
  }

  return {
    names: Object.keys(all), forAi: Object.entries(all).map(([name, l]) => `${name}: ${l.what}`),
    title: (w: Wish) => all[w.name].title(w), page: (w: Wish) => all[w.name].page, isMine: (w: Wish) => all[w.name].mine === true,
    /** Costs a YouTube search now, or may. */
    costs: async (w: Wish) => Boolean(all[w.name].free) && !wrong(w) && !await all[w.name].free!(w).catch(() => false),
    run,
  };
}

export type CoachLookups = ReturnType<typeof createCoachLookups>;
