import { MIN_SCORE, MIN_VIEWS, reason } from './alerts.ts';
import type { Analytics } from './analytics.ts';
import { DEFAULT_PERIOD } from './analytics-periods.ts';
import { HOUR, viewsAt } from './best-time.ts';
import { compare, lacks, type Audits, type Compared, type Fix } from './channel-audit.ts';
import type { Channels } from './channels.ts';
import type { Competitors } from './competitors.ts';
import { MIN_BASE } from './compare.ts';
import { OVER, UNDER } from './feed-rules.ts';
import { manilaDay, plus, type createMilestones, type Milestones } from './milestones.ts';
import { table } from './my-channel.ts';
import { median, MEDIAN_OF } from './outliers.ts';
import { pacificDay } from './pacific.ts';
import type { Rising } from './rising.ts';
import { channelNow, MY_CHANNEL, readSetting, writeSetting } from './settings.ts';
import type { Queries, Store } from './store.ts';
import { snapshotInterval, type Tracker } from './tracker.ts';
import type { Details } from './video-text.ts';
import type { YouTube } from './youtube.ts';

const DAY = 24 * HOUR;
/** How long a card shows. */
const SHOWN_DAYS = 14;
const BREAKOUTS_A_DAY = 3, BREAKOUT_DAYS = 14;
/** Channels on one card: from this many new ones on, at most that many. */
const NEW_CHANNELS = 3, MAX_CHANNELS = 4;
const MIN_GROWTH = 25; // percent: a keyword growing less is no news
const TOP = 5; // search terms and related videos on a card
/** Settings: the last day in Manila the once-a-day cards of the hourly job were tried, and whether with my Google connection. */
const TRIED = 'feed_tried';
/** My latest video is judged from this age on, against this many earlier ones of its kind. */
const EARLY = DAY, MIN_COMPARED = 5;
const LATE = 3 * HOUR; // a check later than planned by more than this didn't find the video, or no job ran
const MAKER_MS = 30_000; // a maker that hangs must not take the job's 300 seconds

type Suggested = Awaited<ReturnType<Competitors['suggested']>>['channels'][number];
type Video = Awaited<ReturnType<Tracker['videos']>>[number];
/** What each kind of card holds: the numbers of the moment it was made. */
type Data = {
  breakout: { video: Video };
  competitors: { channels: (Pick<Suggested, 'id' | 'title' | 'thumbnail' | 'subscribers' | 'why'> & { tracked: boolean })[] };
  keyword: NonNullable<Awaited<ReturnType<Rising['trending']>>['trending']>;
  details: { video: { id: string; title: string; thumbnail: string | null }; fixes: Fix[] };
  terms: { days: number; terms: { term: string; views: number; minutes: number }[] };
  related: { days: number; videos: { id: string; title: string; channelTitle: string; thumbnail: string | null; views: number }[] };
  milestone: { channel: string; metric: Milestones['kinds'][number]['key']; at: number; on: string };
  /** From one of our daily counts to the one 7 days later, and the same 7 days earlier. */
  recap: { from: string; to: string; views: Compared; subscribers: Compared; uploads: Compared };
};
type Kind = keyof Data;
/** The cards about my own channel. */
const ABOUT_ME: Kind[] = ['details', 'terms', 'related', 'milestone', 'recap'];
export type Card = { [K in Kind]: { id: number; kind: K; madeAt: string } & Data[K] }[Kind];

