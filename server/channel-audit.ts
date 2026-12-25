import { PRIVATE_CACHE, type Analytics, type ReportQuery } from './analytics.ts';
import { ChannelNotFoundError, parseChannelInput, type Channels } from './channels.ts';
import { MIN_BASE } from './compare.ts';
import { table, type MyChannel } from './my-channel.ts';
import { median } from './outliers.ts';
import type { Searches } from './searches.ts';
import { unlessSwitched } from './settings.ts';
import type { Store } from './store.ts';
import { isShort } from './tracker.ts';
import { checks, used, type Details } from './video-text.ts';
import { NoAccessError, YouTubeError, type ChannelInfo, type ChannelRef, type VideoInfo, type YouTube } from './youtube.ts';

const DAY = 86_400_000;
const KEPT = 'audit:';
const byHandle = (handle: string) => KEPT + '@' + handle.replace(/^@/, '').toLowerCase();
const LAST28 = PRIVATE_CACHE + 'audit28'; // goes with the connection
/** What reading a channel costs: the channel, its newest uploads and those videos. */
export const AUDIT_UNITS = 3;

const NEWEST = 10; // SEO, engagement and views per subscriber look at this many videos
const WEEKS = 8, MIN_DAYS = 28;
const MIN_VIEWS = 100, FULL_ENGAGEMENT = 3; // percent
const MIN_SUBSCRIBERS = 100, SETTLED_DAYS = 7, MIN_SETTLED = 3, FULL_VIEWS_PER_SUBSCRIBER = 10; // percent
const MIN_CATEGORIES = 3; // fewer say too little about a whole channel
/** Points for a last video at most this many days old; older: none. */
const RECENCY: [days: number, points: number][] = [[7, 15], [14, 11], [30, 6], [60, 3]];
const MIN_WATCHED = 50, MIN_WATCHED_VIDEOS = 3, LOW_RETENTION = 0.75;

export const RULES = {
  consistency: { name: 'Upload consistency', of: 20, rule: `The share of the last ${WEEKS} weeks with at least one new public video; every week gives all points. A younger channel is judged by the weeks since its first video, from ${MIN_DAYS} days on; one whose 50 newest videos don't go back ${WEEKS} weeks by the weeks they cover.` },
  seo: { name: 'SEO', of: 20, rule: `Checks on each of the ${NEWEST} newest videos: a title of 20 to 60 characters, a description of more than 300 characters, 10 tags or more, and chapters on videos longer than 3 minutes. All checks passed gives all points.` },
  engagement: { name: 'Engagement rate', of: 25, rule: `Likes and comments per 100 views on the ${NEWEST} newest videos. ${FULL_ENGAGEMENT}% or more gives all points, less gives its share. Of 20 YouTube channels about AI, half had 1.7% or more (December 2026).` },
  viewsPerSubscriber: { name: 'Views per subscriber', of: 20, rule: `The usual (median) views of the ${NEWEST} newest videos that are at least ${SETTLED_DAYS} days old, against the subscribers. ${FULL_VIEWS_PER_SUBSCRIBER}% or more gives all points, less gives its share. Of 20 YouTube channels about AI, half had 4.6% or more (December 2026).` },
  recency: { name: 'Posting recency', of: 15, rule: `Days since the last public video: ${RECENCY.map(([days, points]) => `up to ${days} gives ${points}`).join(', ')}, longer ago gives none.` },
} as const;
type Key = keyof typeof RULES;
/** `points` is null when there is too little to judge, and `note` says what is missing. */
type Category = { key: Key; name: string; rule: string; of: number; points: number | null; number: string | null; note: string | null };

type Kind = 'title' | 'description' | 'tags' | 'chapters' | 'retention';
export type Fix = { kind: Kind; text: string };
type Facts = Pick<VideoInfo, 'id' | 'title' | 'thumbnail' | 'publishedAt' | 'views' | 'likes' | 'comments'> & { type: 'long' | 'short'; checks: number; fixes: Fix[] };
type Kept = { channel: Omit<ChannelInfo, 'uploadsPlaylist'>; videos: Facts[]; more: boolean; updatedAt: string };

