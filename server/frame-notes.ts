import { myChannel, myId } from './accounts.ts';
import { text } from './ai-tools.ts';
import { InputError } from './channels.ts';
import { MAX_AUTHOR, MAX_NAME, MAX_NOTE, MAX_NOTE_PICTURE, MAX_NOTES, MAX_REVIEWS, MAX_SECOND, MAX_VERSIONS, MAX_VISITOR_NOTES, SHARE_DAYS } from './frame-note-rules.ts';
import { randomToken } from './sign-in-tools.ts';
import type { Queries, Store } from './store.ts';
import { parseVideoInput, VideoNotFoundError } from './tags.ts';
import type { Picture, YouTube } from './youtube.ts';

const DAY = 86_400_000, BURST = 20, BURST_MS = 10 * 60_000; // notes of visitors at one review
const MAX_STORED = 20_000_000; // characters of all drawings of a channel: the database is on a free plan with 500 MB
const LINK = '/shared/review/';

export class TooManyNotesError extends Error {}

export type FrameVersion = { id: number; number: number; videoId: string; madeAt: string };
/** `author`: the name a visitor gave; null: the owner. `picture`: there is a drawing with it. */
export type FrameNote = { id: number; version: number; at: number; text: string; author: string | null; picture: boolean; done: boolean };
export type FrameReview = { id: number; name: string; versions: FrameVersion[]; notes: FrameNote[]; share: { path: string; until: string | null } | null };
export type FrameReviewRow = { id: number; name: string; videoId: string; versions: number; notes: number; open: number; shared: boolean; changedAt: string };
/** What anybody with the link sees. */
export type SharedReview = { name: string; versions: Omit<FrameVersion, 'madeAt'>[]; notes: FrameNote[] };
type Row = { id: number; channel_id: string; name: string; share_token: string | null; share_until: string | null };
type Body = Record<string, unknown>;

const NOTE = 'n.id, n.version_id AS version, n.at_second AS at, n.text, n.author, n.picture IS NOT NULL AS picture, n.done = 1 AS done';

