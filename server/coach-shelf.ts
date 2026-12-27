import { connectedSql, me, myChannel, myId } from './accounts.ts';
import { text } from './ai-tools.ts';
import { InputError } from './channels.ts';
import type { Answer } from './coach-rules.ts';
import type { ChatRow, Pick } from './coach.ts';
import { randomToken } from './sign-in-tools.ts';
import type { Queries, Store } from './store.ts';

const SHOWN = 30, MAX_SHOWN = 10_000, MAX_NAME = 80, MAX_SEARCH = 100;
export type Project = { id: number; name: string; chats: number };
/** A chat as everybody with its link sees it. `left`: how many of its questions are not shown. */
export type SharedChat = { title: string | null; sharedAt: string; turns: { question: string; picks: string[]; answer: Answer; askedAt: string }[]; left: number };

/** Whether an answer (`t`) may hold what only I should see: my Analytics, or something from a file I attached before it. */
export const PERSONAL = '(t.private = 1 OR EXISTS (SELECT 1 FROM chat_files f JOIN chat_turns o ON o.id = f.turn_id WHERE o.chat_id = t.chat_id AND o.id <= t.id))';
const ROW = 'c.id, c.title, c.used_at AS "usedAt", c.project_id AS "projectId", c.share_token IS NOT NULL AS shared';

