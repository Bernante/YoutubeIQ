import type { Responder } from './harness.ts';
import type { FakeChannel } from './fake-youtube.ts';

export type FakeComment = { id: string; author: string; channelId?: string; text: string; at?: string };
/** `channelId`: the channel whose video it is on. `privately`: only a signed-in owner sees it. `locked`: YouTube takes no replies. */
export type FakeThread = FakeComment & { video: string; on: string; replies: FakeComment[]; privately?: boolean; locked?: boolean };

const AT = '2026-12-19T10:00:00Z';
const refuse = (status: number, reason: string) => Response.json({ error: { message: reason, errors: [{ reason }] } }, { status });

/** A stand-in for YouTube's comments: commentThreads.list, comments.list (replies) and comments.insert. `me`: the channel of the sign-in. */
export function fakeComments(threads: FakeThread[], me: FakeChannel): Responder {
  let made = 0;
  /** YouTube shows links in its own way; the text as it was typed only goes to its writer. */
  const comment = (c: FakeComment, video: string, toMe = false) => ({ id: c.id, snippet: {
    videoId: video, textDisplay: c.text.replace(/https:\/\/youtu\.be\/\S+/g, 'A video title'), ...(toMe && c.channelId === me.id ? { textOriginal: c.text } : {}), authorDisplayName: c.author, authorProfileImageUrl: 'https://yt3.example/a.jpg', ...(c.channelId ? { authorChannelId: { value: c.channelId } } : {}),
    likeCount: 0, publishedAt: c.at ?? AT, updatedAt: c.at ?? AT,
  } });
  return (url, init) => {
    if (url.origin !== 'https://www.googleapis.com') return undefined;
    const q = url.searchParams, signedIn = new Headers(init?.headers).has('authorization');
    const seen = threads.filter((t) => !t.privately || signedIn);
    if (url.pathname === '/youtube/v3/commentThreads') {
      const ids = q.get('id')?.split(',');
      if (ids && ids.length > 50) return refuse(400, 'invalidFilters');
      if (ids?.some((id) => !seen.some((t) => t.id === id))) return refuse(404, 'commentThreadNotFound'); // one missing fails all
      const found = seen.filter((t) => (ids ? ids.includes(t.id) : q.has('videoId') ? t.video === q.get('videoId') : t.on === q.get('allThreadsRelatedToChannelId')));
      const from = Number(q.get('pageToken') ?? 0), next = from + (ids ? 50 : Number(q.get('maxResults') ?? 20)); // by ID all come at once (checked with YouTube, 2026-12-27)
      return { ...(next < found.length ? { nextPageToken: String(next) } : {}), items: found.slice(from, next).map((t) => ({ id: t.id, snippet: {
        channelId: t.on, videoId: t.video, canReply: signedIn && !t.locked, totalReplyCount: t.replies.length, topLevelComment: comment(t, t.video, signedIn),
      }, ...(t.replies.length ? { replies: { comments: t.replies.slice(0, 5).map((r) => comment(r, t.video, signedIn)) } } : {}) })) };
    }
    if (url.pathname !== '/youtube/v3/comments') return undefined;
    if (init?.method === 'POST') {
      const { snippet: { parentId, textOriginal } } = JSON.parse(String(init.body));
      const thread = threads.find((t) => t.id === parentId);
      if (!signedIn || q.get('part') !== 'snippet') return refuse(403, 'forbidden');
      if (!thread) return refuse(404, 'parentCommentNotFound');
      if (!textOriginal) return refuse(400, 'commentTextRequired');
      const reply = { id: `${parentId}.${++made}`, author: me.handle, channelId: me.id, text: textOriginal };
      thread.replies.push(reply);
      return comment(reply, thread.video, true);
    }
    const thread = seen.find((t) => t.id === q.get('parentId'));
    if (!thread) return refuse(404, 'commentNotFound');
    const from = Number(q.get('pageToken') ?? 0), next = from + Number(q.get('maxResults') ?? 20);
    return { ...(next < thread.replies.length ? { nextPageToken: String(next) } : {}), items: thread.replies.slice(from, next).map((r) => comment(r, thread.video, signedIn)) };
  };
}
