import { actAs, myId, type Account } from './accounts.ts';
import type { AiJobs } from './ai-jobs.ts';
import { reason, type Alerts, type Telegram } from './alerts.ts';
import type { Analytics } from './analytics.ts';
import type { Blueprints } from './blueprints.ts';
import type { ChannelAnalysis } from './channel-analysis.ts';
import type { CommentInsights } from './comment-insights.ts';
import type { Channels } from './channels.ts';
import type { FeedMaker } from './feed.ts';
import type { ForYou } from './for-you.ts';
import type { MostViewed } from './most-viewed.ts';
import type { Optimize } from './optimize.ts';
import type { Reports } from './reports.ts';
import type { Rising } from './rising.ts';
import type { Scripts } from './scripts.ts';
import { pruneYouTubeData, type Store } from './store.ts';
import type { TitleRuns } from './title-runs.ts';
import type { Tracker } from './tracker.ts';

export const JOB_NAMES = ['hourly', 'daily', 'for-you'] as const;
export type JobName = (typeof JOB_NAMES)[number];

const MINUTE = 60_000;
// Every scheduler stops a run after 40 minutes or sooner (vercel.json, .github/workflows/jobs.yml, install-tasks.ps1 on
// the laptop), so an older lock belongs to a killed or crashed run. Vercel's hourly starts can be 45 minutes apart.
const STALE_LOCK_MS = 41 * MINUTE;
const LATE_MS = 80 * MINUTE; // Vercel starts the hourly job up to 15 minutes late, so 75 minutes between two starts is normal
const MISSED_MS = 3 * 60 * MINUTE;
const MISSED_TOLD = 'hourly_missed_told'; // settings table
const FOR_YOU_STALE_MS = 10 * MINUTE; // "Run now" is cut off after 60 s on Vercel; the next run must not wait an hour
const MB = 1024 * 1024;
const FREE_PLAN_MB = 500; // Supabase's free database size
const SIZE_WARN_MB = FREE_PLAN_MB * 0.8;
/** Jobs whose failure needs no message here: For you's shows on the page that started it. (The nightly backup is a GitHub workflow with its own message.) */
const OWN_FAILURE_MESSAGE: ReadonlySet<JobName> = new Set(['for-you']);
const firstLine = (text: string | null) => (text ?? '').split('\n')[0];
const NOT_FINISHED = 'Run did not finish (stopped for taking too long, crashed, or the laptop shut down).';

export type JobResult = { status: 'ok' | 'error' | 'skipped'; units: number; detail: string | null };

