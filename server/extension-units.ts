import { InputError } from './channels.ts';
import { nextPacificMidnight, pacificDay } from './pacific.ts';
import { QuotaExceededError, type createQuotaLedger } from './quota.ts';
import { readSetting, writeSetting } from './settings.ts';
import type { Store } from './store.ts';
import { YouTubeError, type YouTube } from './youtube.ts';

/** YouTube units a day for all extensions together: what I get, and the most I can set. The site's own jobs need about 1,100 of the 10,000. */
const DEFAULT_UNITS = 2_000, MAX_UNITS = 5_000;
const LIMIT = 'extension_daily_units'; // settings table

/** YouTube searches a day for all extensions together, of the 100 there are for everything (searches.ts). */
const SEARCHES = 20;

/** Today's units for the extension. */
export type Units = { used: number; limit: number; resetsAt: string };
/** `limit`: today's units for the extension are used. `reserve`: the rest of YouTube's 10,000 is for the site itself. */
export type Paused = { why: 'limit' | 'reserve'; limit: number; resetsAt: string };
class PausedError extends Error {
  readonly paused: Paused;
  constructor(paused: Paused) {
    super('The extension pauses for today.');
    this.paused = paused;
  }
}

type Ledger = ReturnType<typeof createQuotaLedger>;

/**
 * The daily limit of YouTube units for the Chrome extension, because a key in a browser can be misused (DECISIONS #65). Whatever costs units for a
 * key must ask through this `youtube`.
 */
export function createExtensionUnits(deps: { store: Store; quota: Ledger; youtube: (quota: Pick<Ledger, 'charge'>) => YouTube; stopAt: number; now: () => Date }) {
  const { store } = deps;

  const limitNow = async () => (await readSetting<number>(store, LIMIT)) ?? DEFAULT_UNITS;
  async function units(): Promise<Units> {
    const row = await store.get<{ units: number }>('SELECT units FROM extension_units WHERE day = $1', [pacificDay(deps.now())]);
    return { used: row?.units ?? 0, limit: await limitNow(), resetsAt: nextPacificMidnight(deps.now()).toISOString() };
  }

  /** Every question to YouTube from here is taken from the extension's own units first. */
  const youtube = deps.youtube({
    async charge(n) {
      const limit = await limitNow();
      // One conditional statement, so many questions at once can't slip past the limit.
      const taken = await store.run(`INSERT INTO extension_units (day, units) SELECT $1, $2::int
        WHERE $2::int <= $3::int AND coalesce((SELECT units FROM quota_ledger WHERE day = $1), 0) + $2::int <= $4::int
        ON CONFLICT (day) DO UPDATE SET units = extension_units.units + excluded.units WHERE extension_units.units + excluded.units <= $3::int`, [pacificDay(deps.now()), n, limit, deps.stopAt]);
      if (!taken) {
        const { used, resetsAt } = await units();
        throw new PausedError({ why: used + n > limit ? 'limit' : 'reserve', limit, resetsAt });
      }
      await deps.quota.charge(n);
    },
  });

  /** What YouTube says, or nothing when it doesn't answer or the units are used: then we show what we have. */
  async function ifPossible(ask: () => Promise<void>): Promise<Paused | null> {
    try {
      await ask();
    } catch (err) {
      if (err instanceof PausedError) return err.paused;
      if (!(err instanceof YouTubeError || err instanceof QuotaExceededError)) throw err;
    }
    return null;
  }

  /** How many searches the extension has left today. */
  async function searchesLeft(): Promise<number> {
    const row = await store.get<{ searches: number }>('SELECT searches FROM extension_units WHERE day = $1', [pacificDay(deps.now())]);
    return SEARCHES - (row?.searches ?? 0);
  }

  /** Runs `ask`, which spends one of the extension's searches; given back when it fails, unless YouTube did search (`spent`). False: none is left. */
  async function search(ask: () => Promise<unknown>, spent: () => Promise<boolean>): Promise<boolean> {
    const day = pacificDay(deps.now());
    // One conditional statement, so two clicks at once can't both take the last one.
    const taken = await store.run(`INSERT INTO extension_units (day, units, searches) VALUES ($1, 0, 1)
      ON CONFLICT (day) DO UPDATE SET searches = extension_units.searches + 1 WHERE extension_units.searches + 1 <= ${SEARCHES}`, [day]);
    if (!taken) return false;
    try {
      await ask();
    } catch (err) {
      if (!await spent()) await store.run('UPDATE extension_units SET searches = searches - 1 WHERE day = $1 AND searches > 0', [day]);
      throw err;
    }
    return true;
  }

  return {
    units, youtube, ifPossible, searchesLeft, search,

    async setLimit({ units: wanted }: Record<string, unknown>) {
      if (!Number.isInteger(wanted) || (wanted as number) < 0 || (wanted as number) > MAX_UNITS) throw new InputError(`Type a whole number from 0 to ${MAX_UNITS.toLocaleString('en-US')}.`);
      await writeSetting(store, LIMIT, wanted);
      return units();
    },
  };
}
export type ExtensionUnits = ReturnType<typeof createExtensionUnits>;
