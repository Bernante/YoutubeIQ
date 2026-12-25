import type { Analytics } from './analytics.ts';
import { InputError, type Channels } from './channels.ts';
import type { Optimize } from './optimize.ts';
import { unlessSwitched } from './settings.ts';
import type { Params, Queries, Store } from './store.ts';
import { VideoNotFoundError } from './tags.ts';
import { decryptText, encryptText, tokenKey } from './token-crypt.ts';
import { asTime, details, fromDataUrl, isAhead, newPicture, toDataUrl, type Body } from './video-editor.ts';
import { problems, tidyTags, type Details } from './video-text.ts';
import { NoAccessError, YouTubeError, type Picture, type UploadFile, type YouTube } from './youtube.ts';

/**
 * YouTube's prices (developers.google.com/youtube/v3/determine_quota_cost, read 2026-12-24): an upload takes 1 of its
 * own 100 a day; the others are units. `start`: the look at the channel first; `look`: at the video afterwards.
 */
const PRICE = { uploadsADay: 100, start: 1, look: 1, schedule: 50, thumbnail: 50 };
const MAX_BYTES = 256 * 1024 ** 3; // YouTube's own limit
const SHORT_SECONDS = 180;

type File = UploadFile & { name: string; modified: number };
/** `videoId`: the file has arrived. `goesPublicAt`: the time I confirmed, while YouTube doesn't know it yet. */
type Upload = { file: File; startedAt: string; goesPublicAt: string | null; videoId: string | null };
/** `idea`: no draft yet, only something I may make. */
export type VideoDraft = Details & { id: number; idea: boolean; plannedAt: string | null; picture: boolean; version: number; updatedAt: string; upload: Upload | null };
export type DraftList = { drafts: VideoDraft[]; missing: string | null; price: typeof PRICE };
/**
 * Where a file is. `sending`: YouTube waits for it from byte `received` on, at `session`. `none`: nothing is on its way.
 * `failed`: it can only start again.
 */
export type UploadCheck =
  | { state: 'sending'; received: number; session: string } | { state: 'arrived'; videoId: string } | { state: 'none' } | { state: 'failed'; error: string };
/** When YouTube makes the video public (null: it doesn't by itself), and what I should know. */
type Outcome = { publishAt: string | null; notice: string | null };
/** `processing`: only the thumbnail is left, which must wait until YouTube has processed the video. */
export type UploadFinish = { state: 'processing' | 'done'; videoId: string } & Outcome;

type Row = {
  id: number; title: string; description: string; tags: string; idea: number; hasPicture: boolean; planned_at: string | null; version: number; updated_at: string;
  session: string | null; file: string | null; started_at: string | null; publish_at: string | null; video_id: string | null; outcome: string | null;
};
const COLUMNS = 'id, title, description, tags, idea, picture IS NOT NULL AS "hasPicture", planned_at, version, updated_at, session, file, started_at, publish_at, video_id, outcome';
const NO_UPLOAD = 'session = NULL, file = NULL, started_at = NULL, publish_at = NULL';
const FINISHED = 'video_id IS NOT NULL AND publish_at IS NULL AND picture IS NULL';
const CHANGED = 'This draft was changed in another window. Close it and open it again to see it as it is now.';
/** Google's words for "too much just now", which it also sends as 403. */
const LATER = /^(rateLimitExceeded|userRateLimitExceeded|quotaExceeded|dailyLimitExceeded)$/;

const toDraft = (r: Row): VideoDraft => ({
  id: r.id, title: r.title, description: r.description, tags: JSON.parse(r.tags), idea: r.idea === 1, plannedAt: r.planned_at, picture: r.hasPicture, version: r.version, updatedAt: r.updated_at,
  upload: r.file ? { file: JSON.parse(r.file), startedAt: r.started_at!, goesPublicAt: r.publish_at, videoId: r.video_id } : null,
});

function videoFile({ file }: Body): File {
  const { name, size, type, modified } = (file ?? {}) as Partial<Record<keyof File, unknown>>;
  if (typeof name !== 'string' || typeof type !== 'string' || !/^(video\/[\w.+-]+|application\/octet-stream)$/.test(type) || typeof modified !== 'number' || !Number.isSafeInteger(size) || Number(size) < 1) throw new InputError('Choose a video file.');
  if (Number(size) > MAX_BYTES) throw new InputError('YouTube takes files of up to 256 GB.');
  return { name: name.slice(0, 300), size: Number(size), type, modified };
}