/** The Feed: cards made by the hourly and daily jobs, one per event, and how my latest video does (DECISIONS #44). */
export function createFeed(deps: {
  store: Store; channels: Channels; tracker: Tracker; competitors: Competitors; rising: Rising; audit: Audits; analytics: Analytics;
  milestones: ReturnType<typeof createMilestones>; youtube: YouTube; now: () => Date;
}) {
  const { store, channels, tracker } = deps;
  const ago = (days: number) => new Date(deps.now().getTime() - days * DAY).toISOString();

  /** My channel's row on Competitors; the cards about it need it there, as the rest of the daily job does. */
  const followedMine = async () => (await channels.list()).channels.find((c) => c.isMine);

  /**
   * Makes the card of `event`, unless there was one already. How many were made: 1 or 0. A private one is not kept once
   * the connection was removed. `channel`: the one it is about, which must still be mine.
   */
  const keep = <K extends Kind>(kind: K, event: string, data: Data[K], channel: string | null = null, isPrivate = false) => store.run(
    `INSERT INTO feed_cards (event, kind, made_at, data, private) SELECT $1, $2, $3, $4, $5::int
      WHERE ($5::int = 0 OR EXISTS (SELECT 1 FROM analytics_connection WHERE status = 'ok'))
        AND ($6::text IS NULL OR $6::text = COALESCE((SELECT value::jsonb ->> 'id' FROM settings WHERE key = '${MY_CHANNEL}'), '-')) ON CONFLICT DO NOTHING`,
    [`${kind}:${event}`, kind, deps.now().toISOString(), JSON.stringify(data), isPrivate ? 1 : 0, channel]);

  /** New videos of the channels I follow that do as well as an alert asks, a few a day. */
  async function breakouts() {
    const today = Number((await store.get<{ n: number }>("SELECT count(*) AS n FROM feed_cards WHERE kind = 'breakout' AND made_at > $1", [ago(1)]))!.n);
    if (today >= BREAKOUTS_A_DAY) return 0; // reading every video is the costly part
    const mine = (await followedMine())?.id;
    const found = (await tracker.videos()).filter((v) => v.channelId !== mine && v.publishedAt > ago(BREAKOUT_DAYS) && v.views >= MIN_VIEWS && (v.outlierScore ?? 0) >= MIN_SCORE)
      .sort((a, b) => b.outlierScore! - a.outlierScore! || b.views - a.views);
    let made = 0;
    for (const video of found) if (today + made < BREAKOUTS_A_DAY) made += await keep('breakout', video.id, { video });
    return made;
  }

  /** The Monday of this week in Manila: a weekly card is made once from then on. */
  function monday() {
    const today = manilaDay(deps.now().toISOString());
    return plus(today, -((new Date(today).getUTCDay() + 6) % 7));
  }
  const events = async (kind: Kind) => (await store.all<{ event: string }>('SELECT event FROM feed_cards WHERE kind = $1 AND kept_for IS NULL', [kind])).map((r) => r.event.slice(kind.length + 1));

  /** Channels worth tracking that were on no card yet, once the card before is done with. */
  async function suggestions() {
    if ((await cards()).some((c) => c.kind === 'competitors')) return 0;
    const shown = new Set((await events('competitors')).flatMap((e) => e.split(',')));
    const fresh = (await deps.competitors.suggested(shown)).channels.slice(0, MAX_CHANNELS);
    if (fresh.length < NEW_CHANNELS) return 0;
    return keep('competitors', fresh.map((c) => c.id).join(), { channels: fresh.map(({ id, title, thumbnail, subscribers, why }) => ({ id, title, thumbnail, subscribers, why, tracked: false })) });
  }

  /** The followed keyword whose views per hour grew most in a week. */
  async function keyword() {
    const { trending } = await deps.rising.trending();
    return trending && trending.growth! >= MIN_GROWTH ? keep('keyword', trending.keyword, trending) : 0;
  }

  /** What an open card about video `id` says is still missing; nothing any more: the card is done. */
  const recheck = (id: string, fixes: Fix[]) => (fixes.length
    ? store.run("UPDATE feed_cards SET data = (data::jsonb || $1::jsonb)::text WHERE event = $2 AND data <> '{}'", [JSON.stringify({ fixes }), 'details:' + id])
    : store.run('UPDATE feed_cards SET dismissed_at = $1 WHERE event = $2 AND dismissed_at IS NULL', [deps.now().toISOString(), 'details:' + id]));

  /** One of my videos a day with few tags or a short description, the newest first. */
  async function details(me: string) {
    if (!await followedMine()) return 0;
    const { videos } = await deps.audit.read('', true); // yesterday's answer may show what I have fixed since
    const lacking = new Map(videos.map((v) => [v.id, v.fixes.filter((f) => f.kind === 'tags' || f.kind === 'description')]));
    for (const id of await events('details')) await recheck(id, lacking.get(id) ?? []);
    for (const { id, title, thumbnail } of videos.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))) {
      const fixes = lacking.get(id)!;
      if (fixes.length && await keep('details', id, { video: { id, title, thumbnail }, fixes }, me)) return 1;
    }
    return 0;
  }

  /** My week, from Monday on: what my channel gained between two of our daily counts 7 days apart, against the 7 days before. */
  async function recap(me: string) {
    const mine = await followedMine(), week = monday();
    const days = (mine && (await channels.dailyTotals()).get(mine.id)) ?? [];
    const on = (day: string) => days.find((d) => d.day === day), ago = (d: { day: string }, back: number) => on(plus(d.day, -back));
    const end = days.find((d) => d.day >= plus(week, -1) && ago(d, 7)); // from Sunday's count on; after a missed night a later one
    const start = end && ago(end, 7), before = end && ago(end, 14);
    if (!end || !start) return 0;
    const gained = (metric: 'views' | 'subscribers' | 'videos', from: typeof end | undefined, to: typeof end) => (!from || from[metric] === null || to[metric] === null ? null : to[metric]! - from[metric]!);
    const both = (metric: 'views' | 'subscribers' | 'videos') => compare(gained(metric, start, end), gained(metric, before, start));
    const data = { from: start.day, to: end.day, views: both('views'), subscribers: both('subscribers'), uploads: both('videos') };
    return [data.views, data.subscribers, data.uploads].some((x) => x.now) ? keep('recap', week, data, me) : 0;
  }

  /** The highest step of each number, when I passed it in the last days and the day is known. */
  async function milestones(me: string) {
    if (!await followedMine()) return 0;
    const { connected } = await deps.analytics.connection();
    const { channel, kinds } = await deps.milestones.read(), since = manilaDay(ago(SHOWN_DAYS));
    let made = 0;
    for (const { key, reached: [top] } of kinds) {
      if (top?.on && top.on > since) made += await keep('milestone', `${key}:${top.at}`, { channel: channel.title, metric: key, at: top.at, on: top.on }, me, connected && key !== 'uploads'); // YouTube Analytics knows the day
    }
    return made;
  }

  /** The searches that led to my videos, once a week. */
  async function terms(me: string) {
    const found = await deps.analytics.topSearchTerms(DEFAULT_PERIOD);
    return found.connected && found.terms.length ? keep('terms', monday(), { days: DEFAULT_PERIOD, terms: found.terms.slice(0, TOP) }, me, true) : 0;
  }

  /** The videos of others that YouTube showed mine next to, once a week. */
  async function related(me: string) {
    const event = monday(), now = deps.now();
    if ((await events('related')).includes(event)) return 0;
    const answer = await deps.analytics.report({
      startDate: pacificDay(new Date(now.getTime() - (DEFAULT_PERIOD - 1) * DAY)), endDate: pacificDay(now), metrics: ['views'],
      dimensions: ['insightTrafficSourceDetail'], filters: 'insightTrafficSourceType==RELATED_VIDEO', sort: '-views', maxResults: 25,
    });
    const views = new Map(answer.connected ? table(answer.report).map((r) => [String(r.insightTrafficSourceDetail), Number(r.views)] as const).filter(([, count]) => count > 0) : []);
    if (!views.size) return 0;
    const mine = (await channels.mine()).id;
    const videos = (await deps.youtube.getVideos([...views.keys()])).filter((v) => v.channelId !== mine)
      .map(({ id, title, channelTitle, thumbnail }) => ({ id, title, channelTitle, thumbnail, views: views.get(id)! })).sort((a, b) => b.views - a.views).slice(0, TOP);
    return videos.length ? keep('related', event, { days: DEFAULT_PERIOD, videos }, me, true) : 0;
  }

  /** Runs each maker by itself, with `channelNow`. What went wrong and how many cards were made, for the job's log: a card never fails the job. */
  async function run(makers: Record<string, (me: string) => Promise<number>>): Promise<string[]> {
    const notes: string[] = [];
    let made = 0;
    for (const [name, make] of Object.entries(makers)) {
      let timer: NodeJS.Timeout | undefined;
      try {
        made += await Promise.race([channelNow(store).then(make), new Promise<never>((_, fail) => { timer = setTimeout(() => fail(new Error('took too long')), MAKER_MS); })]);
      } catch (err) {
        notes.push(`Feed, ${name}: ${reason(err)}`);
      } finally {
        clearTimeout(timer);
      }
    }
    return made ? [...notes, `Feed: ${made} new ${made === 1 ? 'card' : 'cards'}`] : notes;
  }

  /** Whether this is the first run of the day in Manila, or the first one that can use my Google connection. */
  async function firstToday() {
    const day = manilaDay(deps.now().toISOString()), { connected } = await deps.analytics.connection();
    const last = await readSetting<{ day: string; connected: boolean }>(store, TRIED);
    if (last?.day === day && (last.connected || !connected)) return false;
    await writeSetting(store, TRIED, { day, connected });
    return true;
  }

  /** The last three once a day. They need my Google connection, which jobs run by GitHub have no key for. */
  async function hourly() {
    const notes = await run({ 'breakout videos': breakouts });
    try {
      return await firstToday() ? [...notes, ...await run({ milestones, 'search terms': terms, 'related videos': related })] : notes;
    } catch (err) {
      return [...notes, `Feed: ${reason(err)}`];
    }
  }
  const daily = () => run({ 'suggested competitors': suggestions, 'trending keyword': keyword, 'missing details': details, 'weekly recap': recap });

  async function cards(): Promise<Card[]> {
    const rows = await store.all<{ id: number; kind: Kind; madeAt: string; data: string }>(
      'SELECT id, kind, made_at AS "madeAt", data FROM feed_cards WHERE dismissed_at IS NULL AND kept_for IS NULL AND made_at > $1 ORDER BY made_at DESC, id DESC', [ago(SHOWN_DAYS)]);
    const followed = new Set((await channels.list()).channels.map((c) => c.id)), unwanted = await deps.competitors.dismissedIds();
    return rows.map(({ data, ...row }) => ({ ...row, ...JSON.parse(data) }) as Card).flatMap((card): Card[] => {
      if (card.kind === 'breakout') return followed.has(card.video.channelId) ? [card] : [];
      if (card.kind !== 'competitors') return [card];
      const list = card.channels.filter((c) => !unwanted.has(c.id)).map((c) => ({ ...c, tracked: followed.has(c.id) }));
      return list.some((c) => !c.tracked) ? [{ ...card, channels: list }] : []; // nothing left to decide
    });
  }

  /** My newest public video against the usual views of my earlier ones when they were as old. */
  async function latest() {
    const none = (note: string) => ({ video: null, verdict: null, note });
    const mine = await followedMine();
    if (!mine) return none('Add your channel on Competitors first: its videos are counted from then on.');
    const videos = (await tracker.videos(mine.id)).sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)), now = deps.now().getTime();
    const overdue = (v: Video) => now - Date.parse(v.checkedAt) > snapshotInterval(now - Date.parse(v.publishedAt)) + LATE;
    const newest = videos.find((v) => !overdue(v)) ?? videos[0]; // one that is overdue alone is deleted or private
    if (!newest) return none('Your channel has no public video yet.');
    const { id, title, thumbnail, publishedAt, views, isShort, checkedAt } = newest;
    const age = Date.parse(checkedAt) - Date.parse(publishedAt), about = { video: { id, title, thumbnail, publishedAt, views, checkedAt }, ageHours: Math.round(age / HOUR) };
    if (overdue(newest)) return { ...about, verdict: null, note: 'Its views were last counted too long ago to say how it does now.' };
    if (age < EARLY) return { ...about, verdict: 'early' as const, readyAt: new Date(Date.parse(publishedAt) + EARLY).toISOString() };
    if (newest.likelyAd) return { ...about, verdict: null, note: 'This video looks like an ad, so its views say little about how it does by itself.' };

    const checks = await tracker.viewChecks(mine.id);
    // The older a video, the slower its views grow, so the further apart two checks may be.
    const then = videos.slice(videos.indexOf(newest) + 1).filter((v) => v.isShort === isShort && !v.likelyAd).slice(0, MEDIAN_OF - 1)
      .flatMap((v) => viewsAt((checks.get(v.id) ?? []).map((c) => ({ at: Date.parse(c.takenAt), views: c.views })), Date.parse(v.publishedAt) + age, age / 4) ?? []);
    const kind = isShort ? 'Shorts' : 'long videos';
    if (then.length < MIN_COMPARED) return { ...about, verdict: null, note: `Too little data: ${then.length} of your earlier ${kind} ${then.length === 1 ? 'has' : 'have'} a view count from the same age, and it takes ${MIN_COMPARED}. Counts go back 30 days.` };
    const usual = Math.round(median(then));
    if (usual < MIN_BASE) return { ...about, verdict: null, note: `Too little data: your earlier ${kind} usually had ${usual} ${usual === 1 ? 'view' : 'views'} at the same age, and it takes ${MIN_BASE} to compare.` };
    const times = views / usual;
    return { ...about, verdict: times < UNDER ? 'under' as const : times > OVER ? 'over' as const : 'average' as const, times: Math.round(100 * times) / 100, usual, compared: then.length };
  }

  const read = async () => ({ latest: await latest(), cards: await cards() });

  /** Takes a card away for everybody, or brings it back. False: there is no such card. */
  const dismiss = async (id: number, away: boolean) => (await store.run('UPDATE feed_cards SET dismissed_at = $1 WHERE id = $2', [away ? deps.now().toISOString() : null, id])) > 0;

  const forgetPrivate = (tx: Queries) => tx.run('DELETE FROM feed_cards WHERE private = 1');

  /** Another channel is mine now: the cards about the old one wait until it is mine again. Their events get its ID, so the new one can have the same milestones. */
  async function switchChannel(tx: Queries, from: string, to: string) {
    await tx.run("UPDATE feed_cards SET kept_for = $1, event = event || '@' || $1 WHERE kept_for IS NULL AND kind IN (SELECT jsonb_array_elements_text($2::text::jsonb))", [from, JSON.stringify(ABOUT_ME)]);
    await tx.run("UPDATE feed_cards SET kept_for = NULL, event = left(event, -length('@' || $1)) WHERE kept_for = $1", [to]);
    await tx.run('DELETE FROM settings WHERE key = $1', [TRIED]);
  }

  /** After I changed one of my videos on YouTube. */
  const changed = (id: string, now: Details) => recheck(id, lacks(now));

  return { hourly, daily, read, dismiss, changed, forgetPrivate, switchChannel };
}

export type FeedMaker = ReturnType<typeof createFeed>;
export type Feed = Awaited<ReturnType<FeedMaker['read']>>;