export function createJobs(deps: { store: Store; unitsSpent: () => number; channels: Channels; everyChannel: () => Promise<Account[]>; tracker: Tracker; mostViewed: MostViewed; forYou: ForYou; rising: Rising; optimize: Optimize; ai: AiJobs; titleRuns: TitleRuns; scripts: Scripts; blueprints: Blueprints; analysis: Pick<ChannelAnalysis, 'settle'>; commentInsights: CommentInsights; dailyIdeas: () => Promise<{ notes: string[] }>; alerts: Alerts; analytics: Analytics; feed: FeedMaker; reports: Reports; telegram: Telegram; databaseBytes: () => Promise<number>; now: () => Date }) {
  const { store } = deps;
  const iso = () => deps.now().toISOString();

  async function runSteps(steps: [string, () => Promise<string[] | number | void> | void][]): Promise<string[]> {
    const errors: string[] = [];
    for (const [label, run] of steps) {
      try {
        const out = await run();
        if (Array.isArray(out)) errors.push(...out);
      } catch (err) {
        errors.push(label + (err instanceof Error ? err.message : String(err)));
      }
    }
    return errors;
  }

  /**
   * A step done for every connected channel, one after the other: one that fails doesn't stop the others. Its errors;
   * its notes go into `notes`. With several channels, each message says whose it is.
   */
  async function everyChannel(label: string, step: () => Promise<{ errors?: string[]; notes?: string[] }>, notes: string[] = []): Promise<string[]> {
    const all = await deps.everyChannel(), errors: string[] = [];
    for (const who of all) {
      const said = (text: string) => label + (all.length > 1 ? `${who.channel!.handle}: ` : '') + text;
      const out = await actAs(who, step).catch((err) => ({ errors: [reason(err)], notes: [] }));
      errors.push(...(out.errors ?? []).map(said));
      notes.push(...(out.notes ?? []).map(said));
    }
    return errors;
  }

  /** Each job's steps: `errors` fail the run; `notes` are warnings that leave it ok. */
  const work: Record<JobName, (askedBy: string | null) => Promise<{ errors: string[]; notes?: string[] }>> = {
    async hourly() {
      const notes: string[] = [];
      // Each step runs even when an earlier one fails: with the quota used up, the warning matters most.
      const errors = await runSteps([
        ['', () => deps.tracker.pollUploads()],
        ['View checks: ', deps.tracker.snapshotDue],
        ['Alerts: ', () => everyChannel('', async () => ({ errors: await deps.alerts.sendOutlierAlerts() }))],
        ['Most Viewed: ', deps.mostViewed.pullCharts],
        ['AI: ', deps.ai.helpOut], // before For you, which may wait for an answer
        ['For you: ', () => everyChannel('For you: ', () => oneForYou(async () => ({ errors: await deps.forYou.retry() })))],
        ['Quota warning: ', deps.alerts.sendQuotaWarning],
        ['Feed: ', () => everyChannel('', async () => ({ notes: await deps.feed.hourly() }), notes)], // late, so it holds up nothing
        ['Reports: ', () => everyChannel('Reports: ', deps.reports.runDue, notes)], // last: they read what the steps before brought
      ]);
      return { errors, notes };
    },
    async daily() {
      const notes: string[] = [];
      const errors = await runSteps([
        ['Channel stats: ', deps.channels.snapshotDaily],
        ['Comment insights: ', () => everyChannel('', async () => { await deps.commentInsights.settle(); return {}; })], // the question holds what viewers wrote
        ['Cleanup: ', async () => { await deps.titleRuns.settle(); await deps.scripts.settle(); await deps.blueprints.settle(); await deps.analysis.settle(); await pruneYouTubeData(store, deps.now()); }],
        ['Reconnect reminder: ', deps.analytics.remindReconnect],
        ['My videos: ', () => everyChannel('My videos: ', async () => { await deps.optimize.refreshDaily(); return {}; })],
        ['For you: ', () => everyChannel('For you: ', () => oneForYou(() => deps.forYou.run()), notes)],
        ['Rising: ', deps.rising.snapshot], // after For you, so today's new ideas are followed from today
        ['Feed: ', () => everyChannel('', async () => ({ notes: await deps.feed.daily() }), notes)], // after Rising, whose new counts it reads
        ['Daily ideas: ', () => everyChannel('', deps.dailyIdeas, notes)], // after For you and Rising, whose keywords they use
        ['Database size: ', async () => { notes.push(...await sizeWarning()); }],
      ]);
      return { errors, notes };
    },
    'for-you': (askedBy) => deps.forYou.run({ byHand: true, askedBy }), // "Run now" on the For you list
  };

  /** For you is made for one channel at a time, so each has its own lock. */
  const lockOf = (name: JobName) => (name === 'for-you' ? `${name}@${myId()}` : name);

  /** True when this run got the lock (stamped `at`). One statement, so two processes can't both get it. */
  async function lock(name: JobName, at: string): Promise<boolean> {
    const staleBefore = new Date(Date.parse(at) - (name === 'for-you' ? FOR_YOU_STALE_MS : STALE_LOCK_MS)).toISOString();
    const changes = await store.run(`
      INSERT INTO job_locks (name, acquired_at) VALUES ($1, $2)
      ON CONFLICT (name) DO UPDATE SET acquired_at = excluded.acquired_at WHERE job_locks.acquired_at < $3`, [lockOf(name), at, staleBefore]);
    if (changes > 0) {
      // Earlier runs still marked running never finished; say so in the log, and on Telegram unless the run before was cut off too.
      const before = await store.get<{ detail: string | null }>(`SELECT detail FROM job_runs WHERE name = $1 AND status NOT IN ('running', 'skipped') ORDER BY id DESC LIMIT 1`, [name]);
      const unfinished = await store.run(`UPDATE job_runs SET status = 'error', detail = $1 WHERE name = $2 AND status = 'running' AND started_at < $3`, [NOT_FINISHED, name, staleBefore]);
      if (unfinished > 0 && before?.detail !== NOT_FINISHED) await tell(`youtubeIQ: the ${name} job's last run did not finish (stopped for taking too long, or crashed).`);
    }
    return changes > 0;
  }

  /** Only our own lock: a later run may have taken it over if this one ran too long. */
  const unlock = (name: JobName, at: string) => store.run('DELETE FROM job_locks WHERE name = $1 AND acquired_at = $2', [lockOf(name), at]);

  /** For you's work inside the hourly and daily jobs, under "Run now"'s lock; nothing to do while another is going. */
  async function oneForYou<T extends object>(work: () => Promise<T>): Promise<T | Record<string, never>> {
    const at = iso();
    if (!(await lock('for-you', at))) return {};
    try { return await work(); } finally { await unlock('for-you', at); }
  }

  /** The daily job's note when the database nears the free plan's limit (a warning: the run still counts as ok). */
  async function sizeWarning(): Promise<string[]> {
    const mb = Math.round((await deps.databaseBytes()) / MB);
    return mb > SIZE_WARN_MB
      ? [`Database size: ${mb} MB of the free ${FREE_PLAN_MB} MB on Supabase. Old data is cleaned daily; if it keeps growing, track fewer channels.`]
      : [];
  }

  /** A Telegram message that never fails the job: a send that fails is only printed. True: it was sent. */
  const tell = (text: string) => deps.telegram.send(text).then(() => true, (err) => {
    console.error(`Telegram message not sent: ${reason(err)}`);
    return false;
  });

  /**
   * Online nobody watches the job log, so a failed run says so on Telegram, but only when it is news: the run before
   * worked, failed differently, or never finished. A used-up quota fails every hourly run until the daily reset.
   */
  async function reportFailure(name: JobName, id: number, detail: string | null) {
    if (OWN_FAILURE_MESSAGE.has(name)) return;
    try {
      const last = await store.get<{ status: string; detail: string | null }>(
        `SELECT status, detail FROM job_runs WHERE name = $1 AND id < $2 AND status <> 'skipped' ORDER BY id DESC LIMIT 1`, [name, id]);
      if (last?.status === 'error' && firstLine(last.detail) === firstLine(detail)) return;
      await tell(`youtubeIQ: the ${name} job failed. ${firstLine(detail)}`);
    } catch (err) {
      console.error(`Failure message not sent: ${reason(err)}`);
    }
  }

  /** Runs a job unless the same job is already running; every run is logged in job_runs. `askedBy`: who pressed Run now. */
  async function run(name: JobName, askedBy: string | null = null): Promise<JobResult> {
    const startedAt = iso();
    if (!(await lock(name, startedAt))) {
      await store.run(`INSERT INTO job_runs (name, started_at, finished_at, status, detail) VALUES ($1, $2, $2, 'skipped', $3)`,
        [name, startedAt, 'Another run of this job is still going.']);
      return { status: 'skipped', units: 0, detail: 'Another run of this job is still going.' };
    }
    const { id } = (await store.get<{ id: number }>(`INSERT INTO job_runs (name, started_at, status) VALUES ($1, $2, 'running') RETURNING id`,
      [name, startedAt]))!;
    const unitsBefore = deps.unitsSpent();
    let result: JobResult;
    try {
      const { errors, notes = [] } = await work[name](askedBy);
      result = { status: errors.length ? 'error' : 'ok', units: 0, detail: [...errors, ...notes].join('\n') || null };
    } catch (err) {
      result = { status: 'error', units: 0, detail: reason(err) };
    } finally {
      await unlock(name, startedAt);
    }
    result.units = deps.unitsSpent() - unitsBefore;
    await store.run('UPDATE job_runs SET finished_at = $1, status = $2, units = $3, detail = $4 WHERE id = $5',
      [iso(), result.status, result.units, result.detail, id]);
    if (result.status === 'error') await reportFailure(name, id, result.detail);
    return result;
  }

  /**
   * The hourly job, started online: every hour by Vercel, and by GitHub as a backup (`ifLate`), which only runs it when
   * Vercel's starts stay away. A start that finds 3 hours without a finished run says so on Telegram, once until the runs
   * are hourly again. Not for the laptop app, which is closed for hours every night.
   */
  async function startHourly({ ifLate = false } = {}): Promise<JobResult> {
    const last = await store.get<{ startedAt: string }>(`
      SELECT started_at AS "startedAt" FROM job_runs WHERE name = 'hourly' AND finished_at IS NOT NULL AND status <> 'skipped' ORDER BY id DESC LIMIT 1`);
    const gap = last ? deps.now().getTime() - Date.parse(last.startedAt) : null;
    if (gap !== null && gap < LATE_MS) {
      if (ifLate) return { status: 'skipped', units: 0, detail: 'Not needed: the hourly runs are on time.' };
      await store.run('DELETE FROM settings WHERE key = $1', [MISSED_TOLD]);
    }
    // The insert is the claim: of two starts at once, only one sends the message.
    if (gap !== null && gap >= MISSED_MS && await store.run('INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT DO NOTHING', [MISSED_TOLD, JSON.stringify(iso())])) {
      const sent = await tell(`youtubeIQ: no hourly run for ${Math.floor(gap / (60 * MINUTE))} hours (the last one started ${last!.startedAt.slice(0, 16).replace('T', ' ')} UTC). `
        + `${ifLate ? "GitHub's backup" : 'Vercel'} is starting one now; views per hour are rough for that time.`);
      if (!sent) await store.run('DELETE FROM settings WHERE key = $1', [MISSED_TOLD]); // the next late start tries again
    }
    return run('hourly');
  }

  /** Between two hourly runs: finished reports go out. What goes wrong here waits for the hourly run. */
  const settleReports = async () => { for (const problem of await everyChannel('Reports: ', async () => { await deps.reports.settle(); return {}; })) console.error(problem); };

  function recentRuns(limit = 50) {
    type Run = { id: number; name: string; startedAt: string; finishedAt: string | null; status: string; units: number; detail: string | null };
    return store.all<Run>(`
      SELECT id, name, started_at AS "startedAt", finished_at AS "finishedAt", status, units, detail
      FROM job_runs ORDER BY id DESC LIMIT $1`, [limit]);
  }

  return { run, startHourly, settleReports, recentRuns };
}
