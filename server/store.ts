import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { PGlite, type PGliteInterface } from '@electric-sql/pglite';
import postgres from 'postgres';
import { LENT_KINDS } from './blueprint-text.ts';
import { pacificDay } from './pacific.ts';

/** Values a statement takes. Placeholders are Postgres-style `$1, $2, ...` for every engine. */
export type Params = (string | number | null)[];

/** Database calls that each wait for their answer. */
export type Queries = {
  /** Runs a statement; resolves to the number of rows it changed. */
  run(sql: string, params?: Params): Promise<number>;
  get<T = Record<string, unknown>>(sql: string, params?: Params): Promise<T | undefined>;
  all<T = Record<string, unknown>>(sql: string, params?: Params): Promise<T[]>;
  /** Runs one or more statements without values (migrations). */
  exec(sql: string): Promise<void>;
};

export type Store = Queries & {
  /** Commits when `work` resolves, rolls back when it throws. Use only `tx` inside it. */
  transaction<T>(work: (tx: Queries) => Promise<T>): Promise<T>;
  close(): Promise<void>;
};

/** `queries` for one transaction: they refuse to run once it has ended, instead of running outside any transaction. */
function transactionQueries(queries: Queries, isOpen: () => boolean): Queries {
  const check = () => { if (!isOpen()) throw new Error('This transaction has ended; use the store.'); };
  return {
    run: async (sql, params) => (check(), queries.run(sql, params)),
    get: async (sql, params) => (check(), queries.get(sql, params)),
    all: async (sql, params) => (check(), queries.all(sql, params)),
    exec: async (sql) => (check(), queries.exec(sql)),
  };
}

/** The waiting-style store on one PGlite database. Only the store holds it, so nothing runs outside its lock. */
export function createStore(pg: PGliteInterface): Store {
  const queries: Queries = {
    run: async (sql, params = []) => (await pg.query(sql, params)).affectedRows ?? 0,
    get: async <T>(sql: string, params: Params = []) => (await pg.query<T>(sql, params)).rows[0],
    all: async <T>(sql: string, params: Params = []) => (await pg.query<T>(sql, params)).rows,
    exec: async (sql) => { await pg.exec(sql); },
  };
  // One connection: a transaction holds this lock so other callers' statements wait instead of joining it.
  let lock: Promise<unknown> = Promise.resolve();
  // Marks code running inside a transaction: there, the store itself would wait on that transaction forever.
  const inTransaction = new AsyncLocalStorage<true>();
  const waitTurn = <T>(call: () => Promise<T>): Promise<T> => inTransaction.getStore()
    ? Promise.reject(new Error('Inside a transaction, use tx, not the store.'))
    : lock.then(call);
  return {
    run: (sql, params) => waitTurn(() => queries.run(sql, params)),
    get: (sql, params) => waitTurn(() => queries.get(sql, params)),
    all: (sql, params) => waitTurn(() => queries.all(sql, params)),
    exec: (sql) => waitTurn(() => queries.exec(sql)),
    transaction<T>(work: (tx: Queries) => Promise<T>) {
      const done = waitTurn(async () => {
        let open = true;
        const tx = transactionQueries(queries, () => open);
        await pg.exec('BEGIN');
        try {
          const result = await inTransaction.run(true, () => work(tx));
          await pg.exec('COMMIT');
          return result;
        } catch (err) {
          // Postgres only warns when no transaction is open, so this never hides the real error.
          await pg.exec('ROLLBACK');
          throw err;
        } finally {
          open = false;
        }
      });
      lock = done.catch(() => {});
      return done;
    },
    close: () => pg.close(),
  };
}

const MIGRATIONS = new URL('migrations/', import.meta.url);

