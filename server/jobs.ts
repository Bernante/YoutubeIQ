import type { DatabaseSync } from 'node:sqlite';
import type { Alerts } from './alerts.ts';
import type { Analytics } from './analytics.ts';
import type { Backup } from './backup.ts';
import type { Channels } from './channels.ts';
import { pruneYouTubeData } from './store.ts';
import type { Tracker } from './tracker.ts';
import type { YouTube } from './youtube.ts';

export const JOB_NAMES = ['hourly', 'daily', 'backup'] as const;
export type JobName = (typeof JOB_NAMES)[number];

// The scheduler stops a run after 1 h (install-tasks.ps1 on the laptop, TimeoutStartSec in deploy/youtubeiq-job@.service
// on the server), so an older lock belongs to a killed or crashed run.
const STALE_LOCK_MS = 61 * 60_000;
const NOT_FINISHED = 'Run did not finish (stopped after 1 h, crashed, or the laptop shut down).';

export type JobResult = { status: 'ok' | 'error' | 'skipped'; units: number; detail: string | null };

export function createJobs(deps: { db: DatabaseSync; youtube: YouTube; channels: Channels; tracker: Tracker; alerts: Alerts; backup: Backup; analytics: Analytics; now: () => Date }) {
  const { db } = deps;
  const iso = () => deps.now().toISOString();

  async function runSteps(steps: [string, () => Promise<string[] | number> | void][]): Promise<string[]> {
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

  const work: Record<JobName, () => Promise<string[]>> = {
    async hourly() {
      // Each step runs even when an earlier one fails: with the quota used up, the warning matters most.
      return runSteps([
        ['', deps.tracker.pollUploads],
        ['View checks: ', deps.tracker.snapshotDue],
        ['Alerts: ', deps.alerts.sendOutlierAlerts],
        ['Quota warning: ', deps.alerts.sendQuotaWarning],
      ]);
    },
    async daily() {
      return runSteps([
        ['Channel stats: ', deps.channels.snapshotDaily],
        ['Cleanup: ', () => pruneYouTubeData(db, deps.now())],
        ['Reconnect reminder: ', deps.analytics.remindReconnect],
      ]);
    },
    backup: () => deps.backup.run(),
  };

  /** True when this run got the lock (stamped `at`). One statement, so two processes can't both get it. */
  function lock(name: JobName, at: string): boolean {
    const staleBefore = new Date(Date.parse(at) - STALE_LOCK_MS).toISOString();
    const { changes } = db.prepare(`
      INSERT INTO job_locks (name, acquired_at) VALUES (?, ?)
      ON CONFLICT (name) DO UPDATE SET acquired_at = excluded.acquired_at WHERE acquired_at < ?`).run(name, at, staleBefore);
    if (changes > 0) {
      // Earlier runs still marked running never finished; say so in the log.
      db.prepare(`UPDATE job_runs SET status = 'error', detail = ? WHERE name = ? AND status = 'running'`).run(NOT_FINISHED, name);
    }
    return changes > 0;
  }

  /** Runs a job unless the same job is already running; every run is logged in job_runs. */
  async function run(name: JobName): Promise<JobResult> {
    const startedAt = iso();
    if (!lock(name, startedAt)) {
      db.prepare(`INSERT INTO job_runs (name, started_at, finished_at, status, detail) VALUES (?, ?, ?, 'skipped', ?)`)
        .run(name, startedAt, startedAt, 'Another run of this job is still going.');
      return { status: 'skipped', units: 0, detail: 'Another run of this job is still going.' };
    }
    const id = db.prepare(`INSERT INTO job_runs (name, started_at, status) VALUES (?, ?, 'running')`).run(name, startedAt).lastInsertRowid;
    const unitsBefore = deps.youtube.unitsSpent();
    let result: JobResult;
    try {
      const errors = await work[name]();
      result = { status: errors.length ? 'error' : 'ok', units: 0, detail: errors.join('\n') || null };
    } catch (err) {
      result = { status: 'error', units: 0, detail: err instanceof Error ? err.message : String(err) };
    } finally {
      // Only our own lock: a later run may have taken it over if this one ran too long.
      db.prepare('DELETE FROM job_locks WHERE name = ? AND acquired_at = ?').run(name, startedAt);
    }
    result.units = deps.youtube.unitsSpent() - unitsBefore;
    db.prepare('UPDATE job_runs SET finished_at = ?, status = ?, units = ?, detail = ? WHERE id = ?')
      .run(iso(), result.status, result.units, result.detail, id);
    return result;
  }

  function recentRuns(limit = 50) {
    return db.prepare(`
      SELECT id, name, started_at AS startedAt, finished_at AS finishedAt, status, units, detail
      FROM job_runs ORDER BY id DESC LIMIT ?`).all(limit);
  }

  return { run, recentRuns };
}
