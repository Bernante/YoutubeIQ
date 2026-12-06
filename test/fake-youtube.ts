import type { Responder } from './harness.ts';

export type FakeChannel = { id: string; handle: string; title: string; subs: number; views: number; videos: number };

export function fakeChannel(n: number, handle: string, title = `Channel ${n}`): FakeChannel {
  return { id: `UC${String(n).padStart(22, '0')}`, handle, title, subs: n * 1000, views: n * 50_000, videos: n * 10 };
}

function apiItem(c: FakeChannel) {
  return {
    id: c.id,
    snippet: { title: c.title, customUrl: c.handle.toLowerCase(), thumbnails: { default: { url: `https://yt3.example/${c.id}.jpg` } } },
    statistics: { subscriberCount: String(c.subs), viewCount: String(c.views), videoCount: String(c.videos) },
    contentDetails: { relatedPlaylists: { uploads: 'UU' + c.id.slice(2) } },
  };
}

/** A stand-in YouTube Data API holding `channels`; answers channels.list by forHandle or id. */
export function fakeYouTube(channels: FakeChannel[]): Responder {
  return (url) => {
    if (url.origin !== 'https://www.googleapis.com') return undefined;
    if (url.pathname !== '/youtube/v3/channels') return undefined;
    const handle = url.searchParams.get('forHandle');
    const ids = url.searchParams.get('id')?.split(',') ?? [];
    const norm = (h: string) => h.replace(/^@/, '').toLowerCase();
    const found = channels.filter((c) => (handle !== null && norm(c.handle) === norm(handle)) || ids.includes(c.id));
    return found.length ? { items: found.map(apiItem) } : { pageInfo: { totalResults: 0 } };
  };
}
