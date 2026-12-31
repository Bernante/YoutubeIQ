import { me, myChannel, myId } from './accounts.ts';
import { InputError } from './input-error.ts';
import type { Queries, Store } from './store.ts';
import { gainPct, type DayTotals } from './compare.ts';
import { normalize } from './keywords.ts';
import type { Searches } from './searches.ts';
import type { ChannelInfo, ChannelRef, YouTube } from './youtube.ts';

export { InputError };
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

type Row = {
  id: string; title: string; handle: string; thumbnail: string | null; subscribers: number | null;
  views: number; video_count: number; added_at: string; stats_at: string;
};

export function createChannels(deps: { store: Store; youtube: YouTube; searches: Searches; now: () => Date }) {
  const { store } = deps;
  const norm = (h: string) => h.replace(/^@/, '').toLowerCase();
  const isMine = (c: { id: string }) => c.id === myId();
  const toChannel = (r: Row) => ({
    id: r.id, title: r.title, handle: r.handle, thumbnail: r.thumbnail,
    subscribers: r.subscribers, views: r.stats_at ? r.views : null, videoCount: r.stats_at ? r.video_count : null,
    isMine: isMine(r), addedAt: r.added_at, statsAt: r.stats_at || null,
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

  /** A channel we know, whoever follows it. `q`: the store, or the open transaction's `tx`. */
  const known = (q: Queries, ref: ChannelRef) => ('id' in ref ? byId(q, ref.id) : q.get<Row>('SELECT * FROM channels WHERE lower(handle) = $1', ['@' + norm(ref.handle)]));
  /** Whether it is mine or one of my competitors. */
  const isFollowed = async (id: string) => isMine({ id }) || Boolean(await store.get('SELECT 1 FROM competitors WHERE channel_id = $1 AND rival_id = $2', [myId(), id]));

  /** My channel and its competitors. */
  async function list() {
    const channels = (await store.all<Row>(`SELECT c.*, COALESCE(k.added_at, c.added_at) AS added_at FROM channels c LEFT JOIN competitors k ON k.channel_id = $1 AND k.rival_id = c.id
      WHERE c.id = $1 OR k.rival_id IS NOT NULL ORDER BY lower(c.title)`, [myId()])).map(toChannel);
    const updatedAt = channels.reduce<string | null>((max, c) => c.statsAt && (!max || c.statsAt > max) ? c.statsAt : max, null);
    return { channels, updatedAt };
  }

  /** My own channel: the followed one, else asked from YouTube (1 unit). */
  async function mine(): Promise<{ id: string; title: string; uploadsPlaylist: string }> {
    const own = myChannel();
    const found = await store.get<{ id: string; title: string; uploadsPlaylist: string }>('SELECT id, title, uploads_playlist AS "uploadsPlaylist" FROM channels WHERE id = $1', [own.id])
      ?? await deps.youtube.getChannel(own);
    if (!found) throw new ChannelNotFoundError(`YouTube has no channel ${own.handle}. You can connect another one in Channel Settings.`);
    return found;
  }

  /** The channel somebody may want to track, and whether it is already; tracks nothing (1 unit, free for a tracked one). */
  async function lookUp(input: string) {
    const ref = parseChannelInput(input);
    const info = await known(store, ref) ?? await deps.youtube.getChannel(ref);
    if (!info) throw new ChannelNotFoundError(`Channel not found: ${input.trim()}`);
    const { id, title, handle, thumbnail, subscribers } = info;
    return { channel: { id, title, handle, thumbnail, subscribers, isMine: isMine(info) }, tracked: Boolean(await byId(store, id)) && await isFollowed(id) };
  }

  /** Adds one competitor. Known already, here or for another channel: without calling YouTube when we can tell from the input. */
  async function add(input: string) {
    const ref = parseChannelInput(input), own = myChannel();
    const found = await known(store, ref) ?? await deps.youtube.getChannel(ref);
    if (!found) throw new ChannelNotFoundError(`Channel not found: ${input.trim()}`);
    return store.transaction(async (tx) => {
      const isNew = 'uploadsPlaylist' in found && await keepCounted(tx, found);
      const added = found.id === own.id ? isNew : await tx.run('INSERT INTO competitors (channel_id, rival_id, added_at) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [own.id, found.id, deps.now().toISOString()]) > 0;
      return { status: added ? 'added' as const : 'already' as const, channel: toChannel((await byId(tx, found.id))!) };
    });
  }

  /** Counts a channel from now on. False: it was counted already, for whomever. */
  async function keepCounted(tx: Queries, info: ChannelInfo): Promise<boolean> {
    const now = deps.now().toISOString();
    const isNew = await tx.run(`
      INSERT INTO channels (id, title, handle, thumbnail, uploads_playlist, subscribers, views, video_count, added_at, stats_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT DO NOTHING`,
    [info.id, info.title, info.handle, info.thumbnail, info.uploadsPlaylist, info.subscribers, info.views, info.videoCount, now, now]) > 0;
    if (isNew) await upsertSnapshot(tx, info, now.slice(0, 10), now);
    return isNew;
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
    const tracked = new Set((await list()).channels.map((c) => c.id)), totals = await dailyTotals();
    return found.map(({ uploadsPlaylist, ...c }) => {
      const days = totals.get(c.id) ?? [];
      return {
        ...c, avgViews: c.videoCount ? Math.round(c.views / c.videoCount) : null,
        viewsGrowth7d: gainPct(days, 'views', 7), viewsGrowth30d: gainPct(days, 'views', 30),
        subsGrowth7d: gainPct(days, 'subscribers', 7), subsGrowth30d: gainPct(days, 'subscribers', 30),
        tracked: tracked.has(c.id), isMine: isMine(c),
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

  /** Takes a competitor from my channel. What is stored of it goes when no channel follows it any more. False: it was none of mine. */
  async function remove(id: string) {
    if (isMine({ id })) throw new InputError('This is your own channel. It stays as long as your account shows it.');
    return store.transaction(async (tx) => {
      if (!await tx.run('DELETE FROM competitors WHERE channel_id = $1 AND rival_id = $2', [myId(), id])) return false;
      await tx.get('SELECT 1 FROM channels WHERE id = $1 FOR UPDATE', [id]); // so nobody starts following it in between
      await tx.run(`DELETE FROM channels WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM competitors WHERE rival_id = $1 OR channel_id = $1)
        AND NOT EXISTS (SELECT 1 FROM accounts WHERE channel_id = $1)`, [id]);
      return true;
    });
  }

  /** My channel for the page's frame; null: none connected. */
  async function shown() {
    const own = me().channel, row = own && await byId(store, own.id);
    return own && { id: own.id, title: row?.title ?? own.handle, handle: row?.handle ?? own.handle, thumbnail: row?.thumbnail ?? null };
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

  return { isMine, shown, list, mine, lookUp, add, keepCounted, addMany, numbers, withGrowth, searchByName, remove, snapshotDaily, dailyTotals };
}

export type Channels = ReturnType<typeof createChannels>;
