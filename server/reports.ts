import { connectedSql, me, myChannel, myId } from './accounts.ts';
import type { AiJobs, JobView, Question } from './ai-jobs.ts';
import { line, list, object, text } from './ai-tools.ts';
import { reason, type Telegram } from './alerts.ts';
import type { Analytics } from './analytics.ts';
import { InputError, type Channels } from './channels.ts';
import { day, type CoachLookups, type Wish } from './coach-lookups.ts';
import { checked, LIMITS, MODES, type Part } from './coach-rules.ts';
import { linksOf, MAX_REPORTS, MAX_SOURCES, nextRun, REPORT_RULES, REPORT_SOURCES, REPORT_TEXT, scheduleOf, spanOf, type Link, type ReportForm } from './report-rules.ts';
import type { Queries, Store } from './store.ts';

const CUT_OFF_MS = 10 * 60_000; // reading takes a minute at most: whoever started it is gone
const SHOWN = 20, MAX_SHOWN = 1_000;
const PREVIOUS = 4_000; // characters of the last report the AI gets
const MESSAGE = 3_800; // characters; Telegram takes 4,096

export type ReportPart = Part & { links: Link[] };
/** `left`: sentences our code took out because no source had their number. */
export type ReportAnswer = { parts: ReportPart[]; left: number };
export type ReportRun = {
  id: number; state: 'waiting' | 'done' | 'failed'; byHand: boolean; startedAt: string; finishedAt: string | null; answer: ReportAnswer | null; error: string | null;
  used: { n: number; title: string; page: string; ok: boolean }[]; /** Why Telegram didn't get it. */ notSent: string | null; /** The question, while it waits. */ job: JobView | null;
};
export type Report = ReportForm & { id: number; paused: boolean; /** null: it doesn't run again. */ nextAt: string | null; runs: ReportRun[]; /** Older results are there. */ more: boolean; /** Results with my Analytics that can't be shown without the connection. */ hidden: boolean };

type Row = { id: number; channel_id: string; name: string; prompt: string; sources: string; mode: ReportForm['mode']; schedule: string; ends_on: string | null; telegram: number; paused: number; next_at: string | null };
type RunRow = { id: number; report_id: number; job_id: number | null; state: ReportRun['state']; by_hand: number; used: string; answer: string | null; error: string | null; not_sent: string | null; private: number; started_at: string; finished_at: string | null };
type AiPart = Part & { about: string[] };

const SCHEMA = object({ parts: list(object({ kind: { type: 'string', enum: ['heading', 'text', 'point'] }, text: line(1_500), from: list({ type: 'integer' }, 0, 20), about: list({ type: 'string', maxLength: 40 }, 0, 20) }), 1, 30) });

