import { InputError } from './channels.ts';
import type { Keywords } from './keywords.ts';
import type { YouTube } from './youtube.ts';

export class VideoNotFoundError extends Error {
  constructor(message = 'YouTube has no public video with this ID. It may be private or deleted.') { super(message); }
}

const VIDEO_ID = /^[\w-]{11}$/;
const HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com']);

/** The video ID in a pasted YouTube link (watch, youtu.be, Shorts, live, embed) or a bare ID. */
export function parseVideoInput(raw: string): string {
  const text = raw.trim();
  if (VIDEO_ID.test(text)) return text;
  let id: string | null | undefined;
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : 'https://' + text);
    if (url.hostname === 'youtu.be') id = url.pathname.split('/')[1];
    else if (HOSTS.has(url.hostname)) id = url.searchParams.get('v') ?? /^\/(?:shorts|live|embed)\/([^/]+)/.exec(url.pathname)?.[1];
  } catch { /* not a link */ }
  if (!id || !VIDEO_ID.test(id)) throw new InputError('Paste a YouTube video link or its 11-character ID.');
  return id;
}

/** Channel keywords come as one text: words split by spaces, phrases in double quotes. */
export const splitKeywords = (text: string) => [...text.matchAll(/"([^"]+)"|(\S+)/g)].map((m) => (m[1] ?? m[2]).trim()).filter(Boolean);

/** Tag extractor: any public video's tags and its channel's, as vidIQ's video panel lists them (YT-59). */
export function createTags(deps: { youtube: YouTube; keywords: Keywords }) {
  /** Costs 2 units: the video, then its channel. */
  async function extract(videoId: string) {
    const [video] = await deps.youtube.getVideos([videoId]);
    if (!video) throw new VideoNotFoundError();
    const channelTags = splitKeywords(await deps.youtube.getChannelKeywords(video.channelId));
    return {
      videoId, title: video.title, description: video.description, channelTitle: video.channelTitle,
      tags: await deps.keywords.scoreTags(video.tags), channelTags: await deps.keywords.scoreTags(channelTags),
    };
  }

  return { extract };
}
