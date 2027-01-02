import type { createQuotaLedger } from './quota.ts';

type Quota = Pick<ReturnType<typeof createQuotaLedger>, 'charge'>;

export class YouTubeError extends Error {
  /** YouTube's HTTP status; undefined when it could not be reached. */
  readonly status?: number;
  /** YouTube's own word for what went wrong, such as commentsDisabled. */
  readonly reason?: string;
  constructor(message: string, status?: number, reason?: string) {
    super(message);
    this.status = status;
    this.reason = reason;
  }
}

/** My Google connection is gone, or can't be used here: the owner must connect again. */
export class NoAccessError extends Error {}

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
  /** Two letters, such as US; null when the channel doesn't say. */
  country: string | null;
  /** When the channel was made. */
  createdAt: string;
};

export type Upload = { videoId: string; publishedAt: string | null };

export type VideoInfo = {
  id: string;
  channelId: string;
  channelTitle: string;
  categoryId: string | null;
  /** The spoken language YouTube was told, such as en or en-US; null when not set. */
  language: string | null;
  title: string;
  description: string;
  publishedAt: string;
  durationSec: number;
  tags: string[];
  /** Captions somebody uploaded; YouTube's automatic ones don't count. */
  captions: boolean;
  thumbnail: string | null;
  /** The thumbnail at its full size, for the AI. */
  picture: string | null;
  upcoming: boolean;
  /** Only the owner's sign-in finds private and scheduled ones. */
  visibility: 'public' | 'unlisted' | 'private' | 'scheduled';
  /** When a scheduled video goes public, or a premiere starts. */
  publishAt: string | null;
  views: number;
  likes: number | null;
  comments: number | null;
};

/** What of a video I can change here, with what must be sent along: an update clears what is left out. */
export type Snippet = { title: string; description: string; tags: string[]; categoryId: string; defaultLanguage?: string; defaultAudioLanguage?: string };
/** A new thumbnail, as bytes. */
export type Picture = { type: string; bytes: Uint8Array<ArrayBuffer> };

/** A video file on its way to YouTube. */
export type UploadFile = { size: number; type: string };
/** What of the file YouTube has: some bytes, or all of it, and then the new video's ID. */
type Uploaded = { received: number } | { videoId: string };
/** What of videos.status an update clears when it is left out. "Made for kids" and the label for altered content stay as they are. */
type VideoStatus = { privacyStatus: string; publishAt?: string; embeddable?: boolean; license?: string; publicStatsViewable?: boolean };

export type CaptionTrack = { id: string; language: string; automatic: boolean };

export type Comment = {
  id: string; videoId: string | null; text: string; author: string; authorChannelId: string | null; authorImage: string | null;
  likes: number; publishedAt: string; edited: boolean;
};
/** `replies` holds the first few (YouTube sends 5 at most); `replyCount` counts them all. */
export type CommentThread = Comment & { replyCount: number; replies: Comment[] };
/** `on`: the channel whose video it is under. `canReply`: whether the one who asks may reply. */
export type CommentPlace = { on: string; canReply: boolean };

/** search.list options that narrow a video search. */
export type VideoSearch = { regionCode?: string; relevanceLanguage?: string; publishedAfter?: string; videoDuration?: string };

const API = 'https://www.googleapis.com/youtube/v3/';
const BATCH = 50; // videos.list takes at most 50 IDs per call
const CHART_PAGES = 4; // YouTube's charts hold 200 videos

/** ISO 8601 duration as YouTube sends it (PT1H2M3S, P1DT2H) to seconds. */
export function durationSeconds(iso: string): number {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso ?? '');
  if (!m) return 0;
  const [d, h, min, s] = m.slice(1).map((x) => Number(x ?? 0));
  return ((d * 24 + h) * 60 + min) * 60 + s;
}

const isUploadAddress = (address: string) => URL.canParse(address) && /^https:\/\/[\w-]+\.googleapis\.com\/upload\/youtube\/v3\/videos\?/.test(new URL(address).href);

const count = (x: string | undefined) => (x === undefined ? null : Number(x));

function toChannelInfo(c: any): ChannelInfo {
  return {
    id: c.id,
    title: c.snippet.title,
    handle: c.snippet.customUrl ?? '',
    thumbnail: c.snippet.thumbnails?.default?.url ?? null,
    uploadsPlaylist: c.contentDetails.relatedPlaylists.uploads,
    subscribers: c.statistics.hiddenSubscriberCount ? null : Number(c.statistics.subscriberCount),
    views: Number(c.statistics.viewCount),
    videoCount: Number(c.statistics.videoCount),
    country: c.snippet.country ?? null,
    createdAt: c.snippet.publishedAt,
  };
}

