import type { DatabaseSync } from 'node:sqlite';
import type { ChannelRef, YouTube } from './youtube.ts';

export class InputError extends Error {}
export class ChannelNotFoundError extends Error {}

const CHANNEL_ID = /^UC[\w-]{22}$/;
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

export function createChannels(deps: { db: DatabaseSync; youtube: YouTube; now: () => Date; myHandle: string }) {
  const { db } = deps;
  const norm = (h: string) => h.replace(/^@/, '').toLowerCase();
  const toChannel = (r: Row) => ({
    id: r.id, title: r.title, handle: r.handle, thumbnail: r.thumbnail,
    subscribers: r.subscribers, views: r.views, videoCount: r.video_count,
    isMine: norm(r.handle) === norm(deps.myHandle), addedAt: r.added_at, statsAt: r.stats_at,
  });
  const byId = db.prepare('SELECT * FROM channels WHERE id = ?');
  const byHandle = db.prepare('SELECT * FROM channels WHERE lower(handle) = ?');
  const insert = db.prepare(`
    INSERT INTO channels (id, title, handle, thumbnail, uploads_playlist, subscribers, views, video_count, added_at, stats_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

  function find(ref: ChannelRef) {
    const row = ('id' in ref ? byId.get(ref.id) : byHandle.get('@' + norm(ref.handle))) as Row | undefined;
    return row && toChannel(row);
  }

  function list() {
    const channels = (db.prepare('SELECT * FROM channels ORDER BY title COLLATE NOCASE').all() as Row[]).map(toChannel);
    const updatedAt = channels.reduce<string | null>((max, c) => (max && max > c.statsAt ? max : c.statsAt), null);
    return { channels, updatedAt };
  }

  /** Adds one channel. Already tracked: returns it without calling YouTube when we can tell from the input. */
  async function add(input: string) {
    const ref = parseChannelInput(input);
    const known = find(ref);
    if (known) return { status: 'already' as const, channel: known };
    const info = await deps.youtube.getChannel(ref);
    if (!info) throw new ChannelNotFoundError(`Channel not found: ${input.trim()}`);
    const sameId = find({ id: info.id });
    if (sameId) return { status: 'already' as const, channel: sameId };
    const now = deps.now().toISOString();
    insert.run(info.id, info.title, info.handle, info.thumbnail, info.uploadsPlaylist, info.subscribers, info.views, info.videoCount, now, now);
    return { status: 'added' as const, channel: find({ id: info.id })! };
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
  function remove(id: string) {
    return db.prepare('DELETE FROM channels WHERE id = ?').run(id).changes > 0;
  }

  return { list, add, addMany, remove };
}