/** Reviews of a video on YouTube: notes and drawings at a time, versions of the video, and a link for others to look and write. */
export function createFrameNotes({ store, youtube, now }: { store: Store; youtube: YouTube; now: () => Date }) {
  const iso = () => now().toISOString();
  const isOpen = (r: Row) => r.share_token !== null && (r.share_until === null || r.share_until > iso());

  const versionsOf = (id: number) => store.all<FrameVersion>('SELECT id, number, video_id AS "videoId", made_at AS "madeAt" FROM review_versions WHERE review_id = $1 ORDER BY number', [id]);
  const notesOf = (id: number) => store.all<FrameNote>(`SELECT ${NOTE} FROM review_notes n JOIN review_versions v ON v.id = n.version_id WHERE v.review_id = $1 ORDER BY v.number, n.at_second, n.id`, [id]);

  async function read(id: number): Promise<FrameReview | null> {
    const row = await store.get<Row>('SELECT * FROM reviews WHERE id = $1 AND channel_id = $2', [id, myId()]);
    return row ? { id, name: row.name, versions: await versionsOf(id), notes: await notesOf(id), share: isOpen(row) ? { path: LINK + row.share_token, until: row.share_until } : null } : null;
  }

  const list = async () => ({ reviews: await store.all<FrameReviewRow>(`SELECT r.id, r.name, r.changed_at AS "changedAt", r.share_token IS NOT NULL AND (r.share_until IS NULL OR r.share_until > $2) AS shared,
    (SELECT count(*)::int FROM review_versions v WHERE v.review_id = r.id) AS versions, (SELECT v.video_id FROM review_versions v WHERE v.review_id = r.id ORDER BY v.number DESC LIMIT 1) AS "videoId", n.notes, n.open
    FROM reviews r, LATERAL (SELECT count(n.id)::int AS notes, coalesce(sum(1 - n.done), 0)::int AS open FROM review_versions v JOIN review_notes n ON n.version_id = v.id WHERE v.review_id = r.id) n
    WHERE r.channel_id = $1 ORDER BY r.changed_at DESC, r.id DESC`, [myId(), iso()]) });

  function named(body: Body): string {
    const name = text(body, 'name', MAX_NAME);
    if (!name) throw new InputError('Give the review a name.');
    return name;
  }

  /** The video a link leads to, when YouTube lets people with a link see it. Costs 1 unit. */
  async function playable(body: Body): Promise<string> {
    const id = parseVideoInput(typeof body.video === 'string' ? body.video : '');
    if (!(await youtube.getVideos([id])).length) throw new VideoNotFoundError('YouTube shows this video to nobody with a link: it is private or deleted. Set it to Unlisted in YouTube Studio, then try again.');
    return id;
  }

  /** `work` with one of my reviews, which no other request changes meanwhile; then the review as it is. Null: no such review. */
  async function change(id: number, work: (tx: Queries, row: Row) => Promise<boolean | void>): Promise<FrameReview | null> {
    const did = await store.transaction(async (tx) => {
      const row = await tx.get<Row>('SELECT * FROM reviews WHERE id = $1 AND channel_id = $2 FOR UPDATE', [id, myId()]);
      if (!row || await work(tx, row) === false) return false;
      await tx.run('UPDATE reviews SET changed_at = $1 WHERE id = $2', [iso(), id]);
      return true;
    });
    return did ? read(id) : null;
  }

  async function add(body: Body): Promise<FrameReview> {
    const name = named(body), channel = myChannel().id, video = await playable(body);
    const id = await store.transaction(async (tx) => {
      const { n } = (await tx.get<{ n: number }>('SELECT count(*)::int AS n FROM reviews WHERE channel_id = $1', [channel]))!;
      if (n >= MAX_REVIEWS) throw new InputError(`You have ${MAX_REVIEWS} reviews, the most there can be. Delete one first.`);
      const made = (await tx.get<{ id: number }>('INSERT INTO reviews (channel_id, name, made_at, changed_at) VALUES ($1, $2, $3, $3) RETURNING id', [channel, name, iso()]))!;
      await tx.run('INSERT INTO review_versions (review_id, number, video_id, made_at) VALUES ($1, 1, $2, $3)', [made.id, video, iso()]);
      return made.id;
    });
    return (await read(id))!;
  }

  const rename = (id: number, body: Body) => change(id, async (tx) => { await tx.run('UPDATE reviews SET name = $1 WHERE id = $2', [named(body), id]); });
  const remove = async (id: number) => await store.run('DELETE FROM reviews WHERE id = $1 AND channel_id = $2', [id, myId()]) > 0;

  async function addVersion(id: number, body: Body): Promise<FrameReview | null> {
    if (!await read(id)) return null; // before YouTube is asked
    const video = await playable(body);
    return change(id, async (tx) => {
      const { n, last } = (await tx.get<{ n: number; last: number }>('SELECT count(*)::int AS n, max(number) AS last FROM review_versions WHERE review_id = $1', [id]))!;
      if (n >= MAX_VERSIONS) throw new InputError(`A review can have ${MAX_VERSIONS} versions. Delete one first.`);
      await tx.run('INSERT INTO review_versions (review_id, number, video_id, made_at) VALUES ($1, $2, $3, $4)', [id, last + 1, video, iso()]);
    });
  }

  /** Its notes go with it. */
  const removeVersion = (id: number, version: number) => change(id, async (tx) => {
    const all = await tx.all<{ id: number }>('SELECT id FROM review_versions WHERE review_id = $1', [id]);
    if (!all.some((v) => v.id === version)) return false;
    if (all.length === 1) throw new InputError('This is the only version. Delete the review instead.');
    await tx.run('DELETE FROM review_versions WHERE id = $1', [version]);
  });

  /** Writes a note at a version of the review, which must be locked. `author` null: mine, and only mine may have a drawing. */
  async function write(tx: Queries, review: Row, body: Body, author: string | null): Promise<number> {
    const words = text(body, 'text', MAX_NOTE), { at, version } = body;
    if (!words) throw new InputError('Write what the note says.');
    if (typeof at !== 'number' || !(at >= 0 && at <= MAX_SECOND)) throw new InputError(`at must be a second of the video, from 0 to ${MAX_SECOND}`);
    if (!Number.isSafeInteger(version) || !await tx.get('SELECT 1 FROM review_versions WHERE id = $1 AND review_id = $2', [version as number, review.id])) throw new InputError('This version is gone. Load the page again.');
    const { n } = (await tx.get<{ n: number }>('SELECT count(*)::int AS n FROM review_notes n JOIN review_versions v ON v.id = n.version_id WHERE v.review_id = $1', [review.id]))!;
    if (n >= (author === null ? MAX_NOTES : MAX_VISITOR_NOTES)) throw new InputError(author === null ? `A review can have ${MAX_NOTES} notes. Delete some first.` : 'This review has no room for more notes.');
    const picture = author === null && body.picture !== undefined ? await drawing(tx, body.picture) : null;
    return (await tx.get<{ id: number }>('INSERT INTO review_notes (version_id, at_second, text, author, picture, made_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
      [version as number, Math.round(at * 10) / 10, words, author, picture, iso()]))!.id;
  }

  async function drawing(tx: Queries, raw: unknown): Promise<string> {
    const bytes = Buffer.from(typeof raw === 'string' ? raw : '', 'base64');
    if (bytes.subarray(0, 3).toString('hex') !== 'ffd8ff') throw new InputError('This picture could not be read.');
    if (bytes.length > MAX_NOTE_PICTURE) throw new InputError('This picture is too big.');
    const { length } = (await tx.get<{ length: number }>('SELECT coalesce(sum(length(n.picture)), 0)::int AS length FROM review_notes n JOIN review_versions v ON v.id = n.version_id JOIN reviews r ON r.id = v.review_id WHERE r.channel_id = $1', [myId()]))!;
    const data = bytes.toString('base64');
    if (length + data.length > MAX_STORED) throw new InputError('Your drawings fill the space there is for them. Delete reviews you no longer need, or write the note without a drawing.');
    return data;
  }

  const addNote = (id: number, body: Body) => change(id, async (tx, row) => { await write(tx, row, body, null); });

  const mine = (tx: Queries, id: number, note: number) => tx.get<{ author: string | null }>('SELECT n.author FROM review_notes n JOIN review_versions v ON v.id = n.version_id WHERE n.id = $1 AND v.review_id = $2', [note, id]);

  /** Marks a note as `done` or not, or changes the `text` of one of mine. */
  const changeNote = (id: number, note: number, body: Body) => change(id, async (tx) => {
    const found = await mine(tx, id, note);
    if (!found) return false;
    if (typeof body.done === 'boolean') return void await tx.run('UPDATE review_notes SET done = $1 WHERE id = $2', [body.done ? 1 : 0, note]);
    const words = text(body, 'text', MAX_NOTE);
    if (!words) throw new InputError('Write what the note says.');
    if (found.author !== null) throw new InputError('This is the note of somebody else: you can only mark it as done or delete it.');
    await tx.run('UPDATE review_notes SET text = $1 WHERE id = $2', [words, note]);
  });

  const removeNote = (id: number, note: number) => change(id, async (tx) => {
    if (!await mine(tx, id, note)) return false;
    await tx.run('DELETE FROM review_notes WHERE id = $1', [note]);
  });

  const jpeg = (row: { picture: string | null } | undefined): Picture | null => (row?.picture ? { type: 'image/jpeg', bytes: Buffer.from(row.picture, 'base64') } : null);
  const pictureOf = async (id: number, note: number) => jpeg(await store.get('SELECT n.picture FROM review_notes n JOIN review_versions v ON v.id = n.version_id JOIN reviews r ON r.id = v.review_id WHERE n.id = $1 AND r.id = $2 AND r.channel_id = $3', [note, id, myId()]));

  /** Makes the public link, or changes how long the one there is lasts: `days` from now, null until I switch it off. */
  const share = (id: number, body: Body) => change(id, async (tx, row) => {
    const { days } = body as { days: (typeof SHARE_DAYS)[number] };
    if (!SHARE_DAYS.includes(days)) throw new InputError('days must be 7, 30 or null');
    await tx.run('UPDATE reviews SET share_token = $1, share_until = $2 WHERE id = $3', [isOpen(row) ? row.share_token : randomToken(), days === null ? null : new Date(now().getTime() + days * DAY).toISOString(), id]);
  });
  /** The link shows nothing from now on, for good: sharing again makes another one. */
  const unshare = (id: number) => change(id, async (tx) => { await tx.run('UPDATE reviews SET share_token = NULL, share_until = NULL WHERE id = $1', [id]); });

  /** The review behind a public link. */
  async function behind(q: Queries, token: string, lock = ''): Promise<Row | null> {
    const row = await q.get<Row>('SELECT * FROM reviews WHERE share_token = $1' + lock, [token]);
    return row && isOpen(row) ? row : null;
  }

  /** For anybody with the link. Null: there is none, it was switched off, or its time is over. */
  async function shared(token: string): Promise<SharedReview | null> {
    const row = await behind(store, token);
    return row && { name: row.name, versions: (await versionsOf(row.id)).map(({ madeAt: _, ...v }) => v), notes: await notesOf(row.id) };
  }

  const sharedPicture = async (token: string, note: number) => {
    const row = await behind(store, token);
    return row && jpeg(await store.get('SELECT n.picture FROM review_notes n JOIN review_versions v ON v.id = n.version_id WHERE n.id = $1 AND v.review_id = $2', [note, row.id]));
  };

  /** A visitor writes a note: words and a name, nothing else. */
  const visitorNote = (token: string, body: Body): Promise<FrameNote | null> => store.transaction(async (tx) => {
    const row = await behind(tx, token, ' FOR UPDATE');
    if (!row) return null;
    const author = text(body, 'author', MAX_AUTHOR);
    if (!author) throw new InputError('Type your name, so the owner knows who wrote it.');
    const { n } = (await tx.get<{ n: number }>('SELECT count(*)::int AS n FROM review_notes n JOIN review_versions v ON v.id = n.version_id WHERE v.review_id = $1 AND n.author IS NOT NULL AND n.made_at > $2',
      [row.id, new Date(now().getTime() - BURST_MS).toISOString()]))!;
    if (n >= BURST) throw new TooManyNotesError('Many notes came in just now. Try again in a few minutes.');
    const id = await write(tx, row, body, author);
    await tx.run('UPDATE reviews SET changed_at = $1 WHERE id = $2', [iso(), row.id]);
    return (await tx.get<FrameNote>(`SELECT ${NOTE} FROM review_notes n WHERE n.id = $1`, [id]))!;
  });

  return { list, read, add, rename, remove, addVersion, removeVersion, addNote, changeNote, removeNote, pictureOf, share, unshare, shared, sharedPicture, visitorNote };
}
