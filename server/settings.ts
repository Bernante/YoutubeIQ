import { NoAccessError } from './youtube.ts';
import type { Queries } from './store.ts';

/** A value from the settings table, or null when it was never set. */
export async function readSetting<T>(store: Queries, key: string): Promise<T | null> {
  const row = await store.get<{ value: string }>('SELECT value FROM settings WHERE key = $1', [key]);
  return row ? JSON.parse(row.value) : null;
}

export const writeSetting = (store: Queries, key: string, value: unknown) =>
  store.run('INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = excluded.value', [key, JSON.stringify(value)]);

/** Puts away the values of `keys` for channel `from`, and brings back the ones put away for `to`. */
export async function parkSettings(tx: Queries, keys: string[], from: string, to: string) {
  for (const key of keys) {
    await tx.run('UPDATE settings SET key = $1 WHERE key = $2', [`${key}@${from}`, key]);
    await tx.run('UPDATE settings SET key = $1 WHERE key = $2', [key, `${key}@${to}`]);
  }
}

/** The channel I connected last, as { id, handle }. Never connected one: AGENT_DESK_HANDLE counts. */
export const MY_CHANNEL = 'my_channel';
/** Its ID, or '-': to see whether I switched while something was being read. */
export const channelNow = async (q: Queries) => (await readSetting<{ id: string }>(q, MY_CHANNEL))?.id ?? '-';

/** `work` about my channel; its answer is thrown away when I switched to another one meanwhile, so it never shows as that one's. */
export async function unlessSwitched<T>(q: Queries, work: () => Promise<T>): Promise<T> {
  const before = await channelNow(q), made = await work();
  if (await channelNow(q) !== before) throw new NoAccessError('Another channel was connected just now. Load the page again.');
  return made;
}
