import { reason } from './alerts.ts';

const HOSTS = /^(i\d?\.ytimg\.com|img\.youtube\.com)$/; // i9 serves the drafts in YouTube Studio
const TYPES = /^image\/(jpeg|png|webp|gif)$/; // what Claude can see
const MAX_BYTES = 3_500_000; // Claude takes 5 MB as base64 text
const TIMEOUT_MS = 10_000;

export const NOT_YOUTUBES = "Only pictures at YouTube's own addresses (https://i.ytimg.com/...) can be used.";

/** Whether `url` is a picture at one of YouTube's own picture addresses: the only ones youtubeIQ reads, for the AI and for History. */
export function isYouTubePicture(url: string): boolean {
  if (!URL.canParse(url)) return false;
  const { protocol, hostname, port } = new URL(url);
  return protocol === 'https:' && port === '' && HOSTS.test(hostname);
}

/** The picture at `url`, small enough for Claude. */
export async function readPicture(fetch: typeof globalThis.fetch, url: string): Promise<{ type: string; base64: string }> {
  if (!isYouTubePicture(url)) throw new Error(NOT_YOUTUBES);
  try {
    const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    if (!TYPES.test(type)) throw new Error('it is not a picture');
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length > MAX_BYTES) throw new Error('it is too big');
    return { type, base64: bytes.toString('base64') };
  } catch (err) {
    throw new Error(`The picture could not be read from YouTube (${reason(err)}).`);
  }
}
