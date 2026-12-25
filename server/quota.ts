import { nextPacificMidnight, pacificDay } from './pacific.ts';
import type { Store } from './store.ts';

export const DAILY_LIMIT = 10_000;
/** YouTube's own daily limit for search.list, apart from the 10,000 units of the other endpoints (DECISIONS #31). */
export const SEARCH_LIMIT = 100;

export class QuotaExceededError extends Error {}

export function createQuotaLedger(store: Store, now: () => Date) {
  async function status() {
    const t = now();
    const day = pacificDay(t);
    const row = await store.get<{ units: number }>('SELECT units FROM quota_ledger WHERE day = $1', [day]);
    return { used: row?.units ?? 0, limit: DAILY_LIMIT, day, resetsAt: nextPacificMidnight(t).toISOString() };
  }

  /**
   * Records `units` for today. Call before sending the API request so the count never runs behind.
   * Throws QuotaExceededError (nothing recorded) when the call would take today past the limit.
   */
  async function charge(units: number) {
    const t = now();
    // One conditional statement, so the server and job processes can't both slip past the limit.
    const changes = units <= DAILY_LIMIT
      ? await store.run(`
          INSERT INTO quota_ledger (day, units) VALUES ($1, $2)
          ON CONFLICT (day) DO UPDATE SET units = quota_ledger.units + excluded.units
          WHERE quota_ledger.units + excluded.units <= $3`, [pacificDay(t), units, DAILY_LIMIT])
      : 0;
    if (changes === 0) {
      throw new QuotaExceededError(`YouTube quota used up for today; it resets at ${nextPacificMidnight(t).toISOString()}.`);
    }
  }

  return { status, charge };
}
