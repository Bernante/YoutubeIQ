import { createHash } from 'node:crypto';
import { unlessSwitched } from './accounts.ts';
import type { Analytics } from './analytics.ts';
import { CHANNEL_ID, InputError, type Channels } from './channels.ts';
import { hasPlaceholder, MAX_COMMENT } from './comment-text.ts';
import type { MyChannel } from './my-channel.ts';
import { QuotaExceededError } from './quota.ts';
import type { Searches } from './searches.ts';
import type { Store } from './store.ts';
import { VideoNotFoundError } from './tags.ts';
import { refused, type Body } from './video-editor.ts';
import { NoAccessError, YouTubeError, type Comment, type CommentPlace, type CommentThread, type YouTube } from './youtube.ts';

/** `subscribers` of the commenter; null: YouTube gave none. */
export type InboxComment = CommentThread & { subscribers: number | 'hidden' | null };
type Count = { subscribers: InboxComment['subscribers']; updatedAt: string };

export type SavedComment = { id: string; videoId: string; savedAt: string };
/** `videoId` null: for all videos. */
export type ReplyTemplate = { id: number; videoId: string | null; text: string };
export type Kept = { saved: SavedComment[]; templates: ReplyTemplate[] };

/** `replies`: all there are now. Not posted, `why`: `same`, this text is there already; `answered`, there is an answer of mine the page didn't show. */
export type Replied = { replies: Comment[] } & ({ posted: true } | { posted: false; why: 'same' | 'answered' });

const LATE_MS = 10 * 60_000; // YouTube can show a new reply late; until then a repeat is refused rather than risked
const VOICE_REPLIES = 12, VOICE_TEMPLATES = 5, VOICE_LENGTH = 500; // characters of each
export const COMMENT_ID = /^[\w.-]{1,100}$/;
const VIDEO_ID = /^[\w-]{11}$/;
/** YouTube's words for a comment it can't show. */
export const NOT_SHOWN = /^(commentThreadNotFound|commentNotFound|videoNotFound|commentsDisabled|forbidden)$/;

function commentText(value: unknown): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) throw new InputError('Type a text first.');
  if (text.length > MAX_COMMENT) throw new InputError(`YouTube takes ${MAX_COMMENT.toLocaleString('en-US')} characters at most.`);
  return text;
}

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Threads by ID; those YouTube can't show are left out. It refuses a whole request for one of them, so then the halves are asked. */
async function readThreads(youtube: YouTube, ids: string[]): Promise<(CommentThread & CommentPlace)[]> {
  if (!ids.length) return [];
  const halves = (at: number) => readThreads(youtube, ids.slice(0, at)).then(async (first) => [...first, ...await readThreads(youtube, ids.slice(at))]);
  if (ids.length > 50) return halves(50);
  try {
    return await youtube.getThreads(ids);
  } catch (err) {
    if (!(err instanceof YouTubeError && NOT_SHOWN.test(err.reason ?? ''))) throw err;
    return ids.length === 1 ? [] : halves(ids.length >> 1);
  }
}

