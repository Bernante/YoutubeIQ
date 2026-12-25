import type { Queries, Store } from './store.ts';
import { gainPct, type DayTotals } from './compare.ts';
import { normalize } from './keywords.ts';
import type { Searches } from './searches.ts';
import { readSetting, writeSetting } from './settings.ts';
import type { ChannelInfo, ChannelRef, YouTube } from './youtube.ts';

export class InputError extends Error {}
export class ChannelNotFoundError extends Error {}

export const CHANNEL_ID = /^UC[\w-]{22}$/;
const MAX_BULK_LINES = 100;
const HANDLE = /^@?[\w.-]{3,30}$/;

/** Turns what the user typed (URL, @handle or channel ID) into a lookup for channels.list. */
export function parseChannelInput(raw: string): ChannelRef {
  const input = raw.trim();
  if (CHANNEL_ID.test(input)) return { id: input };
  if (/youtube\.com|youtu\.be/i.test(input)) {
    let url: URL;
    try { url = new URL(/^https?:\/\//i.test(input) ? input : 'https://' + input); } catch { throw new InputError(`Not a valid URL: ${input}`); }
    let first: string | undefined, second: string | undefined;
    try { [first, second] = url.pathname.split('/').filter(Boolean).map(decodeURIComponent); } catch { throw new InputError(`Not a valid URL: ${input}`); }
    if (first?.startsWith('@') && HANDLE.test(first)) return { handle: first };
    if (first === 'channel' && second && CHANNEL_ID.test(second)) return { id: second };
    throw new InputError(`Can't read a channel from ${input}. Use the channel's @handle or its /channel/UC… address.`);
  }
  if (HANDLE.test(input)) return { handle: input.startsWith('@') ? input : '@' + input };
  throw new InputError(`Not a channel URL, @handle or channel ID: ${input}`);
}

/** Name in the settings table: the channel I connected last. Never connected one: AGENT_DESK_HANDLE. */
const MY_CHANNEL = 'my_channel';
type Own = { id: string; handle: string } | { handle: string };

type Row = {
  id: string; title: string; handle: string; thumbnail: string | null; subscribers: number | null;
  views: number; video_count: number; added_at: string; stats_at: string;
};

export function createChannels(deps: { store: Store; youtube: YouTube; searches: Searches; now: () => Date; myHandle: string }) {
  const { store } = deps;
  const norm = (h: string) => h.replace(/^@/, '').toLowerCase();
  /** Which channel is mine, to look it up with. */
  const own = async (q: Queries = store): Promise<Own> => (await readSetting<Own>(q, MY_CHANNEL)) ?? { handle: deps.myHandle };
  const sameAs = (mine: Own, c: { id: string; handle: string }) => ('id' in mine ? c.id === mine.id : norm(c.handle) === norm(mine.handle));
  const isMine = async (c: { id: string; handle: string }) => sameAs(await own(), c);
  const setMine = (tx: Queries, { id, handle }: { id: string; handle: string }) => writeSetting(tx, MY_CHANNEL, { id, handle });
  const toChannel = (r: Row, mine: Own) => ({
    id: r.id, title: r.title, handle: r.handle, thumbnail: r.thumbnail,
    subscribers: r.subscribers, views: r.stats_at ? r.views : null, videoCount: r.stats_at ? r.video_count : null,
    isMine: sameAs(mine, r), addedAt: r.added_at, statsAt: r.stats_at || null,
  });
  const byId = (q: Queries, id: string) => q.get<Row>('SELECT * FROM channels WHERE id = $1', [id]);
  const upsertSnapshot = (q: Queries, info: ChannelInfo, day: string, takenAt: string) => q.run(`
    INSERT INTO channel_snapshots (channel_id, day, taken_at, subscribers, views, video_count)
    VALUES ($1, $2, $3, $4, $5, $6)
    ON CONFLICT (channel_id, day) DO UPDATE SET
      taken_at = excluded.taken_at,
      subscribers = excluded.subscribers,
      views = excluded.views,
      video_count = excluded.video_count`, [info.id, day, takenAt, info.subscribers, info.views, info.videoCount]);

  /** `q`: the store, or the open transaction's `tx`. */
  async function find(q: Queries, ref: ChannelRef) {
    const row = 'id' in ref ? await byId(q, ref.id) : await q.get<Row>('SELECT * FROM channels WHERE lower(handle) = $1', ['@' + norm(ref.handle)]);
    return row && toChannel(row, await own(q));
  }

  async function list() {
    const me = await own();
    const channels = (await store.all<Row>('SELECT * FROM channels ORDER BY lower(title)')).map((r) => toChannel(r, me));
    const updatedAt = channels.reduce<string | null>((max, c) => c.statsAt && (!max || c.statsAt > max) ? c.statsAt : max, null);
    return { channels, updatedAt };
  }

  /** My own channel: the followed one, else asked from YouTube (1 unit). */
  async function mine(): Promise<{ id: string; uploadsPlaylist: string }> {
    const me = await own(), [where, value] = 'id' in me ? ['id', me.id] : ['lower(handle)', '@' + norm(me.handle)];
    const found = await store.get<{ id: string; uploadsPlaylist: string }>(`SELECT id, uploads_playlist AS "uploadsPlaylist" FROM channels WHERE ${where} = $1`, [value])
      ?? await deps.youtube.getChannel(me);
    if (!found) throw new ChannelNotFoundError(`YouTube has no channel ${me.handle}. The owner can connect another one in Channel Settings.`);
    return found;
  }

  /** The channel somebody may want to track, and whether it is already; tracks nothing (1 unit, free for a tracked one). */
  async function lookUp(input: string) {
    const ref = parseChannelInput(input);
    const known = await find(store, ref);
    const info = known ?? await deps.youtube.getChannel(ref);
    if (!info) throw new ChannelNotFoundError(`Channel not found: ${input.trim()}`);
    const { id, title, handle, thumbnail, subscribers } = info;
    return { channel: { id, title, handle, thumbnail, subscribers, isMine: await isMine(info) }, tracked: Boolean(known ?? await find(store, { id })) };
  }

  /** Adds one channel. Already tracked: returns it without calling YouTube when we can tell from the input. */
  async function add(input: string) {
    const ref = parseChannelInput(input);
    const known = await find(store, ref);
    if (known) return { status: 'already' as const, channel: known };
    const info = await deps.youtube.getChannel(ref);
    if (!info) throw new ChannelNotFoundError(`Channel not found: ${input.trim()}`);
    return track(info);
  }

  /** Follows a channel from now on, unless it is followed already. */
  async function track(info: ChannelInfo) {
    const now = deps.now().toISOString();
    return store.transaction(async (tx) => {
      const sameId = await find(tx, { id: info.id });
      if (sameId) return { status: 'already' as const, channel: sameId };
      await tx.run(`
        INSERT INTO channels (id, title, handle, thumbnail, uploads_playlist, subscribers, views, video_count, added_at, stats_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [info.id, info.title, info.handle, info.thumbnail, info.uploadsPlaylist, info.subscribers, info.views, info.videoCount, now, now]);
      await upsertSnapshot(tx, info, now.slice(0, 10), now);
      return { status: 'added' as const, channel: (await find(tx, { id: info.id }))! };
    });
  }

  /**
   * Channels in the order of `ids` with YouTube's numbers (1 unit per 50, kept 24 hours; `updatedAt`: when `ids` were
   * found).
   */
  async function numbers(ids: string[], updatedAt = deps.now().toISOString()) {
    if (!ids.length) return [];
    const { found } = await deps.searches.once('channels-numbers:' + ids.join(','), async () => ({ found: await deps.youtube.getChannels(ids), updatedAt }));
    const byId = new Map(found.map((c) => [c.id, c]));
    return withGrowth(ids.flatMap((id) => byId.get(id) ?? []));
  }

  /** `found` as our lists show channels. Growth only for tracked ones: YouTube gives no history, so it needs our own daily counts. */
  async function withGrowth(found: ChannelInfo[]) {
    const tracked = new Set((await store.all<{ id: string }>('SELECT id FROM channels')).map((r) => r.id));
    const totals = await dailyTotals(), me = await own();
    return found.map(({ uploadsPlaylist, ...c }) => {
      const days = totals.get(c.id) ?? [];
      return {
        ...c, avgViews: c.videoCount ? Math.round(c.views / c.videoCount) : null,
        viewsGrowth7d: gainPct(days, 'views', 7), viewsGrowth30d: gainPct(days, 'views', 30),
        subsGrowth7d: gainPct(days, 'subscribers', 7), subsGrowth30d: gainPct(days, 'subscribers', 30),
        tracked: tracked.has(c.id), isMine: sameAs(me, c),
      };
    });
  }

  /** Channels for a name or topic (`a|b`: either), in YouTube's order, with their numbers: one search + 1 unit, free again for 24 hours. */
  async function searchByName(raw: string) {
    const name = normalize(raw);
    if (!name) throw new InputError('Type a channel name.');
    const { ids, updatedAt } = await deps.searches.search('channels:' + name, () => deps.youtube.searchChannels(name));
    return { channels: await numbers(ids, updatedAt), updatedAt, searchesLeft: (await deps.searches.limit()).left };
  }

  /** One channel per line; blank lines skipped. Lines run one by one so each gets its own result. */
  async function addMany(text: string) {
    const report = { added: [] as string[], alreadyTracked: [] as string[], failed: [] as { line: string; error: string }[] };
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length > MAX_BULK_LINES) throw new InputError(`Add at most ${MAX_BULK_LINES} channels at once (got ${lines.length}).`);
    for (const line of lines) {
      try {
        const { status } = await add(line);
        (status === 'added' ? report.added : report.alreadyTracked).push(line);
      } catch (err) {
        report.failed.push({ line, error: err instanceof Error ? err.message : String(err) });
      }
    }
    return report;
  }

  /** Stops tracking a channel; its stored data goes with it. Returns false when it wasn't tracked. */
  async function remove(id: string) {
    return (await store.run('DELETE FROM channels WHERE id = $1', [id])) > 0;
  }

  /** Refreshes stats and stores one snapshot per tracked channel per UTC day. */
  async function snapshotDaily(): Promise<string[]> {
    const tracked = await store.all<{ id: string; title: string }>('SELECT id, title FROM channels');
    if (tracked.length === 0) return [];
    const infos = new Map((await deps.youtube.getChannels(tracked.map((c) => c.id))).map((c) => [c.id, c]));
    const now = deps.now().toISOString();
    const day = now.slice(0, 10);
    const errors: string[] = [];
    await store.transaction(async (tx) => {
      for (const c of tracked) {
        const info = infos.get(c.id);
        if (!info) {
          if (await byId(tx, c.id)) errors.push(`Channel not found on YouTube: ${c.title}`);
          continue;
        }
        const changes = await tx.run(`
          UPDATE channels SET title = $1, handle = $2, thumbnail = $3, subscribers = $4, views = $5, video_count = $6, stats_at = $7
          WHERE id = $8`, [info.title, info.handle, info.thumbnail, info.subscribers, info.views, info.videoCount, now, info.id]);
        if (changes) await upsertSnapshot(tx, info, day, now);
      }
    });
    return errors;
  }

  /** Our own daily counts per channel (30 days at most), oldest first. */
  async function dailyTotals(): Promise<Map<string, DayTotals[]>> {
    const rows = await store.all<DayTotals & { channel_id: string }>('SELECT channel_id, day, subscribers, views, video_count AS videos FROM channel_snapshots ORDER BY day');
    const byChannel = new Map<string, DayTotals[]>();
    for (const { channel_id, ...d } of rows) byChannel.set(channel_id, [...(byChannel.get(channel_id) ?? []), d]);
    return byChannel;
  }

  return { own, isMine, setMine, list, mine, lookUp, add, track, addMany, numbers, withGrowth, searchByName, remove, snapshotDaily, dailyTotals };
}

export type Channels = ReturnType<typeof createChannels>;