/** A number of the last 28 days and of the 28 before; null: there is none, which is not the same as 0. */
export type Compared = { now: number | null; before: number | null; change: number | null };
type Named = Compared & { name: string };
type Failed = { error: string };
type Watched = { id: string; views: number; percent: number };

const n = (x: number) => x.toLocaleString('en-US');
const count = (x: number, one: string) => `${n(x)} ${one}${x === 1 ? '' : 's'}`;
const percent = (x: number) => (x > 0 && x < 0.1 ? 'less than 0.1%' : `${Math.round(x * 10) / 10}%`);
const daysAgo = (days: number) => (days === 0 ? 'today' : `${count(days, 'day')} ago`);
const sum = (all: number[]) => all.reduce((a, b) => a + b, 0);
export const compare = (now: number | null, before: number | null, enough = (before ?? 0) >= MIN_BASE): Compared =>
  ({ now, before, change: enough && now !== null && before ? Math.round(((now - before) / before) * 100) : null });

/** What the description and the tags lack, by the Optimize checklist. */
export function lacks(v: Details): Fix[] {
  const all = checks(v, 0), letters = used(v, 'description');
  const fixes: (Fix | false)[] = [
    !all.description[0].ok && { kind: 'description', text: letters ? `Short description: ${count(letters, 'character')}, more than 300 is better` : 'No description' },
    !all.tags[0].ok && { kind: 'tags', text: v.tags.length ? `Few tags: ${count(v.tags.length, 'tag')}, 10 or more is better` : 'No tags' },
  ];
  return fixes.filter((f) => f !== false);
}

/** The Optimize checklist on one video, as far as this score uses it. */
function facts(v: VideoInfo): Facts {
  const all = checks(v, v.durationSec), type = isShort(v.durationSec) ? 'short' as const : 'long' as const;
  const chapters = type === 'long' && v.durationSec > 0; // 0: a live stream or unknown
  const fixes: (Fix | false)[] = [
    !all.title[0].ok && { kind: 'title', text: `Title of ${count(used(v, 'title'), 'character')}: 20 to 60 is best` },
    ...lacks(v),
    chapters && !all.chapters.every((c) => c.ok) && { kind: 'chapters', text: 'No chapters that YouTube accepts' },
  ];
  const { id, title, thumbnail, publishedAt, views, likes, comments } = v;
  return { id, title, thumbnail, publishedAt, views, likes, comments, type, checks: chapters ? 4 : 3, fixes: fixes.filter((f) => f !== false) };
}

