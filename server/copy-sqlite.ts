// One-time copy of the laptop's old SQLite database into the Postgres store (ticket 05):
//   node server/copy-sqlite.ts [path to youtubeiq.db]   (default: data/youtubeiq.db)
// Close the app first: the store's database can be open in one program at a time.
import { DatabaseSync } from 'node:sqlite';
import { UNKNOWN, WAITS } from './accounts.ts';
import type { Params, Store } from './store.ts';

/**
 * Parents before children (foreign keys). Left out: analytics_connection (its token is encrypted with a laptop-only
 * key: reconnect instead) and job_locks (a copied lock would only hold up the next run).
 */
const TABLES = [
  'channels', 'videos', 'video_snapshots', 'channel_snapshots', 'quota_ledger', 'quota_warnings', 'job_runs', 'alerts',
  'alert_history', 'keyword_cache', 'keyword_searches', 'saved_keywords', 'sessions',
];

/** Auto-numbered columns: after copying ids in, the next new row must be numbered past them. */
const IDENTITY: Record<string, string> = { job_runs: 'id', saved_keywords: 'added' };

export type CopyCount = { table: string; source: number; copied: number; target: number };

/**
 * Copies every row of the SQLite file into the store in one transaction. Rows already there (same key) are skipped, so
 * a rerun adds only what is new. Fails, copying nothing, if any table ends with fewer rows than the file has.
 */
export async function copyFromSqlite(sqlitePath: string, store: Store): Promise<CopyCount[]> {
  const src = new DatabaseSync(sqlitePath, { readOnly: true });
  try {
    const present = new Set((src.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").all() as { name: string }[]).map((r) => r.name));
    return await store.transaction(async (tx) => {
      const counts: CopyCount[] = [], hasAccounts = Boolean(await tx.get('SELECT 1 FROM accounts'));
      for (const table of TABLES.filter((t) => present.has(t))) {
        // SQLite's rowid was the save order of keywords; Postgres keeps it in its own column.
        const rows = src.prepare(`SELECT ${table === 'saved_keywords' ? 'rowid AS added, ' : ''}* FROM ${table}`).all() as Record<string, Params[number]>[];
        if (table === 'alerts' || table === 'alert_history') {
          if (hasAccounts) rows.length = 0; // copied by an earlier run, which gave them their channel
          for (const row of rows) row.channel_id = UNKNOWN;
        }
        let copied = 0;
        if (rows.length) {
          const columns = Object.keys(rows[0]);
          const perInsert = Math.floor(10_000 / columns.length); // Postgres takes at most 65,535 values per statement
          for (let i = 0; i < rows.length; i += perInsert) {
            const chunk = rows.slice(i, i + perInsert);
            const values = chunk.map((_, r) => `(${columns.map((_, c) => `$${r * columns.length + c + 1}`).join(', ')})`);
            copied += await tx.run(`INSERT INTO ${table} (${columns.join(', ')}) VALUES ${values.join(', ')} ON CONFLICT DO NOTHING`,
              chunk.flatMap((row) => columns.map((c) => row[c])));
          }
        }
        const id = IDENTITY[table];
        if (id) await tx.get(`SELECT setval(pg_get_serial_sequence('${table}', '${id}'), coalesce(max(${id}), 0) + 1, false) FROM ${table}`);
        const target = Number((await tx.get<{ n: number }>(`SELECT count(*) AS n FROM ${table}`))!.n);
        counts.push({ table, source: rows.length, copied, target });
      }
      // The file is from before accounts had channels: AGENT_DESK_HANDLE gives it one once (server/accounts.ts).
      if (!hasAccounts) {
        await tx.run("INSERT INTO competitors (channel_id, rival_id, added_at) SELECT $1, id, added_at FROM channels ON CONFLICT DO NOTHING", [UNKNOWN]);
        await tx.run("INSERT INTO channel_keywords (channel_id, keyword, saved_at) SELECT $1, keyword, saved_at FROM saved_keywords ORDER BY added ON CONFLICT DO NOTHING", [UNKNOWN]);
        await tx.run("INSERT INTO settings (key, value) VALUES ($1, 'true') ON CONFLICT DO NOTHING", [WAITS]);
      }
      const short = counts.filter((c) => c.target < c.source);
      if (short.length) throw new Error(`Copy stopped, nothing saved: fewer rows than the SQLite file in ${short.map((c) => c.table).join(', ')}.`);
      return counts;
    });
  } finally {
    src.close();
  }
}

if (import.meta.main) {
  const { bootApp, projectRoot } = await import('./boot.ts');
  const app = bootApp();
  try {
    const counts = await copyFromSqlite(process.argv[2] ?? projectRoot + 'data/youtubeiq.db', app.store);
    console.table(counts);
    console.log('Copy done. The analytics connection was not copied: click Re-authenticate in Channel Settings.');
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  } finally {
    await app.close();
  }
}
