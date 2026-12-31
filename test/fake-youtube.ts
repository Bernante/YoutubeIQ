import type { Responder } from './harness.ts';

export type FakeChannel = { id: string; handle: string; title: string; subs: number; views: number; videos: number; keywords?: string; country?: string; created?: string; hidden?: boolean };

export function fakeChannel(n: number, handle: string, title = `Channel ${n}`): FakeChannel {
  return { id: `UC${String(n).padStart(22, '0')}`, handle, title, subs: n * 1000, views: n * 50_000, videos: n * 10 };
}

export type FakeVideo = {
  id: string; channelId: string; title: string; publishedAt: string; durationSec: number;
  views: number; likes: number | null; comments: number | null; tags?: string[]; description?: string; upcoming?: boolean; categoryId?: string; language?: string; titleLanguage?: string;
  /** Not public: only a request signed in as the owner sees it (an unlisted one also by its ID). */
  privacy?: 'private' | 'unlisted'; publishAt?: string;
  embeddable?: boolean; statsViewable?: boolean; license?: string;
  /** How far YouTube is with the file of a video just uploaded; left out: done. */
  processing?: 'processing' | 'failed'; rejected?: string; ownThumbnail?: boolean;
  /** Captions somebody uploaded. */
  captions?: boolean;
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
    snippet: { title: c.title, customUrl: c.handle.toLowerCase(), ...(c.country ? { country: c.country } : {}), publishedAt: c.created ?? '2020-01-01T00:00:00Z', thumbnails: { default: { url: `https://yt3.example/${c.id}.jpg` } } },
    statistics: { ...(c.hidden ? { hiddenSubscriberCount: true } : { subscriberCount: String(c.subs) }), viewCount: String(c.views), videoCount: String(c.videos) },
    contentDetails: { relatedPlaylists: { uploads: 'UU' + c.id.slice(2) } },
    brandingSettings: { channel: { title: c.title, ...(c.keywords ? { keywords: c.keywords } : {}) } },
  };
}

function isoDuration(sec: number) {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return 'PT' + (h ? `${h}H` : '') + (m ? `${m}M` : '') + (s || (!h && !m) ? `${s}S` : '');
}

function videoItem(v: FakeVideo, channels: FakeChannel[]) {
  return {
    id: v.id,
    snippet: {
      title: v.title, description: v.description ?? '', publishedAt: v.publishedAt, channelId: v.channelId, tags: v.tags,
      channelTitle: channels.find((c) => c.id === v.channelId)?.title ?? '', categoryId: v.categoryId ?? '22',
      liveBroadcastContent: v.upcoming ? 'upcoming' : 'none', ...(v.language ? { defaultAudioLanguage: v.language } : {}), ...(v.titleLanguage ? { defaultLanguage: v.titleLanguage } : {}),
      thumbnails: { medium: { url: `https://i.ytimg.com/${v.id}.jpg` } },
    },
    contentDetails: { duration: isoDuration(v.durationSec), hasCustomThumbnail: v.ownThumbnail ?? false, caption: String(v.captions ?? false) },
    statistics: { viewCount: String(v.views), ...(v.likes === null ? {} : { likeCount: String(v.likes) }), ...(v.comments === null ? {} : { commentCount: String(v.comments) }) },
    status: {
      privacyStatus: v.privacy ?? 'public', ...(v.publishAt ? { publishAt: v.publishAt } : {}), uploadStatus: v.rejected ? 'rejected' : v.processing === 'failed' ? 'failed' : v.processing ? 'uploaded' : 'processed',
      ...(v.rejected ? { rejectionReason: v.rejected } : {}), license: v.license ?? 'youtube', embeddable: v.embeddable ?? true, publicStatsViewable: v.statsViewable ?? true, madeForKids: false,
    },
    processingDetails: { processingStatus: v.processing ?? 'succeeded' },
  };
}

/** US popular charts by category ('all', '28', '24'). A category left out answers 404, as YouTube does without a chart. */
export type FakeCharts = Record<string, FakeVideo[]>;

/** videos.update for the snippet, as YouTube does it: what is left out is cleared, the spoken language becomes en-US. */
function updateVideo(videos: FakeVideo[], body: any): FakeVideo | string {
  const v = videos.find((x) => x.id === body.id), s = body.snippet;
  if (!v) return 'videoNotFound';
  if (!s?.title || /[<>]/.test(s.title)) return 'invalidTitle';
  if (!s.categoryId) return 'invalidCategoryId';
  Object.assign(v, { title: s.title, description: s.description, tags: s.tags, categoryId: s.categoryId, language: s.defaultAudioLanguage ?? 'en-US', titleLanguage: s.defaultLanguage ?? v.titleLanguage });
  return v;
}

/** videos.update for the status, as YouTube does it: `embeddable` and `publicStatsViewable` become false when left out. */
function updateStatus(videos: FakeVideo[], body: any): FakeVideo | string {
  const v = videos.find((x) => x.id === body.id), s = body.status;
  if (!v) return 'videoNotFound';
  if (s.publishAt && s.privacyStatus !== 'private') return 'invalidPublishAt';
  Object.assign(v, { privacy: s.privacyStatus === 'public' ? undefined : s.privacyStatus, publishAt: s.publishAt, embeddable: s.embeddable ?? false, statsViewable: s.publicStatsViewable ?? false, license: s.license ?? 'youtube' });
  return v;
}