/** The five categories. `videos` are the newest public ones, newest first; `more`: the channel has older ones too. */
function judge({ channel, videos, more }: Kept, now: number): Category[] {
  const judged = (key: Key, share: number, number: string): Category => ({ key, ...RULES[key], points: Math.round(RULES[key].of * Math.min(1, share)), number, note: null });
  const unknown = (key: Key, note: string): Category => ({ key, ...RULES[key], points: null, number: null, note });
  if (!videos.length) return (Object.keys(RULES) as Key[]).map((key) => unknown(key, 'There is no public video yet.'));
  const age = (v: Facts) => Math.max(0, Math.floor((now - Date.parse(v.publishedAt)) / DAY));
  const newest = videos.slice(0, NEWEST), many = newest.length === 1 ? 'the newest video' : `the ${newest.length} newest videos`;

  function consistency() {
    const first = age(videos.at(-1)!);
    if (!more && first < MIN_DAYS) return unknown('consistency', `Too little data: the first video came out ${daysAgo(first)}, and a rhythm takes at least ${MIN_DAYS} days to see.`);
    const weeks = Math.min(WEEKS, Math.floor(first / 7) + 1);
    const active = new Set(videos.map((v) => Math.floor(age(v) / 7)).filter((week) => week < weeks)).size;
    return judged('consistency', active / weeks, `${active} of the last ${count(weeks, 'week')} had a new video${more && weeks < WEEKS ? ` (the ${videos.length} newest videos go back no further)` : ''}`);
  }
  function seo() {
    const all = sum(newest.map((v) => v.checks)), passed = all - sum(newest.map((v) => v.fixes.length));
    return judged('seo', passed / all, `${passed} of ${all} checks passed on ${many}`);
  }
  function engagement() {
    const shown = newest.filter((v) => v.likes !== null), hidden = newest.length - shown.length, off = shown.filter((v) => v.comments === null).length;
    if (!shown.length) return unknown('engagement', `The likes on ${many} are hidden.`);
    const but = (hidden ? `. ${hidden} of ${many} ${hidden === 1 ? 'hides its' : 'hide their'} likes and ${hidden === 1 ? "doesn't" : "don't"} count` : '')
      + (off ? `. ${off} ${off === 1 ? 'has' : 'have'} comments turned off, so only likes count there` : '');
    const views = sum(shown.map((v) => v.views));
    if (views < MIN_VIEWS) return unknown('engagement', `Too little data: ${count(views, 'view')} on ${hidden ? 'the videos that show their likes' : many}; it takes ${MIN_VIEWS}${but}.`);
    const reactions = sum(shown.map((v) => v.likes! + (v.comments ?? 0))), rate = (100 * reactions) / views;
    return judged('engagement', rate / FULL_ENGAGEMENT, `${percent(rate)}: ${n(reactions)} likes and comments on ${n(views)} views${but}`);
  }
  function viewsPerSubscriber() {
    const subscribers = channel.subscribers, settled = videos.filter((v) => age(v) >= SETTLED_DAYS).slice(0, NEWEST);
    if (subscribers === null) return unknown('viewsPerSubscriber', 'The channel hides how many subscribers it has.');
    if (subscribers < MIN_SUBSCRIBERS) return unknown('viewsPerSubscriber', `Too little data: ${count(subscribers, 'subscriber')}; below ${MIN_SUBSCRIBERS} this says nothing yet.`);
    if (settled.length < MIN_SETTLED) return unknown('viewsPerSubscriber', `Too little data: ${count(settled.length, 'video')} of at least ${SETTLED_DAYS} days old; it takes ${MIN_SETTLED}.`);
    const views = median(settled.map((v) => v.views)), rate = (100 * views) / subscribers;
    return judged('viewsPerSubscriber', rate / FULL_VIEWS_PER_SUBSCRIBER, `${percent(rate)}: usually ${n(Math.round(views))} views, for ${n(subscribers)} subscribers`);
  }
  function recency() {
    const days = age(videos[0]);
    return judged('recency', (RECENCY.find(([upTo]) => days <= upTo)?.[1] ?? 0) / RULES.recency.of, `The last video came out ${daysAgo(days)}`);
  }
  return [consistency(), seo(), engagement(), viewsPerSubscriber(), recency()];
}

const WIN: Record<Exclude<Kind, 'retention'>, string> = {
  title: 'Bring titles to 20 to 60 characters', description: 'Write descriptions of more than 300 characters', tags: 'Give videos 10 tags or more', chapters: 'Add chapters',
};

/** The quickest ways to a higher score, best first. `gain`: about how many points of 100 each brings. */
function quickWins({ videos }: Kept, categories: Category[], now: number) {
  const newest = videos.slice(0, NEWEST), all = sum(newest.map((v) => v.checks)), of = sum(categories.map((c) => (c.points === null ? 0 : c.of)));
  const wins: { kind: Kind | 'recency'; text: string; gain: number }[] = [];
  const recency = categories.find((c) => c.key === 'recency')!;
  if (recency.points !== null && recency.points < recency.of) {
    wins.push({ kind: 'recency', text: `Publish a video: the last one came out ${daysAgo(Math.floor((now - Date.parse(videos[0].publishedAt)) / DAY))}`, gain: (100 * (recency.of - recency.points)) / of });
  }
  for (const [kind, text] of Object.entries(WIN) as [Exclude<Kind, 'retention'>, string][]) {
    const failing = newest.filter((v) => v.fixes.some((f) => f.kind === kind)).length;
    if (failing) wins.push({ kind, text: `${text}: ${failing} of the ${newest.length} newest ${failing === 1 ? 'needs' : 'need'} it`, gain: (100 * RULES.seo.of * failing) / all / of });
  }
  return wins.sort((a, b) => b.gain - a.gain).map((w) => ({ ...w, gain: Math.round(w.gain) }));
}

