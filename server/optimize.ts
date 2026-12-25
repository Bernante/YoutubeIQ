import { unlessSwitched } from './accounts.ts';
import type { Analytics } from './analytics.ts';
import { InputError, type Channels } from './channels.ts';
import type { MyChannel, MyVideo } from './my-channel.ts';
import { privateKey, type Searches } from './searches.ts';
import { writeSetting } from './settings.ts';
import type { Store } from './store.ts';
import { VideoNotFoundError } from './tags.ts';
import { scoreTitle } from './title-score.ts';

/** In the cache that is emptied with the connection: the list holds private videos. */
const LIST = () => privateKey('videos');
/** Settings: the tab I moved a video to, one key per video. */
const MOVED = 'video_type:';

/** The Optimize page's list of my videos. It is kept, so opening the page normally asks YouTube nothing. */
export function createOptimize(deps: { store: Store; searches: Searches; channels: Channels; analytics: Analytics; myChannel: MyChannel; now: () => Date }) {
  const { store } = deps;
  type Saved = { videos: Omit<MyVideo, 'description' | 'tags'>[]; missing: string | null; units: number; updatedAt: string };

  /** The kept list whatever its age, unlike `Searches`: an old list with its date is better than none. */
  async function saved(): Promise<Saved | null> {
    const row = await store.get<{ payload: string }>('SELECT payload FROM keyword_cache WHERE cache_key = $1', [LIST()]);
    return row ? JSON.parse(row.payload) : null;
  }

  /** Reads every video from YouTube and keeps the list. */
  async function read(): Promise<Saved> {
    const { videos, ...rest } = await unlessSwitched(store, deps.myChannel.allVideos);
    const list = { videos: videos.map(({ description, tags, ...v }) => v), ...rest, updatedAt: deps.now().toISOString() };
    await deps.searches.keepAll(new Map([[LIST(), list]]));
    return list;
  }

  /**
   * Whether `list` isn't what this account may see now: private videos without the connection, only the public ones with it
   * (another account of this channel may have no connection), or a scheduled video whose day has come.
   */
  async function outdated(list: Saved): Promise<boolean> {
    if (Boolean(list.missing) !== Boolean(await deps.analytics.missing())) return true;
    const from = Date.parse(list.updatedAt), to = deps.now().getTime();
    return list.videos.some((v) => v.publishAt && Date.parse(v.publishAt) > from && Date.parse(v.publishAt) <= to);
  }

  async function list() {
    const kept = await saved();
    return shown(kept && !await outdated(kept) ? kept : await read());
  }

  /** The daily job's part; nothing to do while my channel isn't followed. */
  async function refreshDaily() {
    if ((await deps.channels.list()).channels.some((c) => c.isMine)) await read();
  }

  /** `list` as the page shows it: on the tabs I chose, with the scores. */
  async function shown(list: Saved) {
    const rows = await store.all<{ key: string; value: string }>('SELECT key, value FROM settings WHERE starts_with(key, $1)', [MOVED]);
    const moved = new Map(rows.map((r) => [r.key.slice(MOVED.length), JSON.parse(r.value) as MyVideo['type']]));
    return {
      ...list, videos: list.videos.map((v) => ({
        ...v, type: moved.get(v.id) ?? v.type, titleScore: scoreTitle(v.title), thumbnailScore: null as number | null, // until thumbnails-video 01
      })),
    };
  }

  /** Puts one of my videos on the Videos (long) or Shorts tab, when the guess from its length is wrong. */
  async function move(id: string, type: unknown) {
    if (type !== 'long' && type !== 'short') throw new InputError('type must be long or short');
    if (!(await saved())?.videos.some((v) => v.id === id)) throw new VideoNotFoundError('This video is not in your list. Refresh it first.');
    await writeSetting(store, MOVED + id, type);
    return { id, type };
  }

  /** After a change on YouTube: the kept list gets it too. When it was read anew meanwhile it stays as it is. */
  async function changed(id: string, to: Partial<Pick<MyVideo, 'title' | 'publishAt'>>) {
    const row = await store.get<{ payload: string }>('SELECT payload FROM keyword_cache WHERE cache_key = $1', [LIST()]);
    if (!row) return;
    const list: Saved = JSON.parse(row.payload);
    const payload = JSON.stringify({ ...list, videos: list.videos.map((v) => (v.id === id ? { ...v, ...to } : v)) });
    await store.run('UPDATE keyword_cache SET payload = $1 WHERE cache_key = $2 AND payload = $3', [payload, LIST(), row.payload]);
  }

  /** After an upload: the next look at the list reads it anew. */
  const forget = () => store.run('DELETE FROM keyword_cache WHERE cache_key = $1', [LIST()]);

  return { list, refresh: async () => shown(await read()), refreshDaily, move, changed, forget };
}

export type Optimize = ReturnType<typeof createOptimize>;
export type MyVideos = Awaited<ReturnType<Optimize['list']>>;
