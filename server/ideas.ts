import { me, myChannel, myId } from './accounts.ts';
import type { AiJobs, JobView, Question } from './ai-jobs.ts';
import { SHAPES, type VideoType } from './ai-tools.ts';
import { InputError } from './channels.ts';
import { predict, sameIdea, scoredOf, type IdeaDraft, type IdeasAnswer, type IdeasData, type Prediction, type Source } from './idea-rules.ts';
import { manilaDay } from './milestones.ts';
import type { Store } from './store.ts';
import type { Tracker } from './tracker.ts';

const STATES = ['new', 'saved', 'dismissed'] as const;
export type IdeaState = (typeof STATES)[number];
export type RunKind = 'daily' | 'own' | 'like';
const SHOWN = 50, MAX_SHOWN = 10_000;
const MAX_EARLIER = 50, MAX_JUDGED = 25; // titles for the AI; few enough that Groq can take the question too. `settle` looks at all of them

/** `similar`: the videos the prediction was made of; null after 30 days, or without a prediction. */
export type Idea = IdeaDraft & { id: number; prediction: Prediction | null; similar: { count: number; middle: number } | null; state: IdeaState; madeAt: string };
/** Ideas asked for at once. `about`: what I typed, or the idea I wanted more of. `ideas`: those I haven't decided about, of `found`. `job`: how it is going, until its answer is there. `earlier`: from before the newest daily ideas. */
export type IdeaRun = { found: number; earlier: boolean; id: number; kind: RunKind; about: string | null; madeAt: string; ideas: Idea[]; job: JobView | null };

type Row = Omit<Idea, 'sources' | 'similar' | 'madeAt'> & { run_id: number; sources: string; based_on: string | null; made_at: string };
type Run = { id: number; job_id: number; kind: RunKind; about: string | null; made_at: string; settled: number };