/** The Comments page: what viewers wrote under my videos, my replies, and the comments and texts I keep for later. */
export function createComments(deps: {
  store: Store; channels: Channels; analytics: Analytics; myChannel: MyChannel; searches: Searches; youtube: YouTube; myYoutube: YouTube; now: () => Date;
}) {
  const { store, searches, myYoutube } = deps;
  const mine = () => deps.channels.mine();

  /** `threads` with each commenter's subscribers: 1 unit for up to 50 of them, kept for a day. `notice`: why some are missing. */
  async function withSubscribers<T extends CommentThread>(threads: T[]): Promise<{ comments: (T & InboxComment)[]; notice: string | null }> {
    const key = (id: string) => 'subscribers:' + id;
    const ids = [...new Set(threads.flatMap((c) => (c.authorChannelId && CHANNEL_ID.test(c.authorChannelId) ? [c.authorChannelId] : [])))];
    const counts = await searches.cachedAll<Count>(ids.map(key)), fresh = ids.filter((id) => !counts.has(key(id)));
    let notice: string | null = null;
    try {
      if (fresh.length) {
        const found = new Map((await deps.youtube.getChannels(fresh)).map((c) => [c.id, c.subscribers ?? 'hidden' as const])), updatedAt = deps.now().toISOString();
        const read = new Map(fresh.map((id): [string, Count] => [key(id), { subscribers: found.get(id) ?? null, updatedAt }]));
        await searches.keepAll(read);
        for (const [k, count] of read) counts.set(k, count);
      }
    } catch (err) {
      if (!(err instanceof YouTubeError || err instanceof QuotaExceededError)) throw err;
      notice = `Some subscriber counts are missing: ${err.message}`;
    }
    return { comments: threads.map((c) => ({ ...c, subscribers: counts.get(key(c.authorChannelId ?? ''))?.subscribers ?? null })), notice };
  }

  /** 100 comments of all my videos or of one (`video`), newest first. */
  async function page(q: URLSearchParams) {
    const { id, title } = await mine();
    const { comments, notice, ...rest } = await deps.myChannel.comments(q), full = await withSubscribers(comments);
    return { channel: { id, title }, ...rest, comments: full.comments, notice: notice ?? full.notice };
  }

  /** Every reply to one comment (1 unit per 100). */
  async function replies(commentId: string): Promise<{ replies: Comment[] }> {
    try {
      return { replies: (await deps.myChannel.asMe((youtube) => youtube.getReplies(commentId))).got };
    } catch (err) {
      if (err instanceof YouTubeError && NOT_SHOWN.test(err.reason ?? '')) throw new VideoNotFoundError('YouTube does not show this comment any more.');
      throw err;
    }
  }

  /** The comments and templates I keep, newest saved first, without asking YouTube. */
  async function kept(): Promise<Kept> {
    const { id } = await mine();
    return {
      saved: await store.all<SavedComment>('SELECT id, video_id AS "videoId", saved_at AS "savedAt" FROM saved_comments WHERE channel_id = $1 ORDER BY saved_at DESC, id DESC', [id]),
      templates: await store.all<ReplyTemplate>('SELECT id, video_id AS "videoId", text FROM reply_templates WHERE channel_id = $1 ORDER BY id', [id]),
    };
  }

  /** These comments as they are on YouTube now (1 unit per 50), without those it doesn't show. */
  async function read(ids: string[]) {
    const { id, title } = await mine(), { got, missing } = await deps.myChannel.asMe((youtube) => readThreads(youtube, ids));
    return { channel: { id, title }, missing, ...await withSubscribers(got) };
  }

  /** The saved comments. `comment` is null for one YouTube doesn't show. */
  async function saved() {
    const list = (await kept()).saved, { comments, ...rest } = await read(list.map((s) => s.id)), byId = new Map(comments.map((c) => [c.id, c]));
    return { ...rest, saved: list.map((s) => ({ ...s, comment: (byId.get(s.id) ?? null) as InboxComment | null })) };
  }

  /** One comment on my channel, for a draft of a reply (1 unit). */
  async function find(commentId: string): Promise<CommentThread> {
    if (!COMMENT_ID.test(commentId)) throw new InputError('id must be a comment');
    const { got: [thread] } = await deps.myChannel.asMe((youtube) => readThreads(youtube, [commentId]));
    if (!thread) throw new VideoNotFoundError('YouTube does not show this comment any more.');
    if (thread.on !== (await mine()).id) throw new InputError('This comment is not on your channel.');
    return thread;
  }

  /** How I write: my newest public replies (1 unit) and my templates. */
  async function voice(): Promise<{ replies: string[]; templates: string[] }> {
    const { id } = await mine(), templates = (await kept()).templates.slice(-VOICE_TEMPLATES).map((t) => t.text.slice(0, VOICE_LENGTH));
    const found = await deps.youtube.getComments({ channelId: id }, 'time').catch((err) => {
      if (err instanceof YouTubeError) return { comments: [] }; // a draft is possible without them
      throw err;
    });
    const own = found.comments.flatMap((c) => c.replies).filter((r) => r.authorChannelId === id).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
    return { replies: [...new Set(own.map((r) => r.text.trim().slice(0, VOICE_LENGTH)))].slice(0, VOICE_REPLIES), templates };
  }

  async function save({ id, videoId }: Body): Promise<Kept> {
    if (typeof id !== 'string' || !COMMENT_ID.test(id) || typeof videoId !== 'string' || !VIDEO_ID.test(videoId)) throw new InputError('Send { "id": "<the comment>", "videoId": "<its video>" }');
    await store.run('INSERT INTO saved_comments (channel_id, id, video_id, saved_at) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [(await mine()).id, id, videoId, deps.now().toISOString()]);
    return kept();
  }

  async function unsave(id: string): Promise<Kept> {
    await store.run('DELETE FROM saved_comments WHERE channel_id = $1 AND id = $2', [(await mine()).id, id]);
    return kept();
  }

  const gone = () => new VideoNotFoundError('This template is gone, or it belongs to another channel.');

  /** Makes a template (`id` null) or changes one. */
  async function setTemplate(id: number | null, body: Body): Promise<Kept> {
    const text = commentText(body.text), { videoId } = body;
    if (videoId !== null && (typeof videoId !== 'string' || !VIDEO_ID.test(videoId))) throw new InputError('videoId must be a video, or null for all videos');
    const values = [(await mine()).id, videoId, text];
    if (id === null) await store.run('INSERT INTO reply_templates (channel_id, video_id, text) VALUES ($1, $2, $3)', values);
    else if (!await store.run('UPDATE reply_templates SET video_id = $2, text = $3 WHERE channel_id = $1 AND id = $4', [...values, id])) throw gone();
    return kept();
  }

  async function removeTemplate(id: number): Promise<Kept> {
    if (!await store.run('DELETE FROM reply_templates WHERE channel_id = $1 AND id = $2', [(await mine()).id, id])) throw gone();
    return kept();
  }

  /** A comment I may answer, with all its replies. */
  async function toAnswer(commentId: string) {
    const channel = await mine(), [thread] = await readThreads(myYoutube, [commentId]);
    if (!thread) throw new VideoNotFoundError('YouTube does not show this comment any more. Nothing was posted.');
    if (thread.on !== channel.id) throw new InputError('This comment is not on your channel. Nothing was posted.');
    if (!thread.canReply) throw new InputError('YouTube takes no reply to this comment from your channel. Nothing was posted.');
    const all = thread.replyCount > thread.replies.length ? await myYoutube.getReplies(commentId) : thread.replies;
    return { all, own: all.filter((r) => r.authorChannelId === channel.id) };
  }

  /**
   * Posts one public reply (51 units), on a person's click. `seen`: the IDs of the replies the page shows. YouTube has no
   * protection against the same reply twice, so it is written down here first, and looked for on YouTube before it goes out.
   */
  async function reply(commentId: string, body: Body): Promise<Replied> {
    const text = commentText(body.text), { seen } = body;
    if (hasPlaceholder(text)) throw new InputError('This text still has {user-name}, {channel name} or a gap in [[brackets]] in it. Fill it in first.');
    if (!Array.isArray(seen)) throw new InputError('Send "seen": the replies the page shows.');
    const missing = await deps.analytics.missing();
    if (missing) throw new NoAccessError(missing);

    const mark = createHash('sha256').update(tidy(text)).digest('hex'), at = deps.now(), late = new Date(at.getTime() - LATE_MS).toISOString();
    const isNew = await store.run(`INSERT INTO sent_replies (comment_id, mark, sent_at) VALUES ($1, $2, $3)
      ON CONFLICT (comment_id, mark) DO UPDATE SET sent_at = excluded.sent_at, reply_id = NULL WHERE sent_replies.sent_at <= $4`,
    [commentId, mark, at.toISOString(), late]) > 0;
    const arrived = (id: string) => store.run('UPDATE sent_replies SET reply_id = $1 WHERE comment_id = $2 AND mark = $3', [id, commentId, mark]);
    const forget = async () => { if (isNew) await store.run('DELETE FROM sent_replies WHERE comment_id = $1 AND mark = $2 AND sent_at = $3', [commentId, mark, at.toISOString()]); };
    if (!isNew && (await store.get<{ reply_id: string | null }>('SELECT reply_id FROM sent_replies WHERE comment_id = $1 AND mark = $2', [commentId, mark]))?.reply_id) {
      throw new InputError('You already posted this reply to this comment. It was not posted again.');
    }
    if (await store.get('SELECT 1 FROM sent_replies WHERE comment_id = $1 AND mark <> $2 AND reply_id IS NULL AND sent_at > $3', [commentId, mark, late])) {
      await forget();
      throw new InputError('Another reply of yours to this comment is on its way, or its answer got lost. Nothing was posted. Look at it on YouTube, or try again in 10 minutes.');
    }

    let there: Awaited<ReturnType<typeof toAnswer>>;
    try { there = await unlessSwitched(store, () => toAnswer(commentId)); } catch (err) { await forget(); throw err; }
    const same = there.own.find((r) => tidy(r.text) === tidy(text));
    if (same) {
      await arrived(same.id);
      return { posted: false, why: 'same', replies: there.all };
    }
    if (!isNew) throw new InputError('This reply was sent a moment ago and YouTube does not show it yet, so it was not posted again. Try again in 10 minutes.');
    if (there.own.some((r) => !seen.includes(r.id))) {
      await forget();
      return { posted: false, why: 'answered', replies: there.all };
    }

    let made: Comment | null = null;
    try { made = await myYoutube.addReply(commentId, text); } catch (err) {
      if (refused(err)) {
        await forget();
        if (err instanceof NoAccessError) throw new NoAccessError(await deps.analytics.missing() ?? 'Google did not accept the connection just now. Nothing was posted.');
        throw err;
      }
      console.error(`Reply to ${commentId}: ${err instanceof Error ? err.message : err}`);
    }
    if (!made) throw new YouTubeError("YouTube's answer got lost, so your reply may or may not be there. Look at the comment on YouTube before you press Reply again; youtubeIQ looks for it too, and posts it anew after 10 minutes at the earliest.");
    await arrived(made.id);
    return { posted: true, replies: [...there.all, made] };
  }

  return { page, read, find, voice, replies, kept, saved, save, unsave, setTemplate, removeTemplate, reply };
}

export type Comments = ReturnType<typeof createComments>;
export type Inbox = Awaited<ReturnType<Comments['page']>>;
export type SavedList = Awaited<ReturnType<Comments['saved']>>;