function toVideoInfo(v: any): VideoInfo {
  const t = v.snippet.thumbnails ?? {};
  const upcoming = v.snippet.liveBroadcastContent === 'upcoming';
  const publishAt = v.status?.publishAt ?? (upcoming ? v.liveStreamingDetails?.scheduledStartTime : null) ?? null;
  return {
    id: v.id,
    channelId: v.snippet.channelId,
    channelTitle: v.snippet.channelTitle ?? '',
    categoryId: v.snippet.categoryId ?? null,
    language: v.snippet.defaultAudioLanguage ?? v.snippet.defaultLanguage ?? null,
    title: v.snippet.title,
    description: v.snippet.description ?? '',
    publishedAt: v.snippet.publishedAt,
    durationSec: durationSeconds(v.contentDetails?.duration),
    tags: v.snippet.tags ?? [],
    captions: v.contentDetails?.caption === 'true',
    thumbnail: (t.medium ?? t.default)?.url ?? null,
    picture: (t.maxres ?? t.medium ?? t.default)?.url ?? null, // the sizes between have black bars
    upcoming,
    visibility: upcoming || publishAt ? 'scheduled' : v.status?.privacyStatus ?? 'public', // the charts have public videos only
    publishAt,
    views: Number(v.statistics?.viewCount ?? 0),
    likes: count(v.statistics?.likeCount),
    comments: count(v.statistics?.commentCount),
  };
}

function toSnippet({ title, description, tags, categoryId, defaultLanguage, defaultAudioLanguage }: any): Snippet {
  return {
    title, description: description ?? '', tags: tags ?? [], categoryId,
    ...(defaultLanguage ? { defaultLanguage } : {}), ...(defaultAudioLanguage ? { defaultAudioLanguage } : {}),
  };
}

const toStatus = ({ privacyStatus, publishAt, embeddable, license, publicStatsViewable }: any): VideoStatus => ({ privacyStatus, publishAt, embeddable, license, publicStatsViewable });

/** YouTube gives the text as it was typed (textOriginal) only to its writer; in the other one a link can look different. */
function toComment(c: any): Comment {
  const s = c.snippet;
  return {
    id: c.id, videoId: s.videoId ?? null, text: s.textOriginal ?? s.textDisplay ?? '', author: s.authorDisplayName ?? '', authorChannelId: s.authorChannelId?.value ?? null,
    authorImage: s.authorProfileImageUrl ?? null, likes: Number(s.likeCount ?? 0), publishedAt: s.publishedAt, edited: s.updatedAt !== s.publishedAt,
  };
}

const toThread = (t: any): CommentThread => ({ ...toComment(t.snippet.topLevelComment), replyCount: Number(t.snippet.totalReplyCount ?? 0), replies: (t.replies?.comments ?? []).map(toComment) });

/**
 * The only code that calls the YouTube Data API. Every call is charged to the quota ledger first. Without `apiKey`,
 * `fetch` adds the owner's sign-in: Google refuses a key and a sign-in of different projects together.
 */
