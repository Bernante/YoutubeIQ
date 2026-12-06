import { DatabaseSync } from 'node:sqlite';

/** Opens the SQLite store (a file path, or ':memory:' in tests) and makes sure the schema exists. */
export function openStore(path: string): DatabaseSync {
  const db = new DatabaseSync(path);
  // The server and the scheduled jobs are separate processes sharing one file.
  db.exec('PRAGMA busy_timeout = 5000');
  if (path !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS quota_ledger (
      day   TEXT PRIMARY KEY,
      units INTEGER NOT NULL
    );
  `);
  return db;
}
