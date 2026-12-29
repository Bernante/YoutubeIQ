// Copies the laptop's database into the one in DATABASE_URL (Supabase), for the switch-over (vercel-supabase ticket 12):
//   npm run copy-to-supabase      (close the laptop app first: its database can be open in one program at a time)
// Rows already there are skipped, so running it again later adds only what is new.
import type { Params, Store } from './store.ts';

/** Parents before children (foreign keys). A new table must be added here or to SKIPPED, or the copy refuses to run. */
const TABLES = [
  'quota_ledger', 'quota_warnings', 'channels', 'videos', 'video_snapshots', 'video_looks', 'channel_snapshots', 'job_runs', 'alerts',
  'alert_history', 'keyword_cache', 'keyword_searches', 'saved_keywords', 'settings', 'chart_videos', 'chart_entries',
  'chart_channels', 'for_you_ideas', 'rising_keywords', 'rising_views', 'ai_jobs', 'video_versions', 'drafts', 'live_checks', 'feed_cards',
  'competitors', 'channel_searches', 'channel_keywords',
  'saved_comments', 'reply_templates', 'sent_replies', 'title_runs', 'style_profiles', 'scripts', 'script_versions', 'idea_runs', 'video_ideas', 'blueprints', 'chat_projects', 'chats', 'chat_turns',
  'chat_files', 'coach_skills', 'coach_skill_versions', 'reports', 'report_runs', 'comment_scans', 'comment_labels',
  'reviews', 'review_versions', 'review_notes', 'channel_analyses', 'channel_lines', 'extension_units',
];
/**
 * Not copied: which account has which channel with its Google connection (encrypted with a laptop key: connect again online), sign-in
 * sessions, email sign-in accounts, the access of apps and the extension's keys (the laptop has no sign-in), job locks (a copied lock would hold up the next run),
 * the migration list, and the unused tables of the old vidIQ connection (DECISIONS #31).
 */
const SKIPPED = ['accounts', 'analytics_connection', 'sessions', 'password_accounts', 'email_links', 'app_access', 'app_tokens', 'extension_keys', 'job_locks', 'schema_migrations', 'vidiq_connection', 'vidiq_cache', 'vidiq_spend'];
/** Auto-numbered columns: after copying ids in, the next new row must be numbered past them. */
const IDENTITY: Record<string, string> = { job_runs: 'id', saved_keywords: 'added', channel_keywords: 'added', ai_jobs: 'id', video_versions: 'id', drafts: 'id', feed_cards: 'id', reply_templates: 'id', title_runs: 'id', style_profiles: 'id', scripts: 'id', idea_runs: 'id', video_ideas: 'id', blueprints: 'id', chats: 'id', chat_turns: 'id', chat_projects: 'id', chat_files: 'id', coach_skills: 'id', reports: 'id', report_runs: 'id', comment_scans: 'id', reviews: 'id', review_versions: 'id', review_notes: 'id', channel_analyses: 'id', channel_lines: 'id' };
const MAX_VALUES = 10_000; // Postgres takes at most 65,535 values per statement

export type CopyCount = { table: string; source: number; copied: number; target: number };

/**
 * Copies every row of `from` into `to` in one transaction. Fails, copying nothing, if `from` has a table this copy
 * doesn't know, or if any table ends with fewer rows than `from` has.
 */
export async function copyStore(from: Store, to: Store): Promise<CopyCount[]> {
  const tables = (await from.all<{ name: string }>(`SELECT table_name AS name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`)).map((r) => r.name);
  const unknown = tables.filter((t) => !TABLES.includes(t) && !SKIPPED.includes(t));
  if (unknown.length) throw new Error(`Copy stopped, nothing saved: server/copy-store.ts doesn't know the table ${unknown.join(', ')}.`);

  return to.transaction(async (tx) => {
    const counts: CopyCount[] = [];
    for (const table of TABLES.filter((t) => tables.includes(t))) {
      const rows = await from.all<Record<string, Params[number]>>(`SELECT * FROM ${table}`);
      let copied = 0;
      if (rows.length) {
        const columns = Object.keys(rows[0]);
        const perInsert = Math.floor(MAX_VALUES / columns.length);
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
    const short = counts.filter((c) => c.target < c.source);
    if (short.length) throw new Error(`Copy stopped, nothing saved: fewer rows than the laptop in ${short.map((c) => c.table).join(', ')}.`);
    return counts;
  });
}

if (import.meta.main) {
  const { loadEnv } = await import('./boot.ts');
  const { databaseUrl } = await import('./config.ts');
  const { openStore } = await import('./store.ts');
  const home = loadEnv();
  const url = databaseUrl(process.env);
  if (!url) {
    console.error('Set DATABASE_URL to the Supabase address to copy into (the wizard does this for the run).');
    process.exit(2);
  }
  const from = openStore(home + 'data/pglite'), to = openStore(undefined, url);
  try {
    console.table(await copyStore(from, to));
    console.log('Copy done. Not copied: the Google connections (connect again online) and sign-in sessions.');
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  } finally {
    await from.close();
    await to.close();
  }
}
