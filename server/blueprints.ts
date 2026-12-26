import { myChannel, myId } from './accounts.ts';
import { fits, type AiJobs, type JobView, type Question } from './ai-jobs.ts';
import { SHAPES, type VideoType } from './ai-tools.ts';
import { CONTENT, PRIVATE_KINDS, type Content, type Kind, type Start } from './blueprint-text.ts';
import { InputError } from './channels.ts';
import type { Queries, Store } from './store.ts';

const SHOWN = 20, MAX_SHOWN = 10_000;
const MAX_EARLIER = 30; // titles for the AI

/** `about`: null 30 days later when others wrote it (DECISIONS #7). `content`: null until the AI has answered; `job` then tells how it is going, and is null when the question is gone. */
export type Blueprint = { id: number; kind: Kind; sourceId: string | null; about: string | null; type: VideoType; content: Content | null; version: number; madeAt: string; job: JobView | null };
type Row = { id: number; job_id: number; kind: Kind; source_id: string | null; about: string | null; type: VideoType; content: string | null; version: number; made_at: string };

/** The plans of my next videos: made by the AI on a click, then mine to edit. */
export function createBlueprints(deps: { store: Store; ai: AiJobs; now: () => Date }) {
  const { store, ai } = deps;

  /** A blueprint the AI was just asked for. Gives its ID. */
  const keep = async (jobId: number, b: { kind: Kind; sourceId: string | null; about: string; type: VideoType }) => (await store.get<{ id: number }>(
    'INSERT INTO blueprints (channel_id, job_id, kind, source_id, about, type, made_at) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
    [myChannel().id, jobId, b.kind, b.sourceId, b.about, b.type, deps.now().toISOString()]))!.id;

  /** Copies what the AI wrote into its blueprints, everybody's: the questions are deleted after 30 days. */
  async function settle() {
    const answered = await store.all<{ id: number; input: string; answer: string }>(
      "SELECT b.id, j.input, j.answer FROM blueprints b JOIN ai_jobs j ON j.id = b.job_id WHERE b.content IS NULL AND j.state = 'done'");
    for (const { id, input, answer } of answered) {
      const content = SHAPES.blueprint(JSON.parse(answer), (JSON.parse(input) as Question).data) as Content;
      await store.run('UPDATE blueprints SET content = $1, version = 1 WHERE id = $2 AND content IS NULL', [JSON.stringify(content), id]);
    }
  }

  async function views(rows: Row[]): Promise<Blueprint[]> {
    const jobs = await ai.several(rows.filter((r) => r.content === null).map((r) => r.job_id));
    return rows.map((r) => ({
      id: r.id, kind: r.kind, sourceId: r.source_id, about: r.about, type: r.type, content: r.content && JSON.parse(r.content), version: r.version, madeAt: r.made_at,
      job: r.content === null ? jobs.find((j) => j.id === r.job_id) ?? null : null,
    }));
  }

  /** My channel's blueprints, the newest first. `more`: there are older ones. */
  async function list(params: URLSearchParams): Promise<{ blueprints: Blueprint[]; more: boolean }> {
    const show = Number(params.get('show') ?? SHOWN);
    if (!Number.isInteger(show) || show < 1 || show > MAX_SHOWN) throw new InputError(`show must be a whole number from 1 to ${MAX_SHOWN}`);
    await settle();
    const rows = await store.all<Row>('SELECT * FROM blueprints WHERE channel_id = $1 ORDER BY id DESC LIMIT $2', [myId(), show + 1]);
    return { blueprints: await views(rows.slice(0, show)), more: rows.length > show };
  }

  /** One of my blueprints; null when I have none with this ID. */
  async function read(id: number): Promise<Blueprint | null> {
    await settle();
    const row = await store.get<Row>('SELECT * FROM blueprints WHERE id = $1 AND channel_id = $2', [id, myId()]);
    return row ? (await views([row]))[0] : null;
  }

  /** Saves my changes on top of the version the page has (`seen`); null when the blueprint is gone. */
  async function save(id: number, { content, seen }: Record<string, unknown>): Promise<Blueprint | null> {
    if (!fits(CONTENT, content)) throw new InputError('A part of this blueprint is too long, or missing.');
    if (!Number.isSafeInteger(seen)) throw new InputError('Send "seen": the version the page has.');
    const saved = await store.run('UPDATE blueprints SET content = $1, version = version + 1 WHERE id = $2 AND channel_id = $3 AND version = $4 AND content IS NOT NULL',
      [JSON.stringify(content), id, myId(), seen as number]);
    const now = await read(id);
    if (now && !saved) throw new InputError('This blueprint was changed in another window. Copy your text, then load the page again.');
    return now;
  }

  /** Deletes a blueprint with its question. False: I have no such blueprint. */
  const remove = (id: number) => store.transaction(async (tx) => {
    const gone = await tx.get<{ job_id: number }>('DELETE FROM blueprints WHERE id = $1 AND channel_id = $2 RETURNING job_id', [id, myId()]);
    if (gone) await tx.run('DELETE FROM ai_jobs WHERE id = $1', [gone.job_id]);
    return gone !== undefined;
  });

  /** My newest blueprint of each start, by `startKey`, without those the AI failed at. */
  async function byStart(): Promise<Map<string, number>> {
    const rows = await store.all<Pick<Row, 'id' | 'kind' | 'source_id' | 'about'>>(`SELECT b.id, b.kind, b.source_id, b.about FROM blueprints b LEFT JOIN ai_jobs j ON j.id = b.job_id
      WHERE b.channel_id = $1 AND (b.content IS NOT NULL OR j.state <> 'failed') ORDER BY b.id`, [myId()]);
    return new Map(rows.map((r) => [startKey({ kind: r.kind, id: r.source_id ?? undefined, text: r.about ?? undefined }), r.id]));
  }

  /** The one of this kind that still waits for the AI. */
  const waiting = async (kind: Kind) => (await store.get<{ id: number }>("SELECT b.id FROM blueprints b JOIN ai_jobs j ON j.id = b.job_id WHERE b.channel_id = $1 AND b.kind = $2 AND j.state IN ('waiting', 'working') ORDER BY b.id DESC LIMIT 1", [myId(), kind]))?.id;

  /** The titles I picked, for the AI to plan something else. */
  async function titles(): Promise<string[]> {
    await settle();
    const rows = await store.all<{ title: string }>("SELECT content::jsonb ->> 'title' AS title FROM blueprints WHERE channel_id = $1 AND content IS NOT NULL ORDER BY id DESC LIMIT $2", [myId(), MAX_EARLIER]);
    return rows.map((r) => r.title).filter(Boolean);
  }

  /** What only a channel's connection gave goes with it; what was made of it stays (`settle` first, or an answer nobody opened is lost). */
  async function forgetPrivate(tx: Queries, channelId: string) {
    const lent = `channel_id = $1 AND kind IN (${PRIVATE_KINDS.map((k) => `'${k}'`).join()})`;
    await tx.run(`DELETE FROM blueprints WHERE ${lent} AND content IS NULL`, [channelId]);
    await tx.run(`UPDATE blueprints SET about = NULL, source_id = NULL WHERE ${lent}`, [channelId]);
  }

  return { keep, settle, list, read, save, remove, byStart, waiting, titles, forgetPrivate };
}

/** The same for two starts that would give the same blueprint. */
export const startKey = ({ kind, id, text }: Start) => JSON.stringify([kind, id ?? text ?? null]);

export type Blueprints = ReturnType<typeof createBlueprints>;