/** Reports the AI writes on a schedule: our server reads the sources, asks once, and checks the answer as the coach's. */
export function createReports(deps: { store: Store; ai: AiJobs; lookups: CoachLookups; analytics: Analytics; channels: Pick<Channels, 'shown'>; telegram: Telegram; publicUrl: string; now: () => Date }) {
  const { store, ai, lookups } = deps;
  const iso = () => deps.now().toISOString();
  const wishFor = (name: string, days: number): Wish => ({ name, id: '', phrase: '', days: name === 'new-uploads' ? days : days <= 7 ? 7 : 28, type: 'any' });
  const find = (id: number) => store.get<Row>('SELECT * FROM reports WHERE id = $1 AND channel_id = $2', [id, myId()]);

  function formOf(body: Record<string, unknown>): ReportForm {
    const name = text(body, 'name', REPORT_TEXT.name), prompt = text(body, 'prompt', REPORT_TEXT.prompt), schedule = scheduleOf(body.schedule), mode = MODES.find((m) => m === body.mode);
    const { sources, endsOn = null, telegram } = body;
    if (!name) throw new InputError('Give the report a name.');
    if (!prompt) throw new InputError('Say what you want to read in the report.');
    if (!mode) throw new InputError(`mode must be ${MODES.join(' or ')}`);
    if (!schedule) throw new InputError('Pick how often the report runs: at most once an hour.');
    if (!Array.isArray(sources) || !sources.length || sources.length > MAX_SOURCES || !sources.every((s) => typeof s === 'string' && Object.hasOwn(REPORT_SOURCES, s))) throw new InputError(`Pick 1 to ${MAX_SOURCES} things the report reads.`);
    if (typeof telegram !== 'boolean') throw new InputError('telegram must be true or false');
    if (endsOn !== null && !(typeof endsOn === 'string' && /^\d{4}-\d\d-\d\d$/.test(endsOn) && new Date(endsOn + 'T00:00Z').toJSON()?.startsWith(endsOn))) throw new InputError('endsOn must be a day like 2026-12-31');
    if (endsOn && !nextRun(schedule, endsOn, deps.now())) throw new InputError('The end date is before the next run. Pick a later one.');
    return { name, prompt, sources: [...new Set(sources as string[])], mode, schedule, endsOn, telegram };
  }
  const values = (f: ReportForm) => [f.name, f.prompt, JSON.stringify(f.sources), f.mode, JSON.stringify(f.schedule), f.endsOn, f.telegram ? 1 : 0, nextRun(f.schedule, f.endsOn, deps.now())];

  async function add(body: Record<string, unknown>, madeBy: string | null): Promise<Report> {
    const form = formOf(body), channel = myChannel().id;
    const made = await store.get<{ id: number }>(`INSERT INTO reports (name, prompt, sources, mode, schedule, ends_on, telegram, next_at, channel_id, made_by, made_at)
      SELECT $1::text, $2::text, $3::text, $4::text, $5::text, $6::text, $7::int, $8::text, $9::text, $10::text, $11::text WHERE (SELECT count(*) FROM reports WHERE channel_id = $9::text) < $12::int RETURNING id`, [...values(form), channel, madeBy, iso(), MAX_REPORTS]);
    if (!made) throw new InputError(`You have ${MAX_REPORTS} reports, the most there can be. Delete one first.`);
    return (await read(made.id))!;
  }

  async function change(id: number, body: Record<string, unknown>): Promise<Report | null> {
    if (!await find(id)) return null;
    await store.run('UPDATE reports SET name = $1, prompt = $2, sources = $3, mode = $4, schedule = $5, ends_on = $6, telegram = $7, next_at = $8 WHERE id = $9 AND channel_id = $10', [...values(formOf(body)), id, myId()]);
    return read(id);
  }

  /** A paused report starts nothing; when it goes on, what it missed is not made up for. */
  async function pause(id: number, { paused }: Record<string, unknown>): Promise<Report | null> {
    if (typeof paused !== 'boolean') throw new InputError('paused must be true or false');
    const row = await find(id);
    if (!row) return null;
    await store.run('UPDATE reports SET paused = $1, next_at = $2 WHERE id = $3', [paused ? 1 : 0, nextRun(JSON.parse(row.schedule), row.ends_on, deps.now()), id]);
    return read(id);
  }

  /** Deletes a report with its results and its questions to the AI. */
  const remove = (id: number) => store.transaction(async (tx) => {
    await tx.run('DELETE FROM ai_jobs WHERE id IN (SELECT r.job_id FROM report_runs r JOIN reports p ON p.id = r.report_id WHERE p.id = $1 AND p.channel_id = $2)', [id, myId()]);
    return await tx.run('DELETE FROM reports WHERE id = $1 AND channel_id = $2', [id, myId()]) > 0;
  });

  /** Reads the sources and puts the question. False: the last one still waits, so there is no second. */
  async function start(report: Row, askedBy: string | null, byHand: boolean): Promise<boolean> {
    const run = await store.get<{ id: number }>('INSERT INTO report_runs (report_id, by_hand, started_at) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING id', [report.id, byHand ? 1 : 0, iso()]);
    if (!run) return false;
    try {
      const wishes = (JSON.parse(report.sources) as string[]).map((name) => wishFor(name, spanOf(JSON.parse(report.schedule))));
      const found = await Promise.all(wishes.map(async (wish) => ({ wish, ...await lookups.run(wish) })));
      const used = found.map((l, i) => ({ n: i + 1, title: l.title, page: lookups.page(l.wish), ok: l.ok }));
      await store.run('UPDATE report_runs SET used = $1 WHERE id = $2', [JSON.stringify(used), run.id]);
      if (!found.some((l) => l.ok)) throw new InputError(`Nothing could be read. ${(found[0].data as { notAvailable: string }).notAvailable}`);
      const { connected } = await deps.analytics.connection(); // without it nothing private goes along, so the question need not be
      const before = await store.get<RunRow>(`SELECT * FROM report_runs WHERE report_id = $1 AND state = 'done'${connected ? '' : ' AND private = 0'} ORDER BY id DESC LIMIT 1`, [report.id]);
      const isPrivate = connected && (before?.private === 1 || wishes.some(lookups.isMine)), shown = await deps.channels.shown();
      await store.run('UPDATE report_runs SET private = $1 WHERE id = $2', [isPrivate ? 1 : 0, run.id]);
      await ai.add('report', {
        instructions: REPORT_RULES, model: LIMITS[report.mode].model, schema: SCHEMA, ...(isPrivate ? { private: true as const } : {}),
        data: {
          name: report.name, wish: report.prompt, today: day(iso()), channel: shown && { id: shown.id, title: shown.title }, lookups: found.map((l, i) => ({ n: i + 1, what: l.title, data: l.data })),
          ...(before ? { previous: { day: day(before.started_at), report: plain(JSON.parse(before.answer!)).slice(0, PREVIOUS) } } : {}),
        },
      }, askedBy, async (job) => {
        // I deleted the report while it read its sources.
        if (!await store.run('UPDATE report_runs SET job_id = $1 WHERE id = $2', [job, run.id])) await store.run('DELETE FROM ai_jobs WHERE id = $1', [job]);
      });
    } catch (err) {
      if (!(err instanceof InputError)) console.error(err);
      await end(report, run.id, { state: 'failed', error: err instanceof InputError ? err.message : 'The report could not be started. It is tried again next time.' });
    }
    return true;
  }

  const plain = ({ parts }: ReportAnswer) => parts.map((p) => (p.kind === 'point' ? '• ' : '') + p.text).join('\n');

  /** Ends a run, once: whoever is first also sends it. */
  async function end(report: Row, run: number, to: { state: 'done' | 'failed'; answer?: ReportAnswer; error?: string }) {
    if (!await store.run("UPDATE report_runs SET state = $1, answer = $2, error = $3, finished_at = $4 WHERE id = $5 AND state = 'waiting'", [to.state, to.answer ? JSON.stringify(to.answer) : null, to.error ?? null, iso(), run])) return;
    if (!report.telegram) return;
    if (to.state === 'failed') {
      // Only the first failure Telegram got is news, until a report works again.
      const before = await store.get<{ state: string; not_sent: string | null }>("SELECT state, not_sent FROM report_runs WHERE report_id = $1 AND id < $2 AND state <> 'waiting' ORDER BY id DESC LIMIT 1", [report.id, run]);
      if (before?.state === 'failed' && before.not_sent === null) return;
    }
    await deps.telegram.send(await message(report, to)).catch((err) => store.run('UPDATE report_runs SET not_sent = $1 WHERE id = $2', [reason(err), run]));
  }

  async function message(report: Row, { answer, error }: { answer?: ReportAnswer; error?: string }): Promise<string> {
    const head = `${report.name}, for ${(await deps.channels.shown())?.title ?? 'your channel'}`, page = `${deps.publicUrl}/#/reports?report=${report.id}`;
    if (!answer) return `${head}\n\nThis report failed: ${error} It is tried again at its next time.\n\n${page}`;
    let out = head;
    for (const [i, p] of answer.parts.entries()) {
      const part = `${p.kind === 'point' ? '\n• ' : '\n\n'}${p.text}${p.links.map((l) => `\n${l.url}`).join('')}`;
      if (out.length + part.length > MESSAGE) return `${out}\n\n${answer.parts.length - i} more on the page: ${page}`;
      out += part;
    }
    return `${out}\n\nAll reports: ${page}`;
  }

  /** Takes over what the AI has answered about my channel's reports, and sends it. */
  async function settle() {
    const waiting = await store.all<RunRow & { job: string | null; job_state: string | null; input: string | null; said: string | null; job_error: string | null }>(`SELECT r.*, j.id AS job, j.state AS job_state, j.input, j.answer AS said, j.error AS job_error
      FROM report_runs r JOIN reports p ON p.id = r.report_id LEFT JOIN ai_jobs j ON j.id = r.job_id WHERE p.channel_id = $1 AND r.state = 'waiting' AND (j.id IS NULL OR j.state IN ('done', 'failed')) ORDER BY r.id`, [myId()]);
    for (const run of waiting) {
      if (run.job_id === null && run.started_at > new Date(deps.now().getTime() - CUT_OFF_MS).toISOString()) continue; // it reads its sources now
      const report = (await find(run.report_id))!, failed = (error: string) => end(report, run.id, { state: 'failed', error });
      if (run.job === null) await failed(run.job_id === null ? 'It was cut off while it read its sources.' : 'The question to the AI is gone.');
      else if (run.job_state === 'failed') await failed(run.job_error ?? 'The AI could not do this.');
      else {
        const data = (JSON.parse(run.input!) as Question).data as { name: string; wish: string; today: string; lookups: { what: string; data: unknown }[] }, sources = data.lookups.map((l) => l.data);
        // `checked` keeps each part's other fields.
        const { parts, left } = checked((JSON.parse(run.said!) as { parts: AiPart[] }).parts, data.lookups.map((l) => [l.what, l.data]), [data.wish, data.name, data.today]);
        await end(report, run.id, { state: 'done', answer: { left, parts: (parts as AiPart[]).map(({ about = [], ...p }) => ({ ...p, links: linksOf({ ...p, about }, sources) })) } });
      }
    }
  }

  /** The hourly job's part: starts what is due. The AI is the owner's own plan. What goes wrong stands in the report, and never fails the job. */
  async function runDue(): Promise<{ notes: string[] }> {
    await settle();
    if (!me().owner) return { notes: [] };
    for (const row of await store.all<Row>('SELECT * FROM reports WHERE channel_id = $1 AND paused = 0 AND next_at <= $2 ORDER BY next_at, id', [myId(), iso()])) {
      // The new time is the claim: a second job finds nothing due.
      if (await store.run('UPDATE reports SET next_at = $1 WHERE id = $2 AND next_at = $3 AND paused = 0', [nextRun(JSON.parse(row.schedule), row.ends_on, deps.now()), row.id, row.next_at])) await start(row, null, false);
    }
    return { notes: [] };
  }

  /** "Run now". Null: I have no such report. */
  async function runNow(id: number, askedBy: string | null): Promise<Report | null> {
    const row = await find(id);
    if (!row) return null;
    await settle();
    if (!await start(row, askedBy, true)) throw new InputError('This report is being written already. Wait until it is done.');
    return read(id);
  }

  /** The newest results of these reports, `show` of each and one more. */
  async function withRuns(rows: Row[], show: number): Promise<Report[]> {
    const runs = await store.all<RunRow>(`SELECT * FROM (SELECT r.*, row_number() OVER (PARTITION BY r.report_id ORDER BY r.id DESC) AS nth FROM report_runs r JOIN reports p ON p.id = r.report_id
      WHERE p.channel_id = $1 AND (r.private = 0 OR ${connectedSql('$2', '$1')})) x WHERE nth <= $3 ORDER BY id DESC`, [myId(), me().key, show + 1]);
    const hidden = new Set((await store.all<{ id: number }>(`SELECT DISTINCT r.report_id AS id FROM report_runs r JOIN reports p ON p.id = r.report_id WHERE p.channel_id = $1 AND r.private = 1 AND NOT ${connectedSql('$2', '$1')}`, [myId(), me().key])).map((r) => r.id));
    const jobs = await ai.several(runs.flatMap((r) => (r.state === 'waiting' && r.job_id !== null ? r.job_id : [])));
    return rows.map((r) => {
      const mine = runs.filter((x) => x.report_id === r.id);
      return {
        id: r.id, name: r.name, prompt: r.prompt, sources: JSON.parse(r.sources), mode: r.mode, schedule: JSON.parse(r.schedule), endsOn: r.ends_on, telegram: r.telegram === 1, paused: r.paused === 1, nextAt: r.next_at, more: mine.length > show, hidden: hidden.has(r.id),
        runs: mine.slice(0, show).map((x) => ({
          id: x.id, state: x.state, byHand: x.by_hand === 1, startedAt: x.started_at, finishedAt: x.finished_at, answer: x.answer && JSON.parse(x.answer), error: x.error, used: JSON.parse(x.used), notSent: x.not_sent, job: jobs.find((j) => j.id === x.job_id) ?? null,
        })),
      };
    });
  }

  /** My reports, each with its newest result. */
  async function all(): Promise<{ reports: Report[] }> {
    await settle();
    return { reports: await withRuns(await store.all<Row>('SELECT * FROM reports WHERE channel_id = $1 ORDER BY id DESC', [myId()]), 1) };
  }

  async function read(id: number, params = new URLSearchParams()): Promise<Report | null> {
    const show = Number(params.get('show') ?? SHOWN);
    if (!Number.isInteger(show) || show < 1 || show > MAX_SHOWN) throw new InputError(`show must be a whole number from 1 to ${MAX_SHOWN}`);
    await settle();
    const row = await find(id);
    return row ? (await withRuns([row], show))[0] : null;
  }

  /** Results with my Analytics in them go with the connection; the reports stay. */
  const forgetPrivate = (tx: Queries, channelId: string) => tx.run('DELETE FROM report_runs WHERE private = 1 AND report_id IN (SELECT id FROM reports WHERE channel_id = $1)', [channelId]);

  return { add, change, pause, remove, all, read, runNow, runDue, settle, forgetPrivate };
}

export type Reports = ReturnType<typeof createReports>;
