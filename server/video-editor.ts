import { me, myId } from './accounts.ts';
import type { Audits } from './channel-audit.ts';
import { createHash } from 'node:crypto';
import type { Analytics } from './analytics.ts';
import { InputError } from './channels.ts';
import type { MyChannel } from './my-channel.ts';
import type { Optimize } from './optimize.ts';
import { readPicture } from './pictures.ts';
import type { Queries, Store } from './store.ts';
import { VideoNotFoundError } from './tags.ts';
import { changedFields, problems, toPublish, type Details, type Field } from './video-text.ts';
import { NoAccessError, YouTubeError, type Picture, type VideoInfo, type YouTube } from './youtube.ts';

/** YouTube units of one publish: 1 to read the video first, 50 to change it. */
const UNITS = { details: 51, thumbnail: 51 };
/** YouTube publishes a video at once when its time has passed, so a time must be this far ahead when it is set. */
const AHEAD_MS = 5 * 60_000;
const CATCH_UP_MS = 10 * 60_000; // YouTube's picture servers can show the old thumbnail for some minutes after a change
const MAX_PICTURE = 3_000_000; // bytes; Vercel takes requests of 4.5 MB, and this is 4 MB as text
/** The first bytes of the picture types YouTube takes. */
const STARTS: Record<string, string> = { 'image/jpeg': 'ffd8ff', 'image/png': '89504e470d0a1a0a' };

export type Body = Record<string, unknown>;
type Version = { id: number; kind: 'details' | 'thumbnail'; replacedAt: string; changed: (Field | 'thumbnail')[] } & Details;

export function details(body: Body, key: string): Details {
  const { title, description, tags } = (body[key] ?? {}) as Partial<Record<Field, unknown>>;
  if (typeof title !== 'string' || typeof description !== 'string') throw new InputError(`${key} needs a title and a description as text`);
  if (!Array.isArray(tags) || !tags.every((t) => typeof t === 'string')) throw new InputError(`${key} needs tags as a list of texts`);
  return { title, description, tags };
}

/** A date and time with its time zone, as our own kind of text. */
export function asTime(value: unknown, key: string): string {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d.*(Z|[+-]\d\d:\d\d)$/.test(value) || Number.isNaN(Date.parse(value))) throw new InputError(`${key} must be a date and time with its time zone`);
  return new Date(value).toISOString();
}
export const isAhead = (time: string, now: Date) => Date.parse(time) - now.getTime() >= AHEAD_MS;

export function newPicture({ type, base64 }: Body): Picture {
  if (typeof type !== 'string' || typeof base64 !== 'string') throw new InputError('Send { "type": "image/png", "base64": "..." }');
  const bytes = Uint8Array.from(Buffer.from(base64, 'base64'));
  if (!Object.hasOwn(STARTS, type) || !Buffer.from(bytes.subarray(0, 8)).toString('hex').startsWith(STARTS[type])) throw new InputError('A thumbnail must be a JPG or PNG picture.');
  if (bytes.length > MAX_PICTURE) throw new InputError('This picture is bigger than 3 MB. Save it smaller (1280 x 720 is what YouTube advises) and try again.');
  return { type, bytes };
}

/** A picture as it is kept in the database, and back. */
export const toDataUrl = ({ type, bytes }: Picture) => `data:${type};base64,${Buffer.from(bytes).toString('base64')}`;
export function fromDataUrl(url: string | null | undefined): Picture | null {
  const [, type, base64] = /^data:([\w/]+);base64,(.*)$/s.exec(url ?? '') ?? [];
  return type ? { type, bytes: Uint8Array.from(Buffer.from(base64, 'base64')) } : null;
}

/** Tells one picture from another. */
const markOf = (picture: string) => createHash('sha256').update(picture).digest('hex');

/** YouTube certainly changed nothing: it answered no, or was never asked. A lost answer or a fault at YouTube leaves that open. */
export const refused = (err: unknown) => !(err instanceof YouTubeError) || (err.status !== undefined && err.status < 500);

/**
 * The details of one of my videos, and changing them on YouTube: only on the owner's click, never over a change made
 * elsewhere, and with the old version kept.
 */