/** Applies the numbered migrations in server/migrations not yet applied, in order. Returns the ones it applied. */
export async function migrate(store: Store): Promise<string[]> {
  await store.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  const applied: string[] = [];
  for (const name of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
    const fresh = await store.transaction(async (tx) => {
      // Claimed first: a second migrator waits on this row, then finds it taken and skips.
      if (!await tx.run('INSERT INTO schema_migrations (name, applied_at) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [name, new Date().toISOString()])) return false;
      await tx.exec(readFileSync(new URL(name, MIGRATIONS), 'utf8'));
      return true;
    });
    if (fresh) applied.push(name);
  }
  return applied;
}

// Tests open many in-memory databases: cloning one already migrated takes ~0.3 s, a fresh one ~2 s plus migrations.
let template: Promise<PGliteInterface> | undefined;
async function migratedTemplate(): Promise<PGliteInterface> {
  const pg = new PGlite();
  await migrate(createStore(pg));
  return pg;
}

/** A fresh in-memory database with every migration applied (tests). */
export function migratedDatabase(): Promise<PGliteInterface> {
  return (template ??= migratedTemplate()).then((t) => t.clone());
}

/** The database folder is open in another program (the server, or a scheduled job). */
export class DatabaseBusyError extends Error {}

/**
 * PGlite opens a folder in one program at a time; two would corrupt it. A `<folder>.lock` file holds the owner's
 * process id. shortcut: a crashed owner's id reused by a new process blocks the folder; delete the .lock file then.
 */
function lockFolder(dataDir: string): () => void {
  const file = dataDir + '.lock';
  mkdirSync(dirname(file), { recursive: true });
  for (let attempt = 0; ; attempt++) {
    try {
      writeFileSync(file, String(process.pid), { flag: 'wx' });
      return () => unlinkSync(file);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST' || attempt > 0) throw err;
    }
    const owner = Number(readFileSync(file, 'utf8'));
    // An empty file: the owner is between creating it and writing its id.
    if (!owner) throw new DatabaseBusyError(`The database in ${dataDir} is open in another program.`);
    try {
      process.kill(owner, 0); // throws when no such process: the owner crashed and left the file
      throw new DatabaseBusyError(`The database in ${dataDir} is open in another youtubeIQ program (process ${owner}).`);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'EPERM') throw new DatabaseBusyError(`The database in ${dataDir} is open in another program.`);
      if ((err as NodeJS.ErrnoException).code !== 'ESRCH') throw err;
    }
    unlinkSync(file);
  }
}

/** Failures to connect that a wrong DATABASE_URL causes: no such host, no answer, wrong password or database name. */
const CANNOT_CONNECT = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT', 'CONNECT_TIMEOUT', '28P01', '28000', '3D000']);

/**
 * The store on a Postgres server (Supabase). The URL is Supabase's pooler in transaction mode, which can't keep
 * prepared statements. One connection, like PGlite: a transaction holds it, so other callers wait for it to end.
 * Unlike PGlite it does not migrate on open: `npm run migrate` does, before a deploy goes live.
 */
export function openPostgresStore(url: string): Store {
  const sql = postgres(url, {
    prepare: false,
    max: 1,
    idle_timeout: 20, // seconds: a long-running laptop server gives the pooler its connection back between requests
    connect_timeout: 10,
    onnotice: () => {},
    // BIGINT (counts, ids) as plain numbers, as PGlite gives them. Safe: YouTube counts stay far below 2^53.
    types: { bigint: { to: 20, from: [20], serialize: String, parse: Number } }, // to/serialize: required by the type, unused
  });
  const reach = async <T>(call: () => Promise<T>): Promise<T> => {
    try {
      return await call();
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (!code || !CANNOT_CONNECT.has(code)) throw err;
      throw new Error(`Could not connect to the database in DATABASE_URL (${(err as Error).message}). Check the address and password in DATABASE_URL.`, { cause: err });
    }
  };
  const queriesOn = (s: postgres.Sql | postgres.TransactionSql, inTurn = turns()): Queries => ({
    run: (text, params = []) => inTurn(async () => (await s.unsafe(text, params)).count),
    get: <T>(text: string, params: Params = []) => inTurn(async () => (await s.unsafe(text, params))[0] as T | undefined),
    all: <T>(text: string, params: Params = []) => inTurn(async () => [...await s.unsafe(text, params)] as T[]),
    exec: (text) => inTurn(async () => { await s.unsafe(text).simple(); }),
  });
  const inTurn = turns(); // shared with transactions: they use the same connection
  const queries = queriesOn(sql, inTurn);
  const inTransaction = new AsyncLocalStorage<true>();
  const outside = <T>(call: () => Promise<T>): Promise<T> => inTransaction.getStore()
    ? Promise.reject(new Error('Inside a transaction, use tx, not the store.'))
    : reach(call);
  return {
    run: (text, params) => outside(() => queries.run(text, params)),
    get: (text, params) => outside(() => queries.get(text, params)),
    all: (text, params) => outside(() => queries.all(text, params)),
    exec: (text) => outside(() => queries.exec(text)),
    transaction: <T>(work: (tx: Queries) => Promise<T>) => outside(async () => {
      let open = true;
      try {
        return await inTurn(() => sql.begin(async (s) => {
          const tx = transactionQueries(queriesOn(s), () => open);
          return inTransaction.run(true, () => work(tx));
        })) as T;
      } finally {
        open = false;
      }
    }),
    close: () => sql.end({ timeout: 5 }),
  };
}

/**
 * Runs calls one after the other. Supabase's pooler (transaction mode) never answers the later ones of queries sent back
 * to back (reproduced 2026-12-20), and the library's own switch for it (max_pipeline: 0) breaks transactions.
 */
function turns() {
  let last: Promise<unknown> = Promise.resolve();
  return <T>(call: () => Promise<T>): Promise<T> => {
    const mine = last.then(call);
    last = mine.catch(() => {}); // a failed call must not stop the next
    return mine;
  };
}

/**
 * Opens the store: the Postgres server in `databaseUrl` when given (Supabase), else a PGlite folder (the laptop), else
 * a fresh in-memory database (tests).
 */
export function openStore(dataDir?: string, databaseUrl?: string): Store {
  if (databaseUrl) return openPostgresStore(databaseUrl);
  // Opened on first use, so createApp stays synchronous and a settings error leaves no database open.
  let pg: Promise<PGliteInterface> | undefined;
  let unlock: (() => void) | undefined;
  let ready: Promise<Store> | undefined;
  const connect = () => {
    if (!dataDir) return migratedDatabase();
    unlock = lockFolder(dataDir);
    return Promise.resolve(new PGlite(dataDir));
  };
  // Not kept when opening fails (folder busy), so the next call tries again.
  const open = () => ready ??= Promise.resolve().then(() => pg = connect())
    .then(async (db) => {
      const store = createStore(db);
      await migrate(store);
      return store;
    })
    .catch(async (err) => {
      const db = pg;
      pg = ready = undefined;
      await db?.then((d) => d.close()).catch(() => {}); // the open's own error is the one worth reporting
      unlock?.();
      unlock = undefined;
      throw err;
    });
  const after = <T>(call: (s: Store) => Promise<T>) => open().then(call);
  return {
    run: (sql, params) => after((s) => s.run(sql, params)),
    get: <T>(sql: string, params?: Params) => after((s) => s.get<T>(sql, params)),
    all: <T>(sql: string, params?: Params) => after((s) => s.all<T>(sql, params)),
    exec: (sql) => after((s) => s.exec(sql)),
    transaction: (work) => after((s) => s.transaction(work)),
    close: async () => {
      const db = pg;
      pg = ready = undefined; // closing twice is harmless; using it again opens it again
      try {
        if (db) await (await db).close();
      } finally {
        unlock?.();
        unlock = undefined;
      }
    },
  };
}

/** The database's size in bytes (the figure Supabase's free 500 MB counts). */
export async function databaseBytes(store: Store): Promise<number> {
  const row = await store.get<{ bytes: number }>('SELECT pg_database_size(current_database()) AS bytes');
  return Number(row?.bytes ?? 0);
}

/** SQL: what is left of a question to the coach without its answer, its lookups and the titles picked for it. */
export const FORGOTTEN = `state = 'gone', job_id = NULL, lookups = '[]', wants = '[]', proposals = '{"list":[],"leftOut":[]}', answer = NULL, error = NULL, private = 0, busy_at = NULL,
  picks = coalesce((SELECT jsonb_agg(p || '{"title":null}' ORDER BY n) FROM jsonb_array_elements(picks::jsonb) WITH ORDINALITY AS x(p, n)), '[]')::text`;

/** Prune fetched stats and the alert log. Keep the IDs needed to avoid notifying twice. */
export function pruneYouTubeData(store: Store, now: Date) {
  const cutoff = new Date(now.getTime() - 30 * 86_400_000).toISOString();
  return store.transaction(async (tx) => {
    await tx.run('INSERT INTO alert_history (channel_id, video_id) SELECT channel_id, video_id FROM alerts WHERE at < $1 ON CONFLICT DO NOTHING', [cutoff]);
    await tx.run('DELETE FROM alerts WHERE at < $1', [cutoff]);
    await tx.run('DELETE FROM keyword_cache WHERE fetched_at < $1', [cutoff]);
    await tx.run("DELETE FROM keyword_cache WHERE starts_with(cache_key, 'badge') AND fetched_at < $1", [new Date(now.getTime() - 86_400_000).toISOString()]); // one for every video card I pass
    await tx.run('DELETE FROM ai_jobs WHERE created_at < $1', [cutoff]); // titles and comments are YouTube data
    await tx.run("DELETE FROM ai_jobs WHERE kind = 'comment-replies' AND finished_at < $1", [new Date(now.getTime() - 86_400_000).toISOString()]); // what viewers wrote isn't kept (DECISIONS #59)
    // The titles made for me stay (createTitleRuns.settle keeps them first); a run without any has lost its question now.
    await tx.run('UPDATE title_runs SET remix_title = NULL WHERE made_at < $1 AND remix_title IS NOT NULL', [cutoff]);
    await tx.run('DELETE FROM title_runs WHERE made_at < $1 AND titles IS NULL', [cutoff]);
    // The same for scripts (createScripts.settle).
    await tx.run('UPDATE scripts SET reference_title = NULL WHERE made_at < $1 AND reference_title IS NOT NULL', [cutoff]);
    await tx.run('DELETE FROM scripts s WHERE made_at < $1 AND NOT EXISTS (SELECT 1 FROM script_versions v WHERE v.script_id = s.id)', [cutoff]);
    // Ideas (createIdeas): those I decided about stay, without the titles and scores of the videos they came from.
    const old = 'SELECT id FROM idea_runs WHERE made_at < $1';
    await tx.run(`DELETE FROM video_ideas WHERE state = 'new' AND run_id IN (${old})`, [cutoff]);
    await tx.run(`UPDATE video_ideas SET based_on = NULL, sources = (SELECT jsonb_agg(CASE WHEN x ? 'id' THEN x || '{"title":null,"times":null}' ELSE x END ORDER BY n)
      FROM jsonb_array_elements(sources::jsonb) WITH ORDINALITY AS s(x, n))::text WHERE run_id IN (${old}) AND (based_on IS NOT NULL OR sources ~ '"(title|times)": ?[^n ]')`, [cutoff]);
    await tx.run('DELETE FROM idea_runs r WHERE made_at < $1 AND NOT EXISTS (SELECT 1 FROM video_ideas i WHERE i.run_id = r.id)', [cutoff]);
    // Blueprints (createBlueprints.settle) stay, without the titles, comments and search terms they were made from.
    await tx.run(`UPDATE blueprints SET about = NULL WHERE made_at < $1 AND about IS NOT NULL AND kind IN (${LENT_KINDS.map((k) => `'${k}'`).join()})`, [cutoff]);
    await tx.run('DELETE FROM blueprints WHERE made_at < $1 AND content IS NULL', [cutoff]);
    // The channel analysis (createChannelAnalysis.settle) stays in words, without the numbers behind it.
    await tx.run('UPDATE channel_lines SET basis = NULL WHERE made_at < $1 AND basis IS NOT NULL', [cutoff]);
    await tx.run('DELETE FROM channel_analyses WHERE made_at < $1 AND settled = 0', [cutoff]);
    // Of a chat with the coach my questions stay; the answers and what was looked up hold YouTube's numbers.
    await tx.run(`UPDATE chat_turns SET ${FORGOTTEN} WHERE asked_at < $1 AND state <> 'gone'`, [cutoff]);
    // My files: of one I asked with only the name stays; one I never asked with goes the next day.
    await tx.run('UPDATE chat_files SET data = NULL WHERE made_at < $1 AND data IS NOT NULL', [cutoff]);
    await tx.run(`DELETE FROM ai_jobs WHERE picture LIKE 'files:%' AND id IN (SELECT t.job_id FROM chat_turns t JOIN chat_turns o ON o.chat_id = t.chat_id JOIN chat_files f ON f.turn_id = o.id
      WHERE f.data IS NULL)`); // a question nobody read the answer of has the text of the file too
    // The frames of a video review have no question of the coach either: they stay until the AI has looked at them.
    await tx.run(`DELETE FROM chat_files f WHERE turn_id IS NULL AND made_at < $1 AND NOT EXISTS (SELECT 1 FROM ai_jobs j WHERE j.state IN ('waiting', 'working') AND j.picture LIKE 'files:%'
      AND f.id::text = ANY (string_to_array(split_part(substr(j.picture, 7), ' ', 1), ',')))`, [new Date(now.getTime() - 86_400_000).toISOString()]);
    await tx.run('DELETE FROM report_runs WHERE started_at < $1', [cutoff]);
    await tx.run('DELETE FROM comment_scans WHERE made_at < $1', [cutoff]); // labels I corrected stay
    await tx.run('DELETE FROM channel_searches WHERE searched_at < $1', [cutoff]);
    await tx.run('DELETE FROM for_you_ideas WHERE updated_at < $1', [cutoff]);
    await tx.run('DELETE FROM rising_views WHERE day < $1', [pacificDay(new Date(cutoff))]);
    await tx.run('DELETE FROM rising_keywords WHERE ids_at < $1', [cutoff]); // a top 10 is YouTube data too
    await tx.run('DELETE FROM channel_snapshots WHERE taken_at < $1', [cutoff]);
    await tx.run('DELETE FROM video_snapshots WHERE taken_at < $1', [cutoff]);
    await tx.run('DELETE FROM live_checks WHERE taken_at < $1', [cutoff]);
    await tx.run('DELETE FROM sent_replies WHERE sent_at < $1', [cutoff]); // only the first minutes matter
    // Of a card about a video's details only the event stays, so it isn't made again. Any other event is news again after so long.
    await tx.run("DELETE FROM feed_cards WHERE made_at < $1 AND kind <> 'details'", [cutoff]);
    await tx.run("UPDATE feed_cards SET data = '{}' WHERE made_at < $1 AND data <> '{}'", [cutoff]);
    // A replaced title or thumbnail goes 30 days after its replacement was found; the current one stays.
    await tx.run(`DELETE FROM video_looks l WHERE EXISTS (SELECT 1 FROM video_looks later
      WHERE later.video_id = l.video_id AND later.kind = l.kind AND later.seen_at > l.seen_at AND later.seen_at < $1)`, [cutoff]);
    // Deleted or private: no check has found the video for 30 days, so its title and picture are that old too.
    await tx.run('DELETE FROM video_looks l WHERE NOT EXISTS (SELECT 1 FROM video_snapshots s WHERE s.video_id = l.video_id)');
    // Normally replaced every hour; this is for when the hourly job stopped running.
    await tx.run('DELETE FROM chart_videos WHERE taken_at < $1', [cutoff]);
    await tx.run('DELETE FROM chart_channels WHERE checked_at < $1', [cutoff]);
    // Preserve tracked channel identities. Empty stats_at marks unavailable stats for the legacy NOT NULL columns.
    await tx.run(`UPDATE channels SET subscribers = NULL, views = 0, video_count = 0, stats_at = ''
      WHERE stats_at <> '' AND stats_at < $1`, [cutoff]);
  });
}
