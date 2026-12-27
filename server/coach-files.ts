import { myChannel, myId } from './accounts.ts';
import { text } from './ai-tools.ts';
import { InputError } from './channels.ts';
import { MAX_FILE_BYTES, MAX_FILE_TEXT, MAX_FILES } from './coach-rules.ts';
import type { Queries, Store } from './store.ts';

const MAX_PICTURE = 1_500_000; // bytes of the small copy the browser makes
const MAX_STORED = 30_000_000; // characters of all files of a channel: the database is on a free plan with 500 MB
const ASK_TEXT = 200_000, ASK_PICTURES = 5; // of all files of a chat in one question to the AI, the newest first
const NAME = 200;
const GONE = 'This file is deleted: files are kept for 30 days. The owner can attach it again.';

/** `kept`: false after 30 days. `cut`: only its beginning was read. */
export type ChatFile = { id: number; name: string; kind: 'text' | 'picture'; cut: boolean; kept: boolean };
type Row = { id: number; turn_id: number | null; name: string; kind: 'text' | 'picture'; data: string | null; cut: number };
/** What the AI gets of one file. `picture`: which of the pictures that come with the question. */
export type FileData = { ok: boolean; data: { notAvailable: string } | { content: string; note?: string } | { picture: number } };

/** The files I attach to questions. The browser reads them: we only ever get their text, or a small copy of a picture. */
export function createCoachFiles({ store, now }: { store: Store; now: () => Date }) {
  const view = (r: Omit<Row, 'data' | 'turn_id'> & { kept: boolean }): ChatFile => ({ id: r.id, name: r.name, kind: r.kind, cut: r.cut === 1, kept: r.kept });

  /** Keeps a file for my next question. */
  async function add(body: Record<string, unknown>): Promise<ChatFile> {
    const name = text(body, 'name', NAME), { kind, size, cut } = body;
    if (!name) throw new InputError('The file needs a name.');
    if (typeof size !== 'number' || !(size >= 0)) throw new InputError('size must be the number of bytes of the file');
    if (size > MAX_FILE_BYTES) throw new InputError('A file may have 20 MB at most.');
    let data: string;
    if (kind === 'text') {
      if (typeof body.data !== 'string' || !body.data.trim()) throw new InputError('There is no text in this file.');
      if (body.data.length > MAX_FILE_TEXT) throw new InputError(`The text of a file may have ${MAX_FILE_TEXT} characters at most.`);
      data = body.data.replaceAll('\0', '');
    } else if (kind === 'picture') {
      const bytes = Buffer.from(typeof body.data === 'string' ? body.data : '', 'base64');
      if (bytes.subarray(0, 3).toString('hex') !== 'ffd8ff') throw new InputError('This picture could not be read.');
      if (bytes.length > MAX_PICTURE) throw new InputError('This picture is too big.');
      data = bytes.toString('base64');
    } else throw new InputError('kind must be text or picture');
    const { length } = (await store.get<{ length: number }>('SELECT coalesce(sum(length(data)), 0)::int AS length FROM chat_files WHERE channel_id = $1', [myId()]))!;
    if (length + data.length > MAX_STORED) throw new InputError('Your files of the last 30 days fill the space there is for them. Delete a chat with files you no longer need, then attach this one again.');
    return view((await store.get<Row & { kept: boolean }>('INSERT INTO chat_files (channel_id, name, kind, data, cut, made_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *, true AS kept',
      [myChannel().id, name, kind, data, cut === true ? 1 : 0, now().toISOString()]))!);
  }

  /** Takes back a file I have not asked with yet. */
  const remove = async (id: number) => await store.run('DELETE FROM chat_files WHERE id = $1 AND channel_id = $2 AND turn_id IS NULL', [id, myId()]) > 0;

  /** The IDs in `raw`, checked. */
  function given(raw: unknown): number[] {
    const ids = raw ?? [];
    if (!Array.isArray(ids) || !ids.every((id) => Number.isSafeInteger(id))) throw new InputError('files must be a list of IDs');
    if (ids.length > MAX_FILES) throw new InputError(`At most ${MAX_FILES} files with one question.`);
    return [...new Set<number>(ids)];
  }

  /** My question takes the files. */
  async function attach(tx: Queries, turn: number, ids: number[]) {
    for (const id of ids) {
      if (!await tx.run('UPDATE chat_files SET turn_id = $1 WHERE id = $2 AND channel_id = $3 AND turn_id IS NULL AND data IS NOT NULL', [turn, id, myId()])) throw new InputError('A file you attached is gone. Attach it again.');
    }
  }

  /** The files of a chat, by question. */
  async function ofChat(chat: number): Promise<Map<number, ChatFile[]>> {
    const rows = await store.all<Row & { kept: boolean }>(`SELECT f.id, f.turn_id, f.name, f.kind, f.cut, f.data IS NOT NULL AS kept FROM chat_files f JOIN chat_turns t ON t.id = f.turn_id
      WHERE t.chat_id = $1 AND f.channel_id = $2 ORDER BY f.id`, [chat, myId()]);
    return new Map([...Map.groupBy(rows, (r) => r.turn_id!)].map(([turn, files]) => [turn, files.map(view)]));
  }

  /** What the AI gets of these files, and the pictures that must come with the question. The last ones are the newest: they come first when there is too much. */
  async function read(ids: number[]): Promise<{ files: Map<number, FileData>; pictures: number[] }> {
    const files = new Map<number, FileData>(), pictures: number[] = [];
    let room = ASK_TEXT;
    for (const id of [...ids].sort((a, b) => b - a)) {
      const row = await store.get<Row>('SELECT * FROM chat_files WHERE id = $1 AND channel_id = $2', [id, myId()]);
      const no = (why: string) => files.set(id, { ok: false, data: { notAvailable: why } });
      if (!row?.data) no(GONE);
      else if (row.kind === 'picture') {
        if (pictures.length < ASK_PICTURES) files.set(id, { ok: true, data: { picture: pictures.push(id) } });
        else no('There are too many pictures in this chat to look at all of them. The owner can attach it again.');
      } else if (!room) no('There is too much text in the files of this chat to read all of it. The owner can attach it again in a new chat.');
      else {
        const content = row.data.slice(0, room);
        room -= content.length;
        files.set(id, { ok: true, data: { content, ...(row.cut || content.length < row.data.length ? { note: 'Only the beginning of this file: the rest was too long.' } : {}) } });
      }
    }
    return { files, pictures };
  }

  return { add, remove, given, attach, ofChat, read };
}

export type CoachFiles = ReturnType<typeof createCoachFiles>;
