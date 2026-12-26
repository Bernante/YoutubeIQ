import { myChannel, myId } from './accounts.ts';
import type { AiJobs, JobView, Question } from './ai-jobs.ts';
import { SHAPES, type TitlesAnswer, type VideoType } from './ai-tools.ts';
import { InputError } from './channels.ts';
import type { Store } from './store.ts';

const SHOWN = 20, MAX_SHOWN = 10_000;

/** What a run was asked with. `remix`: the video it started from; its title is null 30 days later (DECISIONS #7). */
export type RunInput = { idea: string | null; phrase: string | null; type: VideoType; remix: { id: string; title: string | null } | null; channels: string[] };
/** `titles`: null until the AI has answered; `job` then tells how it is going. */
export type TitleRun = RunInput & { id: number; madeAt: string; titles: { title: string; why: string }[] | null; favourites: string[]; job: JobView | null };

type Row = { id: number; job_id: number; idea: string | null; remix_id: string | null; remix_title: string | null; type: VideoType; phrase: string | null; channels: string; made_at: string; titles: string | null; favourites: string };

/** The history of the Title Generator: every run of my channel, with my favourites. */
export function createTitleRuns(deps: { store: Store; ai: AiJobs; now: () => Date }) {
  const { store, ai } = deps;

  const keep = (jobId: number, { idea, phrase, type, remix, channels }: RunInput) => store.run(
    'INSERT INTO title_runs (channel_id, job_id, idea, remix_id, remix_title, type, phrase, channels, made_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
    [myChannel().id, jobId, idea, remix?.id ?? null, remix?.title ?? null, type, phrase, JSON.stringify(channels), deps.now().toISOString()]);

  /** Copies the titles of answered questions into their runs, everybody's: the questions are deleted after 30 days. */
  async function settle() {
    const answered = await store.all<{ id: number; input: string; answer: string }>(
      "SELECT r.id, j.input, j.answer FROM title_runs r JOIN ai_jobs j ON j.id = r.job_id WHERE r.titles IS NULL AND j.state = 'done'");
    for (const { id, input, answer } of answered) {
      const { titles } = SHAPES.titles(JSON.parse(answer), (JSON.parse(input) as Question).data) as TitlesAnswer;
      await store.run('UPDATE title_runs SET titles = $1 WHERE id = $2', [JSON.stringify(titles.map(({ title, why }) => ({ title, why }))), id]);
    }
  }

  /** My channel's runs, the newest first. `more`: there are older ones. */
  async function list(params: URLSearchParams): Promise<{ runs: TitleRun[]; more: boolean }> {
    const show = Number(params.get('show') ?? SHOWN);
    if (!Number.isInteger(show) || show < 1 || show > MAX_SHOWN) throw new InputError(`show must be a whole number from 1 to ${MAX_SHOWN}`);
    await settle();
    const rows = await store.all<Row>('SELECT * FROM title_runs WHERE channel_id = $1 ORDER BY id DESC LIMIT $2', [myId(), show + 1]);
    const shown = rows.slice(0, show), jobs = await ai.several(shown.filter((r) => r.titles === null).map((r) => r.job_id));
    return {
      runs: shown.map((r) => ({
        id: r.id, madeAt: r.made_at, idea: r.idea, phrase: r.phrase, type: r.type, remix: r.remix_id ? { id: r.remix_id, title: r.remix_title } : null,
        channels: JSON.parse(r.channels), titles: r.titles && JSON.parse(r.titles), favourites: JSON.parse(r.favourites),
        job: r.titles === null ? jobs.find((j) => j.id === r.job_id) ?? null : null,
      })),
      more: rows.length > show,
    };
  }

  /** Makes a title of one of my runs a favourite, or no longer one. In the database, so two clicks at once both count. False: I have no such title. */
  async function favour(id: number, { title, on }: Record<string, unknown>): Promise<boolean> {
    if (typeof title !== 'string' || typeof on !== 'boolean') throw new InputError('Send { "title": "<a title of the run>", "on": true or false }');
    return await store.run(`UPDATE title_runs SET favourites = ((favourites::jsonb - $1::text) || $2::text::jsonb)::text
      WHERE id = $3 AND channel_id = $4 AND titles::jsonb @> $5::text::jsonb`, [title, JSON.stringify(on ? [title] : []), id, myId(), JSON.stringify([{ title }])]) > 0;
  }

  return { keep, settle, list, favour };
}

export type TitleRuns = ReturnType<typeof createTitleRuns>;