export function createVideoEditor(deps: { store: Store; analytics: Analytics; myChannel: MyChannel; myYoutube: YouTube; optimize: Optimize; audit: Pick<Audits, 'forget'>; fetch: typeof globalThis.fetch; now: () => Date }) {
  const { store, analytics, myYoutube, optimize } = deps;

  /** The thumbnail `video` has now, as a data: URL; past the caches, which can be hours old. Null when it can't be read. */
  async function currentPicture(video: VideoInfo): Promise<string | null> {
    if (!video.picture) return null;
    const url = new URL(video.picture);
    url.searchParams.set('now', String(deps.now().getTime()));
    try {
      const { type, base64 } = await readPicture(deps.fetch, url.href);
      return `data:${type};base64,${base64}`;
    } catch (err) {
      console.error(`Thumbnail of ${video.id}: ${err instanceof Error ? err.message : err}`);
      return null;
    }
  }

  /** The video as YouTube has it now (1 unit). `language`: the spoken one; without it an update makes YouTube set English. */
  async function open(id: string) {
    const { video: v, snippet: { title, description, tags, defaultAudioLanguage }, missing } = await deps.myChannel.forEdit(id);
    const picture = await currentPicture(v);
    return {
      id, title, description, tags, picture: picture ?? v.picture, pictureMark: picture && markOf(picture), language: defaultAudioLanguage ?? null, visibility: v.visibility, publishedAt: v.publishedAt, publishAt: v.publishAt,
      durationSec: v.durationSec, views: v.views, likes: v.likes, comments: v.comments, missing, units: UNITS,
    };
  }

  /** The video to change. Throws NoAccessError with what is missing when youtubeIQ may not change it. */
  async function toChange(id: string) {
    const before = await analytics.missing(); // asked first: then it costs nothing
    if (before) throw new NoAccessError(before);
    const { missing, ...found } = await deps.myChannel.forEdit(id);
    if (missing) throw new NoAccessError(missing);
    return found;
  }

  /** Keeps what the video has now, runs `change`, and forgets it again when YouTube refused. */
  async function replacing(video: VideoInfo, now: Details, changed: Version['changed'], picture: string | null, change: () => Promise<void>) {
    // Not once the connection was removed meanwhile: its private data is gone, and stays gone.
    const kept = await store.get<{ id: number }>(`
      INSERT INTO video_versions (video_id, kind, replaced_at, changed, title, description, tags, picture, private, channel_id)
      SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9::int, $10 WHERE EXISTS (SELECT 1 FROM accounts WHERE email = $11 AND channel_id = $10 AND status = 'ok') RETURNING id`,
    [video.id, picture ? 'thumbnail' : 'details', deps.now().toISOString(), JSON.stringify(changed), now.title, now.description, JSON.stringify(now.tags), picture, video.visibility === 'public' ? 0 : 1, myId(), me().key]);
    try {
      if (!kept) throw new NoAccessError();
      await change();
    } catch (err) {
      if (kept && refused(err)) await store.run('DELETE FROM video_versions WHERE id = $1', [kept.id]);
      if (err instanceof NoAccessError) throw new NoAccessError(await analytics.missing() ?? 'Google did not accept the connection just now. Nothing was changed.');
      throw err;
    }
  }

  /**
   * Publishes `wanted` (51 units). `opened` is what the page had read: when YouTube has something else by now, nothing is
   * published and `now` says what.
   */
  async function publish(id: string, body: Body): Promise<{ published: boolean; now: Details }> {
    const opened = details(body, 'opened'), wanted = toPublish(opened, details(body, 'wanted'));
    const [problem] = problems(wanted);
    if (problem) throw new InputError(problem.text);
    if (!changedFields(opened, wanted).length) throw new InputError('Nothing was changed.');

    const { video, snippet } = await toChange(id);
    const now: Details = { title: snippet.title, description: snippet.description, tags: snippet.tags };
    if (changedFields(opened, now).length) return { published: false, now };
    let saved = wanted;
    await replacing(video, now, changedFields(now, wanted), null, async () => {
      const { title, description, tags } = await myYoutube.updateVideo(id, { ...snippet, ...wanted });
      saved = { title, description, tags };
    });
    await optimize.changed(id, { title: saved.title });
    await deps.audit.forget();
    return { published: true, now: saved };
  }

  /**
   * Puts a new thumbnail on the video (51 units). `opened` is the mark of the one the page showed (null: it can't tell):
   * when YouTube has another one by now, nothing is published and `picture` is that one.
   */
  async function publishThumbnail(id: string, body: Body): Promise<{ published: true } | { published: false; picture: string; pictureMark: string }> {
    const picture = newPicture(body);
    const { video, snippet } = await toChange(id);
    const old = await currentPicture(video);
    if (!old) throw new YouTubeError('The thumbnail this video has now could not be saved first, so nothing was changed. Try again.');
    if (typeof body.opened === 'string' && body.opened !== markOf(old)) return { published: false, picture: old, pictureMark: markOf(old) };
    // Otherwise History would keep the wrong picture as the old one.
    const last = await store.get<{ picture: string; replacedAt: string }>(
      `SELECT picture, replaced_at AS "replacedAt" FROM video_versions WHERE video_id = $1 AND channel_id = $2 AND kind = 'thumbnail' ORDER BY id DESC LIMIT 1`, [id, myId()]);
    if (last?.picture === old && deps.now().getTime() - Date.parse(last.replacedAt) < CATCH_UP_MS) {
      throw new YouTubeError('YouTube still shows the thumbnail from before your last change, so it could not be kept in History. Nothing was changed. Try again in 10 minutes.');
    }
    await replacing(video, snippet, ['thumbnail'], old, () => myYoutube.setThumbnail(id, picture));
    return { published: true };
  }

  /**
   * Gives a scheduled video another time (51 units). `opened` is the time the page showed: when YouTube has another one by
   * now, nothing is changed and `publishAt` is that one.
   */
  async function reschedule(id: string, body: Body): Promise<{ moved: boolean; publishAt: string }> {
    const opened = asTime(body.opened, 'opened'), wanted = asTime(body.publishAt, 'publishAt');
    if (!isAhead(wanted, deps.now())) throw new InputError('The new time must be at least 5 minutes from now.');
    const { video, status } = await toChange(id);
    if (video.upcoming) throw new InputError('This is a premiere or live stream. Its time can only be changed in YouTube Studio.');
    if (video.visibility !== 'scheduled' || !video.publishAt || status.privacyStatus !== 'private') {
      await optimize.forget();
      throw new InputError('This video is not scheduled on YouTube, so it has no time to move.');
    }
    const now = video.publishAt, same = (time: string) => Date.parse(now) === Date.parse(time);
    // The wanted time already there: an earlier try did arrive, only its answer got lost.
    if (!same(wanted)) {
      if (!same(opened)) {
        await optimize.changed(id, { publishAt: now });
        return { moved: false, publishAt: now };
      }
      // It may be public by the time our change arrives, which would make it private again.
      if (!isAhead(now, deps.now())) throw new InputError('This video goes public within 5 minutes, so its time was left as it is.');
      try {
        await myYoutube.updateStatus(id, { ...status, privacyStatus: 'private', publishAt: wanted });
      } catch (err) {
        if (!refused(err)) await optimize.forget(); // it may have arrived: the next look at the list asks YouTube
        throw err;
      }
    }
    await optimize.changed(id, { publishAt: wanted });
    return { moved: true, publishAt: wanted };
  }

  /** Versions of private videos show only while youtubeIQ may see private videos. */
  const visible = async () => (await analytics.missing() ? 'AND private = 0' : '');

  /** What the video had before each change made here, newest first. */
  async function history(id: string): Promise<{ versions: Version[] }> {
    const rows = await store.all<Omit<Version, 'changed' | 'tags'> & { changed: string; tags: string }>(`
      SELECT id, kind, replaced_at AS "replacedAt", changed, title, description, tags FROM video_versions
      WHERE video_id = $1 AND channel_id = $2 ${await visible()} ORDER BY id DESC`, [id, myId()]);
    return { versions: rows.map((r) => ({ ...r, changed: JSON.parse(r.changed), tags: JSON.parse(r.tags) })) };
  }

  /** The thumbnail kept in one version. */
  async function oldPicture(id: string, version: number): Promise<Picture> {
    const row = await store.get<{ picture: string | null }>(`SELECT picture FROM video_versions WHERE video_id = $1 AND id = $2 AND channel_id = $3 ${await visible()}`, [id, version, myId()]);
    const picture = fromDataUrl(row?.picture);
    if (!picture) throw new VideoNotFoundError('This version has no thumbnail.');
    return picture;
  }

  const forgetPrivate = (tx: Queries, channelId: string) => tx.run('DELETE FROM video_versions WHERE private = 1 AND channel_id = $1', [channelId]);

  return { open, publish, publishThumbnail, reschedule, history, oldPicture, forgetPrivate };
}

type Editor = ReturnType<typeof createVideoEditor>;
export type OpenVideo = Awaited<ReturnType<Editor['open']>>;
export type VideoVersion = Version;
export type Published = Awaited<ReturnType<Editor['publish']>>;
export type Rescheduled = Awaited<ReturnType<Editor['reschedule']>>;
export type PublishedThumbnail = Awaited<ReturnType<Editor['publishThumbnail']>>;
