import type { Queries } from './store.ts';

/** A value from the settings table, or null when it was never set. */
export async function readSetting<T>(store: Queries, key: string): Promise<T | null> {
  const row = await store.get<{ value: string }>('SELECT value FROM settings WHERE key = $1', [key]);
  return row ? JSON.parse(row.value) : null;
}

export const writeSetting = (store: Queries, key: string, value: unknown) =>
  store.run('INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = excluded.value', [key, JSON.stringify(value)]);