export function createYouTube(deps: { fetch: (url: URL, init?: RequestInit) => Promise<Response>; apiKey?: string; quota: Quota }) {
  let spent = 0;

  async function ask(endpoint: string, params: Record<string, string>, units: number, send?: RequestInit): Promise<Response> {
    await deps.quota.charge(units);
    spent += units;
    const url = new URL(endpoint, API);
    for (const [k, v] of Object.entries({ ...params, ...(deps.apiKey ? { key: deps.apiKey } : {}) })) url.searchParams.set(k, v);
    let res: Response;
    try {
      res = await deps.fetch(url, send);
    } catch (err) {
      if (err instanceof NoAccessError || err instanceof YouTubeError) throw err; // from the sign-in
      throw new YouTubeError(`Can't reach YouTube (${err instanceof Error ? err.message : err}). Check the internet connection.`);
    }
    if (res.ok || res.status === 308) return res; // 308: YouTube waits for the rest of an upload
    const body = await res.json().catch(() => null);
    throw new YouTubeError(`YouTube API error: ${body?.error?.message ?? `HTTP ${res.status}`}`, res.status, body?.error?.errors?.[0]?.reason);
  }

  const call = async (endpoint: string, params: Record<string, string>, units: number, send?: RequestInit): Promise<any> => (await ask(endpoint, params, units, send)).json().catch(() => null);

  /** channels.list (1 unit). Returns null when no channel matches. `mine`: the channel of the sign-in. */
  async function getChannel(ref: ChannelRef | { mine: true }): Promise<ChannelInfo | null> {
    const by: Record<string, string> = 'mine' in ref ? { mine: 'true' } : 'id' in ref ? { id: ref.id } : { forHandle: ref.handle };
    const body = await call('channels', { part: 'snippet,statistics,contentDetails', ...by }, 1);
    const c = body?.items?.[0];
    return c ? toChannelInfo(c) : null;
  }

  /** channels.list in batches of 50 (1 unit per call). Missing/deleted channels are omitted. */
  async function getChannels(ids: string[]): Promise<ChannelInfo[]> {
    const out: ChannelInfo[] = [];
    for (let i = 0; i < ids.length; i += BATCH) {
      const body = await call('channels', { part: 'snippet,statistics,contentDetails', id: ids.slice(i, i + BATCH).join(','), maxResults: '50' }, 1);
      for (const c of body?.items ?? []) out.push(toChannelInfo(c));
    }
    return out;
  }

  /** playlistItems.list (1 unit): the newest 50 uploads of a channel's uploads playlist. Fails when there is no such list. */
  const getUploads = async (playlistId: string): Promise<Upload[]> => (await uploadsPage(playlistId)).uploads;

  /** One page of 50 uploads, newest first; `next` asks for the page after it. Empty for a channel that never uploaded, which has no list. */
  const getUploadsPage = (playlistId: string, pageToken?: string) => uploadsPage(playlistId, pageToken).catch((err) => {
    if (err instanceof YouTubeError && err.status === 404 && !pageToken) return { uploads: [], next: undefined };
    throw err;
  });

  async function uploadsPage(playlistId: string, pageToken?: string): Promise<{ uploads: Upload[]; next?: string }> {
    const body = await call('playlistItems', { part: 'contentDetails', maxResults: '50', playlistId, ...(pageToken ? { pageToken } : {}) }, 1);
    return {
      uploads: (body?.items ?? []).map((i: any) => ({ videoId: i.contentDetails.videoId, publishedAt: i.contentDetails.videoPublishedAt ?? null })),
      next: body?.nextPageToken,
    };
  }

  /** videos.list, 1 unit per 50 IDs. Deleted videos, and private ones without the owner's sign-in, are simply missing from the result. */
  async function getVideos(ids: string[]): Promise<VideoInfo[]> {
    const out: VideoInfo[] = [];
    for (let i = 0; i < ids.length; i += BATCH) {
      const body = await call('videos', { part: 'snippet,contentDetails,statistics,status,liveStreamingDetails', id: ids.slice(i, i + BATCH).join(','), maxResults: '50' }, 1);
      for (const v of body?.items ?? []) out.push(toVideoInfo(v));
    }
    return out;
  }

  /** videos.list (1 unit) for one video of mine, with what `updateVideo` and `updateStatus` must send back; null when YouTube doesn't show it. */
  async function getForEdit(id: string): Promise<{ video: VideoInfo; snippet: Snippet; status: VideoStatus } | null> {
    const v = (await call('videos', { part: 'snippet,contentDetails,statistics,status,liveStreamingDetails', id }, 1))?.items?.[0];
    return v ? { video: toVideoInfo(v), snippet: toSnippet(v.snippet), status: toStatus(v.status) } : null;
  }

  /** videos.update (50 units, the owner's sign-in): replaces the whole snippet and gives it as YouTube saved it. */
  async function updateVideo(id: string, snippet: Snippet): Promise<Snippet> {
    const body = await call('videos', { part: 'snippet' }, 50, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, snippet }) });
    return body?.snippet ? toSnippet(body.snippet) : snippet;
  }

  /** thumbnails.set (50 units, the owner's sign-in): puts a new thumbnail on a video. */
  async function setThumbnail(videoId: string, { type, bytes }: Picture): Promise<void> {
    await ask('/upload/youtube/v3/thumbnails/set', { videoId, uploadType: 'media' }, 50, { method: 'POST', headers: { 'content-type': type }, body: bytes });
  }

  /**
   * videos.insert (1 of the day's 100 uploads, which YouTube counts apart from the units): opens a resumable upload of a
   * private video. shortcut: we don't count the uploads ourselves, YouTube refuses the 101st; count them if several people upload.
   * Gives the address that takes the file without a sign-in, from pages on `origin`.
   */
  async function startUpload({ title, description, tags }: Pick<Snippet, 'title' | 'description' | 'tags'>, { size, type }: UploadFile, origin: string): Promise<string> {
    const res = await ask('/upload/youtube/v3/videos', { uploadType: 'resumable', part: 'snippet,status' }, 0, {
      method: 'POST',
      headers: { 'content-type': 'application/json; charset=UTF-8', 'x-upload-content-length': String(size), 'x-upload-content-type': type, origin },
      body: JSON.stringify({ snippet: { title, description, tags }, status: { privacyStatus: 'private' } }), // left out, YouTube makes it public
    });
    const session = res.headers.get('location') ?? '';
    if (!isUploadAddress(session)) throw new YouTubeError('YouTube gave no address for the upload. Try again.');
    return session;
  }

  /** How much of an upload YouTube has (free). A refused or forgotten one throws with YouTube's status. */
  async function getUpload(session: string, size: number): Promise<Uploaded> {
    if (!isUploadAddress(session)) throw new Error('Not an upload address of YouTube'); // the sign-in goes along
    const res = await ask(session, {}, 0, { method: 'PUT', headers: { 'content-range': `bytes */${size}` } });
    if (res.status === 308) return { received: Number(/-(\d+)$/.exec(res.headers.get('range') ?? '')?.[1] ?? -1) + 1 };
    const id = (await res.json().catch(() => null))?.id;
    if (!id) throw new YouTubeError('YouTube has the file but did not name the video. Try again.');
    return { videoId: id };
  }

  /** videos.list (1 unit) for a video just uploaded; null when YouTube doesn't show it. `failed`: why YouTube can't use the file. */
  async function getUploaded(id: string): Promise<{ video: VideoInfo; status: VideoStatus; ownThumbnail: boolean; processing: boolean; failed: string | null } | null> {
    const v = (await call('videos', { part: 'snippet,contentDetails,status,processingDetails', id }, 1))?.items?.[0];
    if (!v) return null;
    const { uploadStatus, rejectionReason, failureReason } = v.status;
    return {
      video: toVideoInfo(v), status: toStatus(v.status), ownThumbnail: v.contentDetails?.hasCustomThumbnail === true, processing: v.processingDetails?.processingStatus === 'processing',
      failed: uploadStatus === 'rejected' || uploadStatus === 'failed' ? rejectionReason ?? failureReason ?? uploadStatus : null,
    };
  }

  /** videos.update (50 units, the owner's sign-in): replaces who sees a video and when. */
  async function updateStatus(id: string, status: VideoStatus): Promise<void> {
    await call('videos', { part: 'status' }, 50, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, status }) });
  }

  /** YouTube's popular chart for the US, all of it or one category: 1 unit per 50 videos, at most 200 videos. */
  async function getChart(categoryId?: string): Promise<VideoInfo[]> {
    const out: VideoInfo[] = [];
    let pageToken: string | undefined;
    for (let page = 0; page < CHART_PAGES; page++) {
      const body = await call('videos', {
        part: 'snippet,contentDetails,statistics', chart: 'mostPopular', regionCode: 'US', maxResults: String(BATCH),
        ...(categoryId ? { videoCategoryId: categoryId } : {}), ...(pageToken ? { pageToken } : {}),
      }, 1);
      for (const v of body?.items ?? []) out.push(toVideoInfo(v));
      pageToken = body?.nextPageToken;
      if (!pageToken) break;
    }
    return out;
  }

  /** channels.list (1 unit): the keywords a channel set for itself, as YouTube stores them: ai "claude code" automation. */
  async function getChannelKeywords(id: string): Promise<string> {
    const body = await call('channels', { part: 'brandingSettings', id }, 1);
    return body?.items?.[0]?.brandingSettings?.channel?.keywords ?? '';
  }

  /** channels.list (1 unit): a channel together with those keywords. */
  async function getChannelWithKeywords(ref: ChannelRef): Promise<(ChannelInfo & { keywords: string }) | null> {
    const c = (await call('channels', { part: 'snippet,statistics,contentDetails,brandingSettings', ...('id' in ref ? { id: ref.id } : { forHandle: ref.handle }) }, 1))?.items?.[0];
    return c ? { ...toChannelInfo(c), keywords: c.brandingSettings?.channel?.keywords ?? '' } : null;
  }

  /** commentThreads.list (1 unit): 100 public comment threads of one video, or of all of a channel's videos (by time only). */
  async function getComments(about: { videoId: string } | { channelId: string }, order: 'time' | 'relevance', pageToken?: string): Promise<{ comments: CommentThread[]; next?: string }> {
    const body = await call('commentThreads', {
      part: 'snippet,replies', ...('videoId' in about ? { videoId: about.videoId } : { allThreadsRelatedToChannelId: about.channelId }),
      order, maxResults: '100', textFormat: 'plainText', ...(pageToken ? { pageToken } : {}),
    }, 1);
    return { comments: (body?.items ?? []).map(toThread), next: body?.nextPageToken };
  }

  /** commentThreads.list by ID (1 unit), 50 at most. Fails when YouTube can't show one of them. */
  async function getThreads(ids: string[]): Promise<(CommentThread & CommentPlace)[]> {
    const body = await call('commentThreads', { part: 'snippet,replies', id: ids.join(','), textFormat: 'plainText' }, 1);
    return (body?.items ?? []).map((t: any) => ({ ...toThread(t), on: t.snippet.channelId ?? '', canReply: t.snippet.canReply === true }));
  }

  /** comments.list (1 unit per 100): every reply to a comment. */
  async function getReplies(commentId: string): Promise<Comment[]> {
    const out: Comment[] = [];
    let pageToken: string | undefined;
    do {
      const body = await call('comments', { part: 'snippet', parentId: commentId, maxResults: '100', textFormat: 'plainText', ...(pageToken ? { pageToken } : {}) }, 1);
      out.push(...(body?.items ?? []).map(toComment));
      pageToken = body?.nextPageToken;
    } while (pageToken);
    return out;
  }

  /** comments.insert (50 units, the owner's sign-in): posts a public reply. Null when YouTube's answer can't be read. */
  async function addReply(commentId: string, text: string): Promise<Comment | null> {
    const body = await call('comments', { part: 'snippet' }, 50, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ snippet: { parentId: commentId, textOriginal: text } }) });
    return body?.id && body.snippet ? toComment(body) : null;
  }

  /** captions.list (50 units, the owner's sign-in): the caption tracks of a video that are ready and not drafts. */
  async function getCaptionTracks(videoId: string): Promise<CaptionTrack[]> {
    const body = await call('captions', { part: 'snippet', videoId }, 50);
    return (body?.items ?? []).filter(({ snippet: s }: any) => s.status === 'serving' && !s.isDraft && !/^forced$/i.test(s.trackKind))
      .map(({ id, snippet: s }: any) => ({ id, language: s.language, automatic: /^asr$/i.test(s.trackKind) }));
  }

  /** captions.download (200 units, the owner's sign-in): one track as an .srt file. */
  const getCaptions = async (trackId: string): Promise<string> => (await ask('captions/' + encodeURIComponent(trackId), { tfmt: 'srt' }, 200)).text();

  /** search.list (1 unit, and 1 of the day's 100 searches, however many are asked): the top 50 videos YouTube shows for a phrase, each one's channel, and its total result estimate. */
  async function searchVideos(q: string, narrow: VideoSearch = {}): Promise<{ total: number; ids: string[]; channelIds: string[] }> {
    const body = await call('search', { part: 'snippet', type: 'video', maxResults: '50', q, ...narrow }, 1);
    const items = (body?.items ?? []).filter((i: any) => i.id?.videoId);
    return { total: Number(body?.pageInfo?.totalResults ?? 0), ids: items.map((i: any) => i.id.videoId), channelIds: items.map((i: any) => i.snippet?.channelId).filter(Boolean) };
  }

  /** search.list (1 unit, and 1 of the day's 100 searches): the top 50 channels YouTube shows for a name. */
  async function searchChannels(q: string): Promise<{ ids: string[] }> {
    const body = await call('search', { part: 'id', type: 'channel', maxResults: '50', q }, 1);
    return { ids: (body?.items ?? []).map((i: any) => i.id?.channelId).filter(Boolean) };
  }

  return { getChannel, getChannels, getUploads, getUploadsPage, getVideos, getForEdit, updateVideo, setThumbnail, startUpload, getUpload, getUploaded, updateStatus, getChart, getChannelKeywords, getChannelWithKeywords, getComments, getThreads, getReplies, addReply, getCaptionTracks, getCaptions, searchVideos, searchChannels, unitsSpent: () => spent };
}

export type YouTube = ReturnType<typeof createYouTube>;