/** Which videos are watched much less far than my others of the same kind, and why some can't be judged. */
function lowRetention(videos: Facts[], watched: Watched[]) {
  const low = new Map<string, Fix>(), enough = new Map(watched.filter((w) => w.views >= MIN_WATCHED).map((w) => [w.id, w.percent]));
  const unjudged: string[] = [];
  for (const [type, name] of [['long', 'long videos'], ['short', 'Shorts']] as const) {
    const kind = videos.filter((v) => v.type === type), group = kind.filter((v) => enough.has(v.id));
    if (group.length < MIN_WATCHED_VIDEOS) {
      if (kind.length) unjudged.push(name);
      continue;
    }
    const usual = median(group.map((v) => enough.get(v.id)!));
    for (const v of group) {
      const share = enough.get(v.id)!;
      if (share < LOW_RETENTION * usual) low.set(v.id, { kind: 'retention', text: `Low retention: viewers see ${percent(share)} of it, ${percent(usual)} is usual for your ${name}` });
    }
  }
  return { low, note: unjudged.length ? `Too little data to find low retention among your ${unjudged.join(' and ')}: it takes ${MIN_WATCHED_VIDEOS} of a kind with ${MIN_WATCHED} views each in 28 days.` : null };
}

/** Why YouTube Analytics gave nothing, for the page. */
export function unread(err: unknown): Failed {
  if (err instanceof NoAccessError) throw err;
  if (!(err instanceof YouTubeError)) console.error(err);
  return { error: err instanceof YouTubeError ? err.message : 'YouTube Analytics could not be reached just now.' };
}

const ONLY_OWNER = 'YouTube shows these only to the channel\'s owner: watch time, retention, subscribers gained and lost, traffic sources, search terms, end screens and cards.';
const END_SCREENS = "Google's YouTube Analytics reports don't offer end screen clicks. These are the views that came from an end screen.";