/** Where my chats are kept: projects, search, names, and links that show one chat to others. */
export function createCoachShelf({ store, now, isConnected }: { store: Store; now: () => Date; isConnected: (q: Queries, channelId: string) => Promise<boolean> }) {
  /** My chats: those of a `project`, those in none (0), or all; with `q` those with these words in the name, a question or an answer. */
  async function chats(params: URLSearchParams): Promise<{ chats: ChatRow[]; more: boolean }> {
    const show = Number(params.get('show') ?? SHOWN), q = (params.get('q') ?? '').trim().toLowerCase(), project = params.get('project');
    if (!Number.isInteger(show) || show < 1 || show > MAX_SHOWN) throw new InputError(`show must be a whole number from 1 to ${MAX_SHOWN}`);
    if (q.length > MAX_SEARCH) throw new InputError(`Search for ${MAX_SEARCH} characters at most.`);
    if (project !== null && !/^\d{1,15}$/.test(project)) throw new InputError('project must be the ID of a project, or 0');
    // An answer with my Analytics is not found either while there is no connection.
    const found = `(position($5 in lower(c.title)) > 0 OR EXISTS (SELECT 1 FROM chat_turns t WHERE t.chat_id = c.id AND (position($5 in lower(t.question)) > 0
      OR (t.answer IS NOT NULL AND (t.private = 0 OR ${connectedSql('$4', '$1')}) AND EXISTS (SELECT 1 FROM jsonb_array_elements(t.answer::jsonb -> 'parts') p WHERE position($5 in lower(p ->> 'text')) > 0)))))`;
    const rows = await store.all<ChatRow>(`SELECT ${ROW} FROM chats c WHERE c.channel_id = $1 AND ($3::bigint IS NULL OR coalesce(c.project_id, 0) = $3::bigint) AND ($5 = '' OR ${found})
      ORDER BY c.used_at DESC, c.id DESC LIMIT $2`, [myId(), show + 1, project === null ? null : Number(project), me().key, q]);
    return { chats: rows.slice(0, show), more: rows.length > show };
  }

  const projects = async () => ({ projects: await store.all<Project>(`SELECT p.id, p.name, (SELECT count(*)::int FROM chats c WHERE c.project_id = p.id) AS chats
    FROM chat_projects p WHERE p.channel_id = $1 ORDER BY lower(p.name), p.id`, [myId()]) });

  function named(body: Record<string, unknown>, key: string): string {
    const name = text(body, key, MAX_NAME);
    if (!name) throw new InputError('Type a name.');
    return name;
  }

  const addProject = async (body: Record<string, unknown>) => (await store.get<Project>('INSERT INTO chat_projects (channel_id, name, made_at) VALUES ($1, $2, $3) RETURNING id, name, 0 AS chats',
    [myChannel().id, named(body, 'name'), now().toISOString()]))!;
  const renameProject = async (id: number, body: Record<string, unknown>) => await store.run('UPDATE chat_projects SET name = $1 WHERE id = $2 AND channel_id = $3', [named(body, 'name'), id, myId()]) > 0;
  /** Its chats stay, in no project. */
  const removeProject = async (id: number) => await store.run('DELETE FROM chat_projects WHERE id = $1 AND channel_id = $2', [id, myId()]) > 0;

  /** `project` of a request: one of mine, or null for none. */
  async function projectOf(value: unknown): Promise<number | null> {
    if (value === undefined || value === null) return null;
    if (!Number.isSafeInteger(value) || !await store.get('SELECT 1 FROM chat_projects WHERE id = $1 AND channel_id = $2', [value as number, myId()])) throw new InputError('This project is gone. Load the page again.');
    return value as number;
  }

  /** Gives a chat another name (`title`), or puts it in another `project` (null: in none). False: no such chat. */
  async function change(id: number, body: Record<string, unknown>): Promise<boolean> {
    if (body.title !== undefined) return await store.run('UPDATE chats SET title = $1, renamed = 1 WHERE id = $2 AND channel_id = $3', [named(body, 'title'), id, myId()]) > 0;
    if (body.project === undefined) throw new InputError('Send a title or a project.');
    return await store.run('UPDATE chats SET project_id = $1 WHERE id = $2 AND channel_id = $3', [await projectOf(body.project), id, myId()]) > 0;
  }

  /**
   * Makes the public link of a chat, or lets the one it has show what was asked since. Answers with my Analytics in them, or made
   * after I attached a file, need an answer of mine first: `private` true shows them too, false leaves them out.
   */
  const share = (id: number, body: Record<string, unknown>): Promise<boolean> => store.transaction(async (tx) => {
    if (!await tx.get('SELECT 1 FROM chats WHERE id = $1 AND channel_id = $2 FOR UPDATE', [id, myId()])) return false;
    const turns = await tx.all<{ state: string; personal: boolean }>(`SELECT state, ${PERSONAL} AS personal FROM chat_turns t WHERE chat_id = $1`, [id]);
    if (turns.some((t) => t.state === 'thinking' || t.state === 'asks')) throw new InputError('The coach still works on your last question. Share the chat when the answer is there.');
    if (!turns.some((t) => t.state === 'done')) throw new InputError('There is no answer in this chat to share.');
    if (typeof body.private !== 'boolean' && turns.some((t) => t.state === 'done' && t.personal)) throw new InputError('This chat holds answers from your private YouTube Analytics or your files. Say whether the link may show them: private must be true or false.');
    const all = body.private === true;
    await tx.run('UPDATE chats SET share_token = coalesce(share_token, $1), shared_at = $2, share_private = $3 WHERE id = $4', [randomToken(), now().toISOString(), all ? 1 : 0, id]);
    // An answer is marked, not a time: one that is asked again at the same moment loses its mark or never gets it.
    await tx.run(`UPDATE chat_turns t SET shown = CASE WHEN state = 'done' AND ($2 = 1 OR NOT ${PERSONAL}) THEN 1 ELSE 0 END WHERE chat_id = $1`, [id, all ? 1 : 0]);
    return true;
  });

  /** The link shows nothing from now on, for good: sharing again makes another one. */
  const unshare = async (id: number) => await store.run('UPDATE chats SET share_token = NULL, shared_at = NULL, share_private = 0 WHERE id = $1 AND channel_id = $2', [id, myId()]) > 0;

  /** The chat behind a public link, for anybody who has it. Null: there is none, or it was switched off. */
  async function shared(token: string): Promise<SharedChat | null> {
    const chat = await store.get<{ id: number; channel_id: string; title: string; renamed: number; shared_at: string }>('SELECT id, channel_id, title, renamed, shared_at FROM chats WHERE share_token = $1', [token]);
    if (!chat) return null;
    const turns = await store.all<{ question: string; picks: string; answer: string | null; private: number; shown: number; asked_at: string }>(
      "SELECT question, picks, answer, private, CASE WHEN state = 'done' THEN shown ELSE 0 END AS shown, asked_at FROM chat_turns WHERE chat_id = $1 ORDER BY id", [chat.id]);
    // Without a working connection nobody may see my Analytics, whatever I said when I shared it.
    const connected = turns.some((t) => t.shown && t.private) && await isConnected(store, chat.channel_id);
    const may = (t: (typeof turns)[number]) => t.shown === 1 && t.answer !== null && (t.private === 0 || connected), open = turns.filter(may);
    return {
      title: chat.renamed || (turns[0] && may(turns[0])) ? chat.title : null, // else the name is a question that is not shown
      sharedAt: chat.shared_at, left: turns.length - open.length,
      turns: open.map((t) => ({ question: t.question, picks: (JSON.parse(t.picks) as Pick[]).flatMap((p) => p.title ?? []), answer: JSON.parse(t.answer!), askedAt: t.asked_at })),
    };
  }

  return { chats, projects, addProject, renameProject, removeProject, projectOf, change, share, unshare, shared };
}

export type CoachShelf = ReturnType<typeof createCoachShelf>;
