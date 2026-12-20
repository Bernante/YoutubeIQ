import { InputError, type Channels } from './channels.ts';
import { compare, type DayTotals } from './compare.ts';
import { NOT_CONNECTED, normalize } from './keywords.ts';
import type { Searches } from './searches.ts';
import { readSetting, writeSetting } from './settings.ts';
import type { Store } from './store.ts';
import { VidiqError, type Vidiq } from './vidiq.ts';
import { COUNTRIES } from './vidiq-videos.ts';
import type { YouTube } from './youtube.ts';

/** Free plan, seen live 2026-12-20: 12 channels, the last 6 blurred. Paid: the most the tool returns. */
const CARDS = 12, OPEN = 6, PAID_CARDS = 50;
/** vidIQ's page puts up to 6 channels whose name matches before the ones that match by topic. */
const NAME_MATCHES = 6;
const HISTORY_MONTHS = 25; // two whole years: 12 months and the 12 before
const MAX_COMPARED = 50;
/** Channels removed here that vidIQ has not unfollowed yet. */
const UNFOLLOW_SETTING = 'vidiq_unfollow';
/** The Channels tab's filters, named as vidIQ's tool names them. */
const NUMBER_FILTERS = ['viewCountMin', 'viewCountMax', 'subscriberCountMin', 'subscriberCountMax', 'avgViewsMin', 'avgViewsMax',
  'viewsGrowth7dMin', 'viewsGrowth7dMax', 'viewsGrowth30dMin', 'viewsGrowth30dMax', 'subsGrowth7dMin', 'subsGrowth7dMax', 'subsGrowth30dMin', 'subsGrowth30dMax'];

type Found = {
  channelId: string; channelTitle: string; handle?: string | null; subscriberCount: number; viewCount: number | null; videoCount?: number;
  avgViews: number | null; viewsGrowth7d?: number | null; viewsGrowth30d: number | null; subsGrowth7d?: number | null; subsGrowth30d: number | null;
};
type Reply = { structuredContent?: unknown };

/** The list a reply carries under `key`. */
function listIn<T>(reply: Reply, key: string): T[] {
  const list = (reply.structuredContent as Record<string, T[]> | undefined)?.[key];
  if (!Array.isArray(list)) throw new VidiqError('vidIQ sent a channel list youtubeIQ cannot read.');
  return list;
}

/** The filters of a request, as tool inputs. */
function parseFilters(q: URLSearchParams) {
  const out: Record<string, unknown> = {};
  for (const name of NUMBER_FILTERS) {
    const raw = q.get(name);
    if (!raw) continue;
    if (!/^-?\d+(\.\d+)?$/.test(raw)) throw new InputError(`${name} must be a number`);
    out[name] = Number(raw);
  }
  const word = (name: string, ok: RegExp) => {
    const raw = q.get(name);
    if (raw && !ok.test(raw)) throw new InputError(`Unknown ${name}: ${raw}`);
    return raw || undefined;
  };
  const type = word('type', /^(long|short|mixed)$/), faceless = word('faceless', /^(true|false)$/);
  const publishedAfter = word('publishedAfter', /^\d{4}-\d\d-\d\d$/), country = word('country', /^[A-Z]{2}(,[A-Z]{2})*$/);
  return {
    ...out, languages: [word('language', /^[a-z]{2}$/) ?? 'en'], ...(type ? { channelType: [type] } : {}),
    ...(faceless ? { faceless: faceless === 'true' } : {}), ...(publishedAfter ? { publishedAfter } : {}),
    ...(country ? { country: country.split(',') } : {}),
  };
}