/** Channel audit: a score for any public channel from what everybody can see, and for mine the last 28 days against the 28 before. */
export function createChannelAudit(deps: {
  store: Store; youtube: YouTube; channels: Channels; searches: Searches; analytics: Analytics; myChannel: MyChannel; now: () => Date;
}) {
  const { youtube, channels, searches, analytics } = deps;

  /** `make` once a day, and anew when `fresh`. `keep`: the keys to find it under again; none when it isn't worth keeping. */
  async function daily<T extends { updatedAt: string }>(key: string, fresh: boolean, make: () => Promise<{ made: T; keep: string[] }>): Promise<T> {
    const hit = fresh ? null : await searches.cached<T>(key);
    if (hit) return hit;
    const { made, keep } = await make();
    await searches.keepAll(new Map(keep.map((k) => [k, made])));
    return made;
  }

  const keyOf = (ref: ChannelRef) => ('id' in ref ? KEPT + ref.id : byHandle(ref.handle));

  /** The channel and its 50 newest public videos. */
  async function publicPart(input: string, fresh: boolean): Promise<Kept> {
    const ref = input ? parseChannelInput(input) : await channels.own();
    const key = keyOf(ref);
    return daily(key, fresh, async () => {
      const info = await youtube.getChannel(ref);
      if (!info) throw new ChannelNotFoundError(`Channel not found: ${input || 'your own'}`);
      const { uploadsPlaylist, ...channel } = info;
      const { uploads, next } = await youtube.getUploadsPage(uploadsPlaylist).catch((err) => {
        if (err instanceof YouTubeError && err.status === 404) return { uploads: [], next: undefined }; // a channel that never uploaded has no list
        throw err;
      });
      const videos = (await youtube.getVideos(uploads.map((u) => u.videoId))).filter((v) => v.visibility === 'public').map(facts)
        .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
      return { made: { channel, videos, more: Boolean(next), updatedAt: deps.now().toISOString() }, keep: [key, KEPT + channel.id, byHandle(channel.handle)] };
    });
  }

  /** My numbers of the last 28 days YouTube has counted, and of the 28 before. One report that fails doesn't take the others along. */
  async function readLast28() {
    const updatedAt = deps.now().toISOString();
    const all = await deps.myChannel.analytics(new URLSearchParams({ days: '28' }));
    if (!all.connected) throw new NoAccessError();
    const { start, end, current, previous } = all;
    const back = (days: number) => new Date(Date.parse(start) - days * DAY).toISOString().slice(0, 10);
    const beforeStart = back(28), beforeEnd = back(1);

    const report = async (query: Omit<ReportQuery, 'startDate' | 'endDate'>, startDate = start, endDate = end) => {
      const answer = await analytics.report({ startDate, endDate, ...query });
      if (!answer.connected) throw new NoAccessError();
      return table(answer.report);
    };
    /** Both periods of one report. */
    const both = (query: Omit<ReportQuery, 'startDate' | 'endDate'>) => Promise.all([report(query), report(query, beforeStart, beforeEnd)]);
    async function part<T>(work: () => Promise<T>): Promise<T | Failed> {
      try { return await work(); } catch (err) { return unread(err); }
    }
    /** The views by one dimension in both periods, most of now first. */
    async function views(dimension: string, rest: Partial<ReportQuery>): Promise<{ rows: Named[] }> {
      const [now, before] = (await both({ metrics: ['views'], dimensions: [dimension], sort: '-views', maxResults: 25, ...rest }))
        .map((rows) => new Map(rows.map((r) => [String(r[dimension]), Number(r.views)]).filter(([, count]) => count) as [string, number][]));
      return {
        rows: [...new Set([...now.keys(), ...before.keys()])].map((name) => ({ name, ...compare(now.get(name) ?? null, before.get(name) ?? null) }))
          .sort((a, b) => (b.now ?? 0) - (a.now ?? 0) || (b.before ?? 0) - (a.before ?? 0)),
      };
    }
    const [traffic, searches, cards, watched] = await Promise.all([
      part(() => views('insightTrafficSourceType', { maxResults: 50 })),
      part(() => views('insightTrafficSourceDetail', { filters: 'insightTrafficSourceType==YT_SEARCH' })),
      part(async () => {
        const [now, before] = (await both({ metrics: ['cardImpressions', 'cardClicks'], dimensions: [] })).map(([row]) => {
          const shown = Number(row?.cardImpressions ?? 0) || null;
          return { shown, clicks: shown && Number(row.cardClicks ?? 0) }; // no card shown: nothing could be clicked
        });
        return { shown: compare(now.shown, before.shown), clicks: compare(now.clicks, before.clicks) };
      }),
      part(async (): Promise<{ videos: Watched[] }> => ({
        videos: (await report({ metrics: ['views', 'averageViewPercentage'], dimensions: ['video'], sort: '-views', maxResults: 200 }))
          .map((r) => ({ id: String(r.video), views: Number(r.views), percent: Number(r.averageViewPercentage ?? 0) })),
      })),
    ]);

    const old = previous.views ? previous : null, enough = current.views >= MIN_BASE && previous.views >= MIN_BASE;
    const numbers = !current.views ? null : {
      views: compare(current.views, old && old.views), minutes: compare(Math.round(current.minutes), old && Math.round(old.minutes)),
      subscribersGained: compare(current.subscribersGained, old && old.subscribersGained), subscribersLost: compare(current.subscribersLost, old && old.subscribersLost),
      averageViewPercentage: compare(current.averageViewPercentage, old && old.averageViewPercentage, enough),
      averageViewDuration: compare(current.averageViewDuration, old && old.averageViewDuration, enough),
    };
    const endRow = 'error' in traffic ? null : traffic.rows.find((r) => r.name === 'END_SCREEN');
    return {
      connected: true as const, start, end, beforeStart, beforeEnd, updatedAt, numbers, traffic, searches, cards, watched,
      notice: !numbers ? 'YouTube has counted no views in these 28 days.' : old ? null : 'Nothing to compare with: YouTube counted no views in the 28 days before.',
      endScreens: { note: END_SCREENS, ...('error' in traffic ? traffic : { views: compare(endRow?.now ?? null, endRow?.before ?? null) }) },
    };
  }
  type Last28 = Awaited<ReturnType<typeof readLast28>>;

  async function last28(fresh: boolean): Promise<Last28 | ({ connected: true } & Failed) | { connected: false; reconnect?: true }> {
    const state = await analytics.connection();
    if (!state.connected) return state;
    try {
      return await daily<Last28>(LAST28, fresh, async () => {
        const made = await unlessSwitched(deps.store, readLast28);
        const failed = [made.traffic, made.searches, made.cards, made.watched].some((p) => 'error' in p);
        return { made, keep: !failed && (await analytics.connection()).connected ? [LAST28] : [] }; // removed meanwhile: keep nothing
      });
    } catch (err) {
      if (err instanceof NoAccessError) return { connected: false, reconnect: true };
      return { connected: true, ...unread(err) };
    }
  }

  /** For the page, which gets each video's retention as a fix. `first`: the day my first video came out, when known. */
  function shown(mine: Awaited<ReturnType<typeof last28>>, first?: string) {
    if (!mine.connected || 'error' in mine) return mine;
    const { watched, ...rest } = mine;
    return { ...rest, notice: rest.notice ?? (first && first > mine.beforeStart ? `Your first video came out on ${first}, so the 28 days before were not full ones: the changes look bigger than they are.` : null) };
  }

  /** The audit of `input` (a handle, link or ID; empty: my channel). */
  async function read(input: string, fresh = false) {
    const kept = await publicPart(input.trim(), fresh), now = deps.now().getTime();
    const isMine = await channels.isMine(kept.channel);
    const categories = judge(kept, now), known = categories.filter((c) => c.points !== null);
    const score = known.length >= MIN_CATEGORIES ? Math.round((100 * sum(known.map((c) => c.points!))) / sum(known.map((c) => c.of))) : null;

    const mine = isMine ? await last28(fresh) : null;
    let low = new Map<string, Fix>(), retentionNote: string | null = null;
    if (mine) {
      if (!mine.connected) retentionNote = 'To find videos with low retention, connect your channel to Google in Channel Settings.';
      else if ('error' in mine || 'error' in mine.watched) retentionNote = 'Low retention was not checked: YouTube Analytics gave no numbers just now.';
      else ({ low, note: retentionNote } = lowRetention(kept.videos, mine.watched.videos));
    }
    const videos = kept.videos.map(({ id, title, thumbnail, publishedAt, views, type, fixes }) => ({ id, title, thumbnail, publishedAt, views, type, fixes: low.has(id) ? [low.get(id)!, ...fixes] : fixes }))
      .filter((v) => v.fixes.length).sort((a, b) => b.fixes.length - a.fixes.length); // as many: the newest first

    const first = kept.more ? undefined : kept.videos.at(-1)?.publishedAt.slice(0, 10);
    return {
      channel: { ...kept.channel, isMine, lastVideoAt: kept.videos[0] ? new Date(kept.videos[0].publishedAt).toISOString() : null },
      score, categories, wins: quickWins(kept, categories, now), videos, checked: kept.videos.length, retentionNote,
      scoreNote: score === null ? `Too little data for a score: ${known.length} of 5 categories can be judged, and it takes ${MIN_CATEGORIES}.`
        : known.length < 5 ? `From ${known.length} of 5 categories: the others can't be judged, as they say themselves, and don't count.` : 'From all 5 categories.',
      last28: mine && shown(mine, first), missing: isMine ? null : ONLY_OWNER, units: AUDIT_UNITS, updatedAt: kept.updatedAt,
    };
  }

  /** After a change to one of my videos: the next look reads the public part anew. */
  async function forget() {
    const mine = await channels.own(), kept = await searches.cached<Kept>(keyOf(mine));
    await deps.store.run('DELETE FROM keyword_cache WHERE cache_key IN ($1, $2)', [byHandle(mine.handle), KEPT + ('id' in mine ? mine.id : kept?.channel.id)]);
  }

  return { read, forget };
}

export type Audits = ReturnType<typeof createChannelAudit>;
export type ChannelAudit = Awaited<ReturnType<Audits['read']>>;
