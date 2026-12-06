import type { Responder } from './harness.ts';

export type FakeChannel = { id: string; handle: string; title: string; subs: number; views: number; videos: number };

export function fakeChannel(n: number, handle: string, title = `Channel ${n}`): FakeChannel {
  return { id: `UC${String(n).padStart(22, '0')}`, handle, title, subs: n * 1000, views: n * 50_000, videos: n * 10 };
}

export type FakeVideo = {
  id: string; channelId: string; title: string; publishedAt: string; durationSec: number;
  views: number; likes: number | null; comments: number; tags?: string[]; description?: string; upcoming?: boolean;
};

let videoSeq = 0;
/** A video on `channel`, published `publishedAt`; numbers can be changed later to simulate growth. */
export function fakeVideo(channel: FakeChannel, publishedAt: string, extra: Partial<FakeVideo> = {}): FakeVideo {
  videoSeq++;
  return {
    id: `vid${String(videoSeq).padStart(8, '0')}`, channelId: channel.id, title: `Video ${videoSeq}`, publishedAt,
    durationSec: 600, views: 0, likes: 0, comments: 0, tags: [], ...extra,
  };
}

function channelItem(c: FakeChannel) {
  return {
    id: c.id,
    snippet: { title: c.title, customUrl: c.handle.toLowerCase(), thumbnails: { default: { url: `https://yt3.example/${c.id}.jpg` } } },
    statistics: { subscriberCount: String(c.subs), viewCount: String(c.views), videoCount: String(c.videos) },
    contentDetails: { relatedPlaylists: { uploads: 'UU' + c.id.slice(2) } },
  };
}

function isoDuration(sec: number) {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return 'PT' + (h ? `${h}H` : '') + (m ? `${m}M` : '') + (s || (!h && !m) ? `${s}S` : '');
}

function videoItem(v: FakeVideo) {
  return {
    id: v.id,
    snippet: {
      title: v.title, description: v.description ?? '', publishedAt: v.publishedAt, channelId: v.channelId, tags: v.tags,
      liveBroadcastContent: v.upcoming ? 'upcoming' : 'none',
      thumbnails: { medium: { url: `https://i.ytimg.example/${v.id}.jpg` } },
    },
    contentDetails: { duration: isoDuration(v.durationSec) },
    statistics: { viewCount: String(v.views), ...(v.likes === null ? {} : { likeCount: String(v.likes) }), commentCount: String(v.comments) },
  };
}

/** A stand-in YouTube Data API: channels.list, playlistItems.list (uploads) and videos.list. */
export function fakeYouTube(channels: FakeChannel[], videos: FakeVideo[] = []): Responder {
  return (url) => {
    if (url.origin !== 'https://www.googleapis.com') return undefined;
    const ids = url.searchParams.get('id')?.split(',') ?? [];
    switch (url.pathname) {
      case '/youtube/v3/channels': {
        const handle = url.searchParams.get('forHandle');
        const norm = (h: string) => h.replace(/^@/, '').toLowerCase();
        const found = channels.filter((c) => (handle !== null && norm(c.handle) === norm(handle)) || ids.includes(c.id));
        return found.length ? { items: found.map(channelItem) } : { pageInfo: { totalResults: 0 } };
      }
      case '/youtube/v3/playlistItems': {
        const channelId = 'UC' + (url.searchParams.get('playlistId') ?? '').slice(2);
        const max = Number(url.searchParams.get('maxResults') ?? 5);
        const items = videos.filter((v) => v.channelId === channelId)
          .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, max)
          .map((v) => ({ contentDetails: { videoId: v.id, videoPublishedAt: v.upcoming ? undefined : v.publishedAt } }));
        return { items };
      }
      case '/youtube/v3/videos':
        if (ids.length > 50) return Response.json({ error: { message: 'too many ids' } }, { status: 400 });
        return { items: videos.filter((v) => ids.includes(v.id)).map(videoItem) };
      default:
        return undefined;
    }
  };
}