/** vidIQ's channel search, channel history, similar channels and competitor list (vidiq-data ticket 05). */
export function createVidiqChannels(deps: {
  vidiq: Pick<Vidiq, 'callTool' | 'connected' | 'isFree'>; channels: Channels; youtube: YouTube; searches: Searches;
  topics: () => Promise<string[]>; store: Store; now: () => Date;
}) {
  const { vidiq, channels } = deps;

  /** Cards for `found`: vidIQ's numbers, pictures from YouTube (1 unit, kept 24 hours; its tools send none). */
  async function cards(found: Found[]) {
    const ids = found.map((c) => c.channelId);
    const pictures = ids.length ? await deps.searches.once('channel-pictures:' + ids.join(','), async () => ({
      of: Object.fromEntries((await deps.youtube.getChannels(ids)).map((c) => [c.id, c.thumbnail])), updatedAt: deps.now().toISOString(),
    })).then((r) => r.of, () => ({} as Record<string, string | null>)) : {}; // no picture is no reason to lose a paid reply
    const tracked = new Set((await channels.list()).channels.map((c) => c.id));
    return found.map((c) => ({
      id: c.channelId, title: c.channelTitle, handle: c.handle ?? '', thumbnail: pictures[c.channelId] ?? null,
      subscribers: c.subscriberCount, views: c.viewCount, videoCount: c.videoCount ?? null, avgViews: c.avgViews,
      viewsGrowth7d: c.viewsGrowth7d ?? null, viewsGrowth30d: c.viewsGrowth30d, subsGrowth7d: c.subsGrowth7d ?? null, subsGrowth30d: c.subsGrowth30d,
      tracked: tracked.has(c.channelId),
    }));
  }

  /** The Channels tab for a phrase or (null) my channel's topics; `breakout=1` for rising channels. 5 credits per search, 10 when two are needed. */
  async function discover(q: URLSearchParams) {
    const phrase = normalize(q.get('q') ?? '');
    if (!(await vidiq.connected())) {
      if (phrase) return { ...await channels.searchByName(phrase), notice: NOT_CONNECTED };
      return { channels: (await channels.list()).channels.map((c) => ({ ...c, tracked: true })), notice: NOT_CONNECTED };
    }
    const filters = parseFilters(q);
    const query = phrase || (await deps.topics()).map(normalize).join(', ');
    if (!query) throw new InputError('Type a topic or channel name to search for.');
    const free = await vidiq.isFree();
    const args = {
      query, country: COUNTRIES, ...(free ? { languages: ['en'] } : filters), ...(q.get('breakout') === '1' ? { breakoutChannel: true } : {}),
      nicheConfidenceMin: 0, limit: free ? CARDS : PAID_CARDS, // the page sends no confidence floor; the tool's own is 0.3
    };
    let notice: string | undefined;
    const search = async (extra: object = {}) => {
      const reply = await vidiq.callTool('vidiq_channel_search', { ...args, ...extra });
      notice = reply.notice ?? notice;
      return listIn<Found>(reply, 'channels');
    };
    const named = phrase ? await search({ channelTitle: phrase, channelTitleMatch: 'fuzzy' }) : [];
    let found = named;
    // On Free, 6 name matches fill every open card: the topic search would only pay for blurred ones.
    if (!free || named.length < OPEN) {
      const first = named.slice(0, NAME_MATCHES);
      const seen = new Set(first.map((c) => c.channelId));
      found = [...first, ...(await search()).filter((c) => !seen.has(c.channelId))].slice(0, args.limit);
    }
    return { source: 'vidiq' as const, free, open: free ? Math.min(OPEN, found.length) : found.length, channels: await cards(found), ...(notice ? { notice } : {}) };
  }

  /** My channel on vidIQ: the one marked as mine here, else the first one connected there. */
  async function myChannel(): Promise<string | undefined> {
    const connected = listIn<{ channelId: string }>(await vidiq.callTool('vidiq_user_channels'), 'channels').map((c) => c.channelId);
    const mine = (await channels.list()).channels.find((c) => c.isMine)?.id;
    return mine && connected.includes(mine) ? mine : connected[0];
  }

  /** vidIQ's suggested competitors for my channel, without the ones already tracked. 5 credits, kept 24 hours. */
  async function suggested() {
    if (!(await vidiq.connected())) return { channels: [], notice: 'Connect vidIQ in Settings to see this list.' };
    const channelId = await myChannel();
    if (!channelId) throw new InputError('Connect your YouTube channel in Channel Settings first.');
    const reply = await vidiq.callTool('vidiq_similar_channels', { channelId, size: 10 });
    return { channels: (await cards(listIn<Found>(reply, 'similarChannels'))).filter((c) => !c.tracked), ...(reply.notice ? { notice: reply.notice } : {}) };
  }

  const toUnfollow = async () => await readSetting<string[]>(deps.store, UNFOLLOW_SETTING) ?? [];

  /**
   * Follows or unfollows channels on vidIQ too (0 credits). Returns vidIQ's own words when it refuses, such as at the
   * plan's limit; youtubeIQ's list keeps the change either way.
   */
  async function mirror(action: 'follow' | 'unfollow', ids: string[]): Promise<string | null> {
    if (!ids.length || !(await vidiq.connected())) return null;
    const waiting = (await toUnfollow()).filter((id) => !ids.includes(id));
    // Written before the call: a removed channel must not come back with the next daily pull, whatever vidIQ answers.
    await writeSetting(deps.store, UNFOLLOW_SETTING, action === 'unfollow' ? [...waiting, ...ids] : waiting);
    try {
      const mine = await myChannel();
      if (!mine) return null;
      // One by one, so a list that passes the plan's limit still fills the places left.
      for (const id of ids) if (id !== mine) await vidiq.callTool('vidiq_update_competitors', { youtubeChannelId: mine, [action]: [id] });
      if (action === 'unfollow') await writeSetting(deps.store, UNFOLLOW_SETTING, waiting);
      return null;
    } catch (err) {
      if (err instanceof VidiqError) return err.message.replace('vidIQ vidiq_update_competitors', 'vidIQ');
      throw err;
    }
  }

  /** Daily: tracks here the competitors added on vidIQ's own site (0 credits; 1 YouTube unit per new one), and unfollows again what vidIQ refused. */
  async function pullCompetitors(): Promise<string[]> {
    if (!(await vidiq.connected())) return [];
    const mine = await myChannel();
    if (!mine) return [];
    const removed = await toUnfollow();
    const followed = listIn<{ channelId: string }>(await vidiq.callTool('vidiq_list_competitors', { youtubeChannelId: mine }), 'competitors');
    const { failed } = await channels.addMany(followed.map((c) => c.channelId).filter((id) => !removed.includes(id)).join('\n'));
    await mirror('unfollow', removed);
    return failed.map((f) => 'vidIQ competitors: ' + f.error);
  }

  /** vidIQ's daily totals of one channel over two years. The month-start date keeps it one paid call a month; our own daily counts continue it. */
  async function history(channelId: string) {
    const now = deps.now();
    const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - HISTORY_MONTHS, 1)).toISOString().slice(0, 10);
    const rows = listIn<{ date: string; subscribers: number | null; views: number | null; videos: number | null }>(
      await vidiq.callTool('vidiq_channel_stats', { channelId, from }), 'dailyStats');
    return rows.flatMap((r): DayTotals[] => (r.views === null || r.videos === null ? []
      : [{ day: r.date.slice(0, 10), views: r.views, videos: r.videos, subscribers: r.subscribers }]));
  }

  /** The Competitors page: my channel and `ids`, each with vidIQ's history (5 credits a month per channel) or else our own counts. */
  async function competitors(q: URLSearchParams) {
    const today = q.get('today') || deps.now().toISOString().slice(0, 10);
    if (!/^\d{4}-\d\d-\d\d$/.test(today) || Number.isNaN(Date.parse(today))) throw new InputError('today must be a date like 2026-12-20');
    const wanted = (q.get('ids') ?? '').split(',').filter(Boolean);
    if (wanted.length > MAX_COMPARED) throw new InputError(`Compare at most ${MAX_COMPARED} channels at once.`);
    const all = (await channels.list()).channels;
    const shown = [...all.filter((c) => c.isMine), ...wanted.flatMap((id) => all.find((c) => c.id === id && !c.isMine) ?? [])];
    const own = await channels.dailyTotals();
    const on = await vidiq.connected();
    let notice = on ? undefined : NOT_CONNECTED;
    const out = [];
    for (const c of shown) { // one after the other, so the daily credit limit is spent in the page's order
      const days = new Map((own.get(c.id) ?? []).map((d) => [d.day, d]));
      let source: 'vidiq' | 'own' = 'own';
      if (on) {
        try {
          for (const d of await history(c.id)) days.set(d.day, d);
          source = 'vidiq';
        } catch (err) {
          if (!(err instanceof VidiqError)) throw err;
          notice = err.message;
        }
      }
      out.push({ ...c, source, periods: compare([...days.values()].sort((a, b) => (a.day < b.day ? -1 : 1)), today) });
    }
    return { channels: out, ...(notice ? { notice } : {}) };
  }

  return { discover, suggested, mirror, pullCompetitors, competitors };
}
export type VidiqChannels = ReturnType<typeof createVidiqChannels>;