/** A stand-in YouTube Data API: channels.list, playlistItems.list (uploads), videos.list (by id, and the popular charts), videos.update and thumbnails.set. */
export function fakeYouTube(channels: FakeChannel[], videos: FakeVideo[] = [], charts: FakeCharts = { all: [], 28: [], 24: [] }): Responder {
  return (url, init) => {
    if (url.origin !== 'https://www.googleapis.com') return undefined;
    const signedIn = new Headers(init?.headers).has('authorization');
    if (signedIn === url.searchParams.has('key')) return Response.json({ error: { message: 'Send the API key or a sign-in, not both' } }, { status: 400 });
    const ids = url.searchParams.get('id')?.split(',') ?? [];
    switch (url.pathname) {
      case '/youtube/v3/channels': {
        const handle = url.searchParams.get('forHandle');
        const norm = (h: string) => h.replace(/^@/, '').toLowerCase();
        const found = channels.filter((c) => (handle !== null && norm(c.handle) === norm(handle)) || ids.includes(c.id));
        return found.length ? { items: found.map(channelItem) } : { pageInfo: { totalResults: 0 } };
      }
      case '/youtube/v3/playlistItems': {
        // UU + the channel: every upload. UULF: long videos only, UUSH: Shorts only.
        const [, list, rest] = /^(UULF|UUSH|UU)(.*)$/.exec(url.searchParams.get('playlistId') ?? '') ?? [];
        const channelId = 'UC' + rest;
        const from = Number(url.searchParams.get('pageToken') ?? 0);
        const max = Number(url.searchParams.get('maxResults') ?? 5);
        const all = videos.filter((v) => v.channelId === channelId && (!v.privacy || signedIn) && (list === 'UU' || (v.durationSec <= 180) === (list === 'UUSH')))
          .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
        const items = all.slice(from, from + max)
          .map((v) => ({ contentDetails: { videoId: v.id, videoPublishedAt: v.upcoming ? undefined : v.publishedAt } }));
        return { items, ...(from + max < all.length ? { nextPageToken: String(from + max) } : {}) };
      }
      case '/upload/youtube/v3/thumbnails/set': {
        if (!signedIn || init?.method !== 'POST' || !(init.body as Uint8Array)?.length) return Response.json({ error: { message: 'bad upload' } }, { status: 400 });
        return { kind: 'youtube#thumbnailSetResponse', items: [{}] };
      }
      case '/youtube/v3/videos':
        if (init?.method === 'PUT') {
          const update = { snippet: updateVideo, status: updateStatus }[url.searchParams.get('part') ?? ''];
          if (!signedIn || !update) return Response.json({ error: { message: 'bad update' } }, { status: 403 });
          const saved = update(videos, JSON.parse(String(init.body)));
          return typeof saved === 'string' ? Response.json({ error: { message: saved, errors: [{ reason: saved }] } }, { status: 400 }) : videoItem(saved, channels);
        }
        if (url.searchParams.get('chart') === 'mostPopular') {
          if (url.searchParams.get('regionCode') !== 'US') return Response.json({ error: { message: 'wrong region' } }, { status: 400 });
          const chart = charts[url.searchParams.get('videoCategoryId') ?? 'all'];
          if (!chart) return Response.json({ error: { message: 'The requested video chart is not supported or is not available.' } }, { status: 404 });
          const from = Number(url.searchParams.get('pageToken') ?? 0), next = from + Number(url.searchParams.get('maxResults') ?? 5);
          return { items: chart.slice(from, next).map((v) => videoItem(v, channels)), ...(next < chart.length ? { nextPageToken: String(next) } : {}) };
        }
        if (url.searchParams.get('part')?.includes('processingDetails') && !signedIn) return Response.json({ error: { message: 'only the owner sees this' } }, { status: 403 });
        if (ids.length > 50) return Response.json({ error: { message: 'too many ids' } }, { status: 400 });
        return { items: videos.filter((v) => ids.includes(v.id) && (v.privacy !== 'private' || signedIn)).map((v) => videoItem(v, channels)) };
      default:
        return undefined;
    }
  };
}

const SUGGEST = 'https://suggestqueries.google.com/complete/search';

export type FakeKeywords = {
  suggestions?: Record<string, string[]>; suggestFails?: boolean; results?: Record<string, FakeVideo[]>;
  channels?: FakeChannel[]; uploads?: FakeVideo[]; charts?: FakeCharts;
};

/** YouTube's autocomplete + search.list (top results per phrase), on top of the usual fake. */
export function fakeKeywords(opts: FakeKeywords): Responder {
  const charts = opts.charts ?? { all: [], 28: [], 24: [] };
  const all = [...new Set([...Object.values(opts.results ?? {}).flat(), ...(opts.uploads ?? []), ...Object.values(charts).flat()])];
  const youtube = fakeYouTube(opts.channels ?? [fakeChannel(1, '@someone')], all, charts);
  return (url, init) => {
    if (url.origin + url.pathname === SUGGEST) {
      if (opts.suggestFails) return new Response('down', { status: 503 });
      const q = url.searchParams.get('q')!;
      const ideas = opts.suggestions?.[q];
      if (!ideas) return new Response('down', { status: 503 }); // not given: unknown, so it doesn't count as rarely searched
      return [q, ideas, [], {}];
    }
    if (url.pathname === '/youtube/v3/search') {
      const found = opts.results?.[url.searchParams.get('q')!] ?? [];
      return { pageInfo: { totalResults: found.length * 1000 }, items: found.map((v) => ({ id: { kind: 'youtube#video', videoId: v.id }, snippet: { channelId: v.channelId } })) };
    }
    return youtube(url, init);
  };
}
