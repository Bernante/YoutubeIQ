import { PRIVATE_CACHE, type Analytics, type ReportQuery } from './analytics.ts';
import { unread } from './channel-audit.ts';
import { ChannelNotFoundError, type Channels } from './channels.ts';
import { table } from './my-channel.ts';
import type { MyVideos, Optimize } from './optimize.ts';
import { pacificDay } from './pacific.ts';
import type { Searches } from './searches.ts';
import { NoAccessError, type YouTube } from './youtube.ts';

const KEEP = 6 * 3_600_000;
const LIST_AGE = 26 * 3_600_000; // the daily job reads my videos anew, but only while my channel is followed

/** One day of my channel, as YouTube Analytics counted it. */
export type LifeDay = { day: string; views: number; likes: number; comments: number; minutes: number; gained: number; lost: number };

/** My channel's whole life, for the pages that look back: Milestones and Year in Review. Kept for 6 hours: YouTube Analytics counts once a day. */
export function createLife(deps: { youtube: YouTube; channels: Channels; searches: Searches; analytics: Analytics; optimize: Optimize; now: () => Date }) {
  const { channels, analytics } = deps;
  const kept = <T extends { updatedAt: string }>(name: string, make: () => Promise<T>) => deps.searches.once(`${name}:${Math.floor(deps.now().getTime() / KEEP)}`, make);

  /** What only my connection gives, or why it isn't there. */
  async function asMe<T extends object>(name: string, make: () => Promise<T>): Promise<T | { why: string; off?: true }> {
    const off = (reconnect?: true) => ({ off: true as const, why: `${reconnect ? 'The Google connection of your channel no longer works' : 'Your channel is not connected to Google'}: these numbers and days come from YouTube Analytics. The owner can connect it in Channel Settings.` });
    const state = await analytics.connection();
    if (!state.connected) return off(state.reconnect);
    try {
      return await kept(`${PRIVATE_CACHE}milestones:${name}`, async () => {
        const made = await make();
        if (!(await analytics.connection()).connected) throw new NoAccessError(); // removed meanwhile: keep nothing
        return { ...made, updatedAt: deps.now().toISOString() };
      });
    } catch (err) {
      if (err instanceof NoAccessError) return off(true);
      return { why: `No numbers just now: ${unread(err).error}` };
    }
  }

  async function report(query: ReportQuery) {
    const answer = await analytics.report(query);
    if (!answer.connected) throw new NoAccessError();
    return table(answer.report);
  }

  /** My channel as everybody sees it (1 unit every 6 hours). */
  async function channel() {
    const own = await channels.own();
    return (await kept('milestones:channel:' + ('id' in own ? own.id : own.handle), async () => {
      const info = await deps.youtube.getChannel(own);
      if (!info) throw new ChannelNotFoundError(`Channel not found: ${own.handle}`);
      return { info, updatedAt: deps.now().toISOString() };
    })).info;
  }

  /** My videos that are public now. */
  async function publicVideos(): Promise<MyVideos['videos']> {
    const list = await deps.optimize.list();
    const { videos } = Date.parse(list.updatedAt) < deps.now().getTime() - LIST_AGE ? await deps.optimize.refresh() : list;
    return videos.filter((v) => v.visibility === 'public' && !v.upcoming);
  }

  /** Every day since the channel was made, oldest first, as far as YouTube Analytics has counted. */
  const days = async () => asMe('days', async (): Promise<{ days: LifeDay[] }> => {
    const rows = await report({ startDate: pacificDay(new Date((await channel()).createdAt)), endDate: pacificDay(deps.now()), dimensions: ['day'], sort: 'day', metrics: ['views', 'likes', 'comments', 'estimatedMinutesWatched', 'subscribersGained', 'subscribersLost'] });
    return {
      days: rows.map((r) => ({
        day: String(r.day), views: Number(r.views ?? 0), likes: Number(r.likes ?? 0), comments: Number(r.comments ?? 0),
        minutes: Number(r.estimatedMinutesWatched ?? 0), gained: Number(r.subscribersGained ?? 0), lost: Number(r.subscribersLost ?? 0),
      })).sort((a, b) => a.day.localeCompare(b.day)),
    };
  });

  return { asMe, report, channel, publicVideos, days };
}
export type Life = ReturnType<typeof createLife>;
