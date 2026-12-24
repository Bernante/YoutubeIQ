import type { Responder } from './harness.ts';
import { fakeVideo, type FakeChannel, type FakeVideo } from './fake-youtube.ts';

type Session = { meta: any; size: number; type: string; origin: string | null; received: number; videoId?: string; gone?: boolean; error?: string };

/** YouTube's resumable upload, as its guide describes it. A finished upload adds a video to `videos`. */
export function fakeUploads(channel: FakeChannel, videos: FakeVideo[], publishedAt: string) {
  const sessions = new Map<string, Session>();
  const video = (s: Session) => ({ kind: 'youtube#video', id: s.videoId, snippet: s.meta.snippet, status: s.meta.status });

  /** Without a sign-in, as the browser sends it: the session's address is enough (Google's own sample for browsers). */
  function put(address: string, bytes: Uint8Array, range: string): Response {
    const s = sessions.get(address);
    if (!s || s.gone) return new Response('Not Found', { status: 404 });
    if (s.error) return Response.json({ error: { message: s.error, errors: [{ reason: 'badRequest' }] } }, { status: 400 });
    if (!s.videoId) {
      const [, from, total] = /^bytes (\d+|\*)(?:-\d+)?\/(\d+)$/.exec(range) ?? [];
      if (Number(total) !== s.size) return Response.json({ error: { message: 'wrong size' } }, { status: 400 });
      if (from !== '*' && Number(from) === s.received) s.received += bytes.length; // YouTube drops parts that don't follow on
      if (s.received < s.size) return new Response(null, { status: 308, headers: s.received ? { range: `bytes=0-${s.received - 1}` } : {} });
      const { title, description, tags } = s.meta.snippet, { privacyStatus, publishAt } = s.meta.status;
      s.videoId = `upload${String(sessions.size).padStart(5, '0')}`;
      videos.push(fakeVideo(channel, publishedAt, { id: s.videoId, title, description, tags, privacy: privacyStatus === 'public' ? undefined : privacyStatus, publishAt, durationSec: 0, processing: 'processing' }));
    }
    return Response.json(video(s), { status: 201 });
  }

  const google: Responder = (url, init) => {
    if (url.pathname !== '/upload/youtube/v3/videos') return undefined;
    const headers = new Headers(init?.headers);
    if (!headers.get('authorization')) return Response.json({ error: { message: 'Login Required' } }, { status: 401 });
    if (init?.method === 'PUT') return put(url.href, new Uint8Array(), headers.get('content-range') ?? '');
    if (init?.method !== 'POST' || url.searchParams.get('uploadType') !== 'resumable') return Response.json({ error: { message: 'bad upload' } }, { status: 400 });
    const address = `https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status&upload_id=session-${sessions.size + 1}`;
    sessions.set(address, { meta: JSON.parse(String(init.body)), size: Number(headers.get('x-upload-content-length')), type: headers.get('x-upload-content-type')!, origin: headers.get('origin'), received: 0 });
    return new Response(null, { status: 200, headers: { location: address } });
  };

  return { google, put, sessions };
}