/**
 * Videos I plan here, and the upload of their file. The browser sends the file straight to YouTube, always as a private
 * video. Only after it has arrived, and only when I confirmed the time, does the server tell YouTube when it goes public:
 * a time that passed during a slow upload would make YouTube publish the video at once.
 */
export function createDrafts(deps: { store: Store; env: Record<string, string | undefined>; analytics: Analytics; channels: Channels; myYoutube: YouTube; optimize: Optimize; now: () => Date }) {
  const { store, analytics, myYoutube } = deps;
  const key = tokenKey(deps.env, 'youtubeiq upload session');

  async function find(id: number): Promise<Row> {
    const row = await store.get<Row>(`SELECT ${COLUMNS} FROM drafts WHERE id = $1 AND kept_for IS NULL`, [id]);
    if (!row) throw new VideoNotFoundError('This draft is gone. It was removed, its video is finished, or it belongs to another channel of yours.');
    return row;
  }

  /** Changes a draft that is still as the page has it (`seen`) and whose upload hasn't begun. */
  async function change(id: number, seen: unknown, set: string, values: Params): Promise<Row> {
    if (!Number.isSafeInteger(seen)) throw new InputError('Send "seen": the version of the draft the page has.');
    const at = values.length;
    const row = await store.get<Row>(`UPDATE drafts SET ${set}, version = version + 1, updated_at = $${at + 1} WHERE id = $${at + 2} AND version = $${at + 3} AND file IS NULL AND kept_for IS NULL RETURNING ${COLUMNS}`,
      [...values, deps.now().toISOString(), id, seen as number]);
    if (row) return row;
    const now = await find(id);
    if (now.video_id) throw new InputError('This draft is already on YouTube. Change the video itself in Optimize.');
    if (now.file) throw new InputError('Its upload has begun with the texts it had. Stop the upload first to change the draft.');
    throw new InputError(CHANGED);
  }

  async function list(): Promise<DraftList> {
    const rows = await store.all<Row>(`SELECT ${COLUMNS} FROM drafts WHERE NOT (${FINISHED}) AND kept_for IS NULL ORDER BY updated_at DESC, id DESC`);
    return { drafts: rows.map(toDraft), missing: await analytics.missing(), price: PRICE };
  }

  /** Texts may still be too long or empty here: a draft is for work that isn't ready. The upload checks them. Without `idea` it stays what it is. */
  async function save(id: number | null, body: Body): Promise<VideoDraft> {
    const { title, description, tags } = details(body, 'draft');
    if (body.idea !== undefined && typeof body.idea !== 'boolean') throw new InputError('idea must be true or false');
    const values = [title.trim(), description, JSON.stringify(tidyTags(tags)), body.plannedAt === null ? null : asTime(body.plannedAt, 'plannedAt'), body.idea === undefined ? null : Number(body.idea)];
    if (id !== null) return toDraft(await change(id, body.seen, 'title = $1, description = $2, tags = $3, planned_at = $4, idea = COALESCE($5::int, idea)', values));
    return toDraft((await store.get<Row>(`INSERT INTO drafts (title, description, tags, planned_at, idea, updated_at) VALUES ($1, $2, $3, $4, COALESCE($5::int, 0), $6) RETURNING ${COLUMNS}`, [...values, deps.now().toISOString()]))!);
  }

  const setPicture = async (id: number, body: Body) => toDraft(await change(id, body.seen, 'picture = $1', [body.remove === true ? null : toDataUrl(newPicture(body))]));

  async function picture(id: number): Promise<Picture> {
    const found = fromDataUrl((await store.get<{ picture: string | null }>('SELECT picture FROM drafts WHERE id = $1 AND kept_for IS NULL', [id]))?.picture);
    if (!found) throw new VideoNotFoundError('This draft has no thumbnail.');
    return found;
  }

  /** Not while a file is on its way: another window may be sending it, and nobody would know the video then. */
  async function remove(id: number) {
    const gone = await store.run('DELETE FROM drafts WHERE id = $1 AND kept_for IS NULL AND (file IS NULL OR video_id IS NOT NULL)', [id]);
    if (!gone) { await find(id); throw new InputError('Its upload has begun. Stop the upload first.'); }
  }

  /** The owner's confirm: opens the upload for exactly the draft the page showed. No byte is sent and nothing exists on YouTube yet. */
  async function start(id: number, body: Body, origin: string): Promise<{ session: string; received: number }> {
    const missing = await analytics.missing();
    if (missing || !key) throw new NoAccessError(missing ?? '');
    const row = await find(id);
    if (row.video_id) throw new InputError('This draft is already on YouTube.');
    if (row.file) throw new InputError('Its upload has already begun. Close the draft and open it again to continue.');
    if (body.seen !== row.version) throw new InputError(CHANGED);
    const texts: Details = { title: row.title, description: row.description, tags: JSON.parse(row.tags) };
    const [problem] = problems(texts);
    if (problem) throw new InputError(problem.text);
    const file = videoFile(body);
    if (body.goPublic !== 'never' && body.goPublic !== 'planned') throw new InputError('goPublic must be never or planned');
    const publishAt = body.goPublic === 'planned' ? row.planned_at : null;
    if (body.goPublic === 'planned' && !(publishAt && isAhead(publishAt, deps.now()))) throw new InputError('The planned time must be at least 5 minutes from now.');

    const session = await unlessSwitched(store, async () => {
      const picked = await myYoutube.getChannel({ mine: true });
      if (picked?.id !== (await deps.channels.mine()).id) throw new InputError(`Google is connected to ${picked?.title ?? 'an account without a channel'}, not to your channel. Nothing was uploaded. Re-authenticate in Channel Settings.`);
      return myYoutube.startUpload(texts, file, origin);
    });
    const kept = await store.run('UPDATE drafts SET session = $1, file = $2, started_at = $3, publish_at = $4, idea = 0 WHERE id = $5 AND version = $6 AND file IS NULL AND kept_for IS NULL',
      [encryptText(key, session), JSON.stringify(file), deps.now().toISOString(), publishAt, id, row.version]);
    if (!kept) throw new InputError('This draft was changed in another window just now. Nothing was uploaded.');
    return { session, received: 0 };
  }

  /** Asks YouTube how far the file is (free), and keeps the video's ID once all of it has arrived. Changes nothing on YouTube. */
  async function check(id: number): Promise<UploadCheck> {
    const row = await find(id);
    if (row.video_id) return { state: 'arrived', videoId: row.video_id };
    if (!row.session || !row.file) return { state: 'none' };
    const session = key && decryptText(key, row.session);
    try {
      if (!session) throw new YouTubeError('This upload was begun with another TOKEN_KEY.', 400);
      const got = await myYoutube.getUpload(session, (JSON.parse(row.file) as File).size);
      if ('received' in got) return { state: 'sending', received: got.received, session };
      await store.run('UPDATE drafts SET video_id = $1, session = NULL WHERE id = $2 AND session = $3', [got.videoId, row.id, row.session]);
      await deps.optimize.forget();
      return { state: 'arrived', videoId: got.videoId };
    } catch (err) {
      const { status = 0, reason = '' } = err instanceof YouTubeError ? err : {};
      if (status < 400 || status >= 500 || status === 408 || status === 429 || LATER.test(reason)) throw err; // may work next time
      await store.run(`UPDATE drafts SET ${NO_UPLOAD} WHERE id = $1 AND session = $2`, [row.id, row.session]);
      return {
        state: 'failed', error: status === 404 || status === 410
          ? 'YouTube has let this upload go: it keeps an unfinished one only for some time. If it was almost done, look in YouTube Studio first. Otherwise start it again.'
          : (err as Error).message,
      };
    }
  }

  /**
   * What is left once the file has arrived: the time I confirmed, then the thumbnail. One try, at the price the page
   * showed; what worked is not done again.
   */
  async function finish(id: number): Promise<UploadFinish> {
    const row = await find(id), videoId = row.video_id;
    if (!videoId) throw new InputError('The file has not arrived at YouTube yet.');
    const outcome: Outcome = row.outcome ? JSON.parse(row.outcome) : { publishAt: null, notice: null };
    if (!row.publish_at && !row.hasPicture) return { state: 'done', videoId, ...outcome };
    const did = (what: 'publish_at' | 'picture') => store.run(`UPDATE drafts SET ${what} = NULL, outcome = $1 WHERE id = $2`, [JSON.stringify(outcome), id]);
    const say = (notice: string) => { outcome.notice = [outcome.notice, notice].filter(Boolean).join(' '); };

    const found = await myYoutube.getUploaded(videoId);
    if (!found) throw new VideoNotFoundError("YouTube doesn't show this video. Right after an upload that can take a minute: try again. If you deleted it on YouTube, remove this draft.");
    if (found.failed) throw new YouTubeError(`YouTube can't use this file (${found.failed}). Look at the video in YouTube Studio, then remove this draft.`);
    if (row.publish_at) {
      outcome.publishAt = found.video.publishAt;
      if (found.video.visibility !== 'private') {
        // The same time: an earlier try did arrive, only its answer got lost.
        if (Date.parse(found.video.publishAt ?? '') !== Date.parse(row.publish_at)) say('Who can see this video was changed on YouTube meanwhile, so it was left as it is there.');
      } else if (!isAhead(row.publish_at, deps.now())) {
        say('The planned time came before the upload was finished, so the video stays private. Set a new time in YouTube Studio.');
      } else {
        await myYoutube.updateStatus(videoId, { ...found.status, privacyStatus: 'private', publishAt: row.publish_at });
        outcome.publishAt = row.publish_at;
      }
      await did('publish_at');
      await deps.optimize.forget(); // a list read since the file arrived has it as private
    }
    if (row.hasPicture) {
      if (found.ownThumbnail) {
        say('This video already has its own thumbnail on YouTube, so that one was kept.');
      } else {
        // YouTube may drop the thumbnail of a Short it hasn't processed yet; until then it can't tell the length either.
        if (found.processing && found.video.durationSec <= SHORT_SECONDS) return { state: 'processing', videoId, ...outcome };
        await myYoutube.setThumbnail(videoId, await picture(id));
      }
      await did('picture');
    }
    return { state: 'done', videoId, ...outcome };
  }

  /** Lets an unfinished upload go, so the draft can change again. Not when the file had already arrived: then it says which video it is. */
  async function stop(id: number): Promise<{ stopped: true } | { stopped: false; videoId: string }> {
    const missing = await analytics.missing();
    if (missing) throw new NoAccessError(`YouTube can't be asked whether the file has arrived, so the upload was not stopped. ${missing}`);
    const at = await check(id);
    if (at.state === 'arrived') return { stopped: false, videoId: at.videoId };
    await store.run(`UPDATE drafts SET ${NO_UPLOAD} WHERE id = $1 AND video_id IS NULL`, [id]);
    return { stopped: true };
  }

  /** Before the connection goes: asks a last time which files have arrived, so none is uploaded twice later. */
  async function settle() {
    for (const { id } of await store.all<{ id: number }>('SELECT id FROM drafts WHERE session IS NOT NULL')) {
      await check(id).catch((err) => console.error(`Upload of draft ${id}: ${err instanceof Error ? err.message : err}`));
    }
  }

  /** With the connection go the uploads it had under way, and the finished drafts: they tell of private videos. */
  async function forgetPrivate(tx: Queries) {
    await tx.run(`DELETE FROM drafts WHERE ${FINISHED}`);
    await tx.run(`UPDATE drafts SET ${NO_UPLOAD} WHERE video_id IS NULL`);
  }

  /** Another channel is mine now: the drafts for the old one wait until it is mine again, so none is uploaded to the wrong channel. */
  async function switchChannel(tx: Queries, from: string, to: string) {
    await tx.run('UPDATE drafts SET kept_for = $1 WHERE kept_for IS NULL', [from]);
    await tx.run('UPDATE drafts SET kept_for = NULL WHERE kept_for = $1', [to]);
  }

  return { list, save, setPicture, picture, remove, start, check, finish, stop, settle, forgetPrivate, switchChannel };
}