/** The ideas for my next videos: every run of my channel, and what I saved and dismissed. */
export function createIdeas(deps: { store: Store; ai: AiJobs; tracker: Tracker; now: () => Date }) {
  const { store, ai } = deps;
  const iso = () => deps.now().toISOString();
  const IDEAS = 'SELECT i.*, r.made_at FROM video_ideas i JOIN idea_runs r ON r.id = i.run_id WHERE i.channel_id = $1';
  const toIdea = (r: Row): Idea => ({
    id: r.id, title: r.title, angle: r.angle, why: r.why, phrase: r.phrase, type: r.type, sources: JSON.parse(r.sources) as Source[],
    prediction: r.prediction, similar: r.based_on && JSON.parse(r.based_on), state: r.state, madeAt: r.made_at,
  });

  const keep = (jobId: number, kind: RunKind, about: string | null, type: VideoType | null) => store.run('INSERT INTO idea_runs (channel_id, job_id, kind, about, type, made_at) VALUES ($1, $2, $3, $4, $5, $6)', [myChannel().id, jobId, kind, about, type, iso()]);

  /** Copies the ideas of my channel's answered questions into their runs, with a prediction by our own rule. */
  async function settle() {
    const answered = await store.all<{ id: number; input: string; answer: string }>(
      "SELECT r.id, j.input, j.answer FROM idea_runs r JOIN ai_jobs j ON j.id = r.job_id WHERE r.channel_id = $1 AND r.settled = 0 AND j.state = 'done' ORDER BY r.id", [myId()]);
    if (!answered.length) return;
    const counted = (await deps.tracker.videos()).map((v) => ({ id: v.id, title: v.title, type: v.isShort ? 'short' as const : 'long' as const, score: v.outlierScore }));
    for (const { id, input, answer } of answered) {
      const data = (JSON.parse(input) as Question).data as IdeasData, { ideas } = SHAPES.ideas(JSON.parse(answer), data) as IdeasAnswer;
      await store.transaction(async (tx) => {
        if (!await tx.run('UPDATE idea_runs SET settled = 1 WHERE id = $1 AND settled = 0', [id])) return; // another request was faster
        const had = await tx.all<{ title: string }>('SELECT title FROM video_ideas WHERE channel_id = $1', [myId()]); // also from a question answered meanwhile
        for (const idea of ideas.filter(({ title }) => !had.some((h) => sameIdea(h.title, title)))) {
          const found = predict(idea, [...counted, ...scoredOf(data.sources)]);
          await tx.run('INSERT INTO video_ideas (run_id, channel_id, title, angle, why, phrase, type, sources, prediction, based_on) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)',
            [id, myId(), idea.title, idea.angle, idea.why, idea.phrase, idea.type, JSON.stringify(idea.sources), found?.prediction ?? null, found && JSON.stringify(found.similar)]);
        }
      });
    }
  }

  /** My ideas in a state. `new`: by run, the newest first, with the runs that wait or failed; the others the latest decision first. */
  async function list(params: URLSearchParams): Promise<{ runs: IdeaRun[]; ideas: Idea[]; more: boolean; counts: Record<IdeaState, number>; askedToday: boolean }> {
    const state = STATES.find((s) => s === (params.get('state') ?? 'new')), show = Number(params.get('show') ?? SHOWN);
    if (!state) throw new InputError(`state must be one of ${STATES.join(', ')}`);
    if (!Number.isInteger(show) || show < 1 || show > MAX_SHOWN) throw new InputError(`show must be a whole number from 1 to ${MAX_SHOWN}`);
    await settle();
    const found = await store.all<{ state: IdeaState; n: number }>('SELECT state, count(*)::int AS n FROM video_ideas WHERE channel_id = $1 GROUP BY state', [myId()]);
    const counts = Object.fromEntries(STATES.map((s) => [s, found.find((f) => f.state === s)?.n ?? 0])) as Record<IdeaState, number>;
    const rest = { counts, askedToday: await askedToday() };
    if (state !== 'new') {
      const rows = await store.all<Row>(`${IDEAS} AND i.state = $2 ORDER BY i.state_at DESC, i.id DESC LIMIT $3`, [myId(), state, show + 1]);
      return { runs: [], ideas: rows.slice(0, show).map(toIdea), more: rows.length > show, ...rest };
    }
    const ideas = await store.all<Row>(`${IDEAS} AND i.state = 'new' ORDER BY i.id`, [myId()]);
    const runs = await store.all<Run>('SELECT * FROM idea_runs WHERE channel_id = $1 ORDER BY id DESC', [myId()]);
    const jobs = await ai.several(runs.filter((r) => !r.settled).map((r) => r.job_id));
    const total = new Map((await store.all<{ id: number; n: number }>('SELECT run_id AS id, count(*)::int AS n FROM video_ideas WHERE channel_id = $1 GROUP BY run_id', [myId()])).map((r) => [r.id, r.n]));
    const daily = runs.filter((r) => r.kind === 'daily'), latest = (daily.find((r) => r.settled) ?? daily[0])?.id ?? 0;
    return {
      runs: runs.map((r) => ({ settled: r.settled, id: r.id, kind: r.kind, about: r.about, madeAt: r.made_at, found: total.get(r.id) ?? 0, earlier: r.id < latest, ideas: ideas.filter((i) => i.run_id === r.id).map(toIdea), job: r.settled ? null : jobs.find((j) => j.id === r.job_id) ?? null }))
        // A question that went with the Google connection leaves nothing to show. Of the daily ones that failed only the last one is news.
        .filter((r) => r.settled || r.job).map(({ settled, ...r }) => r).filter((r) => r.ideas.length || (r.job && r.job.state !== 'failed') || (!r.earlier && (r.kind !== 'daily' || r.job?.state !== 'failed' || r.id === daily[0].id))),
      ideas: [], more: false, ...rest,
    };
  }

  /** The newest run about this whose question still waits, or that is today's and didn't fail: it isn't asked twice. */
  async function openRun(kind: RunKind, about: string | null, type: VideoType | null): Promise<JobView | null> {
    const run = await store.get<Run>('SELECT * FROM idea_runs WHERE channel_id = $1 AND kind = $2 AND about IS NOT DISTINCT FROM $3 AND type IS NOT DISTINCT FROM $4 ORDER BY id DESC LIMIT 1', [myId(), kind, about, type]);
    const job = run && await ai.look(run.job_id);
    if (!job || job.state === 'failed') return null;
    return job.state !== 'done' || (kind === 'daily' && manilaDay(run.made_at) === manilaDay(iso())) ? job : null;
  }
  const askedToday = async () => await openRun('daily', null, null) !== null;

  /** What the next question must know of my ideas so far. */
  async function known(): Promise<Pick<IdeasData, 'earlier' | 'dismissed' | 'saved'>> {
    await settle();
    const titles = async (state: IdeaState, max: number) => (await store.all<{ title: string }>('SELECT title FROM video_ideas WHERE channel_id = $1 AND state = $2 ORDER BY state_at DESC NULLS LAST, id DESC LIMIT $3', [myId(), state, max])).map((r) => r.title);
    return { earlier: await titles('new', MAX_EARLIER), dismissed: await titles('dismissed', MAX_JUDGED), saved: await titles('saved', MAX_JUDGED) };
  }

  async function find(id: number): Promise<Idea | undefined> {
    const row = await store.get<Row>(`${IDEAS} AND i.id = $2`, [myId(), id]);
    return row && toIdea(row);
  }

  /** Saves or dismisses one of my ideas, or takes that back. False: I have no such idea. */
  async function mark(id: number, { state }: Record<string, unknown>): Promise<boolean> {
    if (!STATES.some((s) => s === state)) throw new InputError(`Send { "state": "${STATES.join('", "')}" }`);
    return await store.run('UPDATE video_ideas SET state = $1, state_at = $2 WHERE id = $3 AND channel_id = $4', [state as IdeaState, state === 'new' ? null : iso(), id, myId()]) > 0;
  }

  /**
   * The daily job's part: one question for my channel, when somebody can answer it. The AI is the owner's own plan. What goes wrong
   * is a note in the job's log: ideas never fail the job. `ask`: the question itself (createAiTools).
   */
  async function nightly(ask: () => Promise<unknown>): Promise<{ notes: string[] }> {
    try {
      await settle();
      if (!me().owner || !await ai.isSetUp() || await askedToday()) return { notes: [] };
      await ask();
      return { notes: [] };
    } catch (err) {
      return { notes: [`Daily ideas: ${err instanceof Error ? err.message : String(err)}`] };
    }
  }

  return { keep, settle, list, openRun, known, find, mark, nightly };
}

export type Ideas = ReturnType<typeof createIdeas>;
