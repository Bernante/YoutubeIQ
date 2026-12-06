import type { DatabaseSync } from 'node:sqlite';
import type { Tracker } from './tracker.ts';
import type { YouTube } from './youtube.ts';

export const JOB_NAMES = ['hourly', 'daily'] as const;
export type JobName = (typeof JOB_NAMES)[number];

const STALE_LOCK_MS = 2 * 3_600_000; // a run that crashed without releasing its lock

export type JobResult = { status: 'ok' | 'error' | 'skipped'; units: number; detail: string | null };

export function createJobs(deps: { db: DatabaseSync; youtube: YouTube; tracker: Tracker; now: () => Date }) {
  const { db } = deps;
  const iso = () => deps.now().toISOString();

  const work: Record<JobName, () => Promise<string[]>> = {
    async hourly() {
      const errors = await deps.tracker.pollUploads();
      await deps.tracker.snapshotDue();
      return errors;
    },
    async daily() {
      return []; // filled in by ticket 04 (channel stats, 30-day cleanup)
    },
  };

  /** True when this run got the lock. One statement, so two processes can't both get it. */
  function lock(name: JobName): boolean {
    const staleBefore = new Date(deps.now().getTime() - STALE_LOCK_MS).toISOString();
    const { changes } = db.prepare(`
      INSERT INTO job_locks (name, acquired_at) VALUES (?, ?)
      ON CONFLICT (name) DO UPDATE SET acquired_at = excluded.acquired_at WHERE acquired_at < ?`).run(name, iso(), staleBefore);
    return changes > 0;
  }

  /** Runs a job unless the same job is already running; every run is logged in job_runs. */
  async function run(name: JobName): Promise<JobResult> {
    const startedAt = iso();
    if (!lock(name)) {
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
      db.prepare('DELETE FROM job_locks WHERE name = ?').run(name);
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
