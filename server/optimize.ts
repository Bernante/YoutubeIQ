import { PRIVATE_CACHE } from './analytics.ts';
import { InputError } from './channels.ts';
import type { MyChannel, MyVideo } from './my-channel.ts';
import { writeSetting } from './settings.ts';
import type { Store } from './store.ts';
import { VideoNotFoundError } from './tags.ts';
import { scoreTitle } from './title-score.ts';

/** In the cache that is emptied with the connection: the list holds private videos. */
const LIST = PRIVATE_CACHE + 'videos';
/** Settings: the tab I moved a video to, one key per video. */
const MOVED = 'video_type:';

/** The Optimize page's list of my videos. It is kept, so opening the page asks YouTube nothing. */
export function createOptimize(deps: { store: Store; myChannel: Pick<MyChannel, 'allVideos'>; now: () => Date }) {
  const { store } = deps;
  type Saved = { videos: Omit<MyVideo, 'description' | 'tags'>[]; missing: string | null; units: number; updatedAt: string };

  /** The kept list whatever its age, unlike `Searches`: an old list with its date is better than none. */
  async function saved(): Promise<Saved | null> {
    const row = await store.get<{ payload: string }>('SELECT payload FROM keyword_cache WHERE cache_key = $1', [LIST]);
    return row ? JSON.parse(row.payload) : null;
  }

  /** Reads every video from YouTube and keeps the list. */
  async function read(): Promise<Saved> {
    const { videos, ...rest } = await deps.myChannel.allVideos();
    const list = { videos: videos.map(({ description, tags, ...v }) => v), ...rest, updatedAt: deps.now().toISOString() };
    await store.run(`INSERT INTO keyword_cache (cache_key, payload, fetched_at) VALUES ($1, $2, $3)
      ON CONFLICT (cache_key) DO UPDATE SET payload = excluded.payload, fetched_at = excluded.fetched_at`, [LIST, JSON.stringify(list), list.updatedAt]);
    return list;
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

  return {
    move,
    list: async () => shown(await saved() ?? await read()),
    refresh: async () => shown(await read()),
    /** The daily job's part: nothing until the page has been opened once. */
    refreshDaily: async () => { if (await saved()) await read(); },
  };
}

export type Optimize = ReturnType<typeof createOptimize>;
export type MyVideos = Awaited<ReturnType<Optimize['list']>>;
