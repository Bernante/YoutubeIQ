import type { DatabaseSync } from 'node:sqlite';
import { nextPacificMidnight, pacificDay } from './pacific.ts';

export const DAILY_LIMIT = 10_000;

export class QuotaExceededError extends Error {}

export function createQuotaLedger(db: DatabaseSync, now: () => Date) {
  const usedOn = db.prepare('SELECT units FROM quota_ledger WHERE day = ?');
  const add = db.prepare(`
    INSERT INTO quota_ledger (day, units) VALUES (?, ?)
    ON CONFLICT (day) DO UPDATE SET units = units + excluded.units
    WHERE units + excluded.units <= ?
  `);

  function status() {
    const t = now();
    const day = pacificDay(t);
    const row = usedOn.get(day) as { units: number } | undefined;
    return { used: row?.units ?? 0, limit: DAILY_LIMIT, day, resetsAt: nextPacificMidnight(t).toISOString() };
  }

  /** Records `units` for today. Call before sending the API request so the count never runs behind. */
  /** Throws QuotaExceededError (nothing recorded) when the call would take today past the limit. */
  function charge(units: number) {
    const t = now();
    // One conditional statement, so the server and job processes can't both slip past the limit.
    const { changes } = units <= DAILY_LIMIT ? add.run(pacificDay(t), units, DAILY_LIMIT) : { changes: 0 };
    if (changes === 0) {
      throw new QuotaExceededError(`YouTube quota used up for today; it resets at ${nextPacificMidnight(t).toISOString()}.`);
    }
  }

  return { status, charge };
}

export type QuotaLedger = ReturnType<typeof createQuotaLedger>;
