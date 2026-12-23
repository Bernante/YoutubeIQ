import type { Analytics } from './analytics.ts';
import { InputError } from './channels.ts';
import type { MyChannel } from './my-channel.ts';
import type { Optimize } from './optimize.ts';
import { readPicture } from './pictures.ts';
import type { Queries, Store } from './store.ts';
import { VideoNotFoundError } from './tags.ts';
import { changedFields, problems, tidyTags, type Details, type Field } from './video-text.ts';
import { NoAccessError, YouTubeError, type Picture, type VideoInfo, type YouTube } from './youtube.ts';

/** YouTube units of one publish: 1 to read the video first, 50 to change it. */
const UNITS = { details: 51, thumbnail: 51 };
const MAX_PICTURE = 3_000_000; // bytes; Vercel takes requests of 4.5 MB, and this is 4 MB as text
/** The first bytes of the picture types YouTube takes. */
const STARTS: Record<string, string> = { 'image/jpeg': 'ffd8ff', 'image/png': '89504e470d0a1a0a' };

type Body = Record<string, unknown>;
type Version = { id: number; kind: 'details' | 'thumbnail'; replacedAt: string; changed: (Field | 'thumbnail')[] } & Details;

function details(body: Body, key: string): Details {
  const { title, description, tags } = (body[key] ?? {}) as Partial<Record<Field, unknown>>;
  if (typeof title !== 'string' || typeof description !== 'string') throw new InputError(`${key} needs a title and a description as text`);
  if (!Array.isArray(tags) || !tags.every((t) => typeof t === 'string')) throw new InputError(`${key} needs tags as a list of texts`);
  return { title, description, tags };
}

function newPicture({ type, base64 }: Body): Picture {
  if (typeof type !== 'string' || typeof base64 !== 'string') throw new InputError('Send { "type": "image/png", "base64": "..." }');
  const bytes = Uint8Array.from(Buffer.from(base64, 'base64'));
  if (!Object.hasOwn(STARTS, type) || !Buffer.from(bytes.subarray(0, 8)).toString('hex').startsWith(STARTS[type])) throw new InputError('A thumbnail must be a JPG or PNG picture.');
  if (bytes.length > MAX_PICTURE) throw new InputError('This picture is bigger than 3 MB. Save it smaller (1280 x 720 is what YouTube advises) and try again.');
  return { type, bytes };
}

/** YouTube certainly changed nothing: it answered no, or was never asked. A lost answer or a fault at YouTube leaves that open. */
const refused = (err: unknown) => !(err instanceof YouTubeError) || (err.status !== undefined && err.status < 500);

/**
 * The details of one of my videos, and changing them on YouTube: only on the owner's click, never over a change made
 * elsewhere, and with the old version kept.
 */
export function createVideoEditor(deps: { store: Store; analytics: Analytics; myChannel: MyChannel; myYoutube: YouTube; optimize: Optimize; fetch: typeof globalThis.fetch; now: () => Date }) {
  const { store, analytics, myYoutube, optimize } = deps;

  /** The video as YouTube has it now (1 unit). */
  async function open(id: string) {
    const { video: v, snippet: { title, description, tags }, missing } = await deps.myChannel.forEdit(id);
    return {
      id, title, description, tags, thumbnail: v.thumbnail, picture: v.picture, visibility: v.visibility, publishedAt: v.publishedAt, publishAt: v.publishAt,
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
      INSERT INTO video_versions (video_id, kind, replaced_at, changed, title, description, tags, picture, private)
      SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9::int WHERE EXISTS (SELECT 1 FROM analytics_connection WHERE status = 'ok') RETURNING id`,
    [video.id, picture ? 'thumbnail' : 'details', deps.now().toISOString(), JSON.stringify(changed), now.title, now.description, JSON.stringify(now.tags), picture, video.visibility === 'public' ? 0 : 1]);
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
    const opened = details(body, 'opened'), asked = details(body, 'wanted');
    const wanted = { title: asked.title.trim(), description: asked.description, tags: tidyTags(asked.tags) };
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
    await optimize.retitle(id, saved.title);
    return { published: true, now: saved };
  }

  /** Puts a new thumbnail on the video (51 units). */
  async function publishThumbnail(id: string, body: Body) {
    const picture = newPicture(body);
    const { video, snippet } = await toChange(id);
    let old: string;
    try {
      const { type, base64 } = await readPicture(deps.fetch, video.picture ?? '');
      old = `data:${type};base64,${base64}`;
    } catch (err) {
      console.error(`Thumbnail of ${id}: ${err instanceof Error ? err.message : err}`);
      throw new YouTubeError('The thumbnail this video has now could not be saved first, so nothing was changed. Try again.');
    }
    await replacing(video, snippet, ['thumbnail'], old, () => myYoutube.setThumbnail(id, picture));
    return { published: true };
  }

  /** Versions of private videos show only while youtubeIQ may see private videos. */
  const visible = async () => (await analytics.missing() ? 'AND private = 0' : '');

  /** What the video had before each change made here, newest first. */
  async function history(id: string): Promise<{ versions: Version[] }> {
    const rows = await store.all<Omit<Version, 'changed' | 'tags'> & { changed: string; tags: string }>(`
      SELECT id, kind, replaced_at AS "replacedAt", changed, title, description, tags FROM video_versions
      WHERE video_id = $1 ${await visible()} ORDER BY id DESC`, [id]);
    return { versions: rows.map((r) => ({ ...r, changed: JSON.parse(r.changed), tags: JSON.parse(r.tags) })) };
  }

  /** The thumbnail kept in one version. */
  async function oldPicture(id: string, version: number): Promise<Picture> {
    const row = await store.get<{ picture: string | null }>(`SELECT picture FROM video_versions WHERE video_id = $1 AND id = $2 ${await visible()}`, [id, version]);
    const [, type, base64] = /^data:([\w/]+);base64,(.*)$/s.exec(row?.picture ?? '') ?? [];
    if (!type) throw new VideoNotFoundError('This version has no thumbnail.');
    return { type, bytes: Uint8Array.from(Buffer.from(base64, 'base64')) };
  }

  const forgetPrivate = (tx: Queries) => tx.run('DELETE FROM video_versions WHERE private = 1');

  return { open, publish, publishThumbnail, history, oldPicture, forgetPrivate };
}

type Editor = ReturnType<typeof createVideoEditor>;
export type OpenVideo = Awaited<ReturnType<Editor['open']>>;
export type VideoVersion = Version;
export type Published = Awaited<ReturnType<Editor['publish']>>;
