import type { createQuotaLedger } from './quota.ts';

type Quota = Pick<ReturnType<typeof createQuotaLedger>, 'charge'>;

export class YouTubeError extends Error {}

export type ChannelRef = { id: string } | { handle: string };

export type ChannelInfo = {
  id: string;
  title: string;
  handle: string;
  thumbnail: string | null;
  uploadsPlaylist: string;
  subscribers: number | null;
  views: number;
  videoCount: number;
};

const API = 'https://www.googleapis.com/youtube/v3/';

/** The only code that calls the YouTube Data API. Every call is charged to the quota ledger first. */
export function createYouTube(deps: { fetch: typeof globalThis.fetch; apiKey: string; quota: Quota }) {
  async function call(endpoint: string, params: Record<string, string>, units: number) {
    deps.quota.charge(units);
    const url = new URL(API + endpoint);
    for (const [k, v] of Object.entries({ ...params, key: deps.apiKey })) url.searchParams.set(k, v);
    let res: Response;
    try {
      res = await deps.fetch(url);
    } catch (err) {
      throw new YouTubeError(`Can't reach YouTube (${err instanceof Error ? err.message : err}). Check the internet connection.`);
    }
    const body = await res.json().catch(() => null);
    if (!res.ok) throw new YouTubeError(`YouTube API error: ${body?.error?.message ?? `HTTP ${res.status}`}`);
    return body;
  }

  /** channels.list (1 unit). Returns null when no channel matches. */
  async function getChannel(ref: ChannelRef): Promise<ChannelInfo | null> {
    const by: Record<string, string> = 'id' in ref ? { id: ref.id } : { forHandle: ref.handle };
    const body = await call('channels', { part: 'snippet,statistics,contentDetails', ...by }, 1);
    const c = body?.items?.[0];
    if (!c) return null;
    return {
      id: c.id,
      title: c.snippet.title,
      handle: c.snippet.customUrl ?? '',
      thumbnail: c.snippet.thumbnails?.default?.url ?? null,
      uploadsPlaylist: c.contentDetails.relatedPlaylists.uploads,
      subscribers: c.statistics.hiddenSubscriberCount ? null : Number(c.statistics.subscriberCount),
      views: Number(c.statistics.viewCount),
      videoCount: Number(c.statistics.videoCount),
    };
  }

  return { getChannel };
}

export type YouTube = ReturnType<typeof createYouTube>;
