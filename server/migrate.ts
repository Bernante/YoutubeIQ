// Brings the Postgres database in DATABASE_URL (Supabase) up to date: `npm run migrate`. The deploy runs it before a new
// version goes live. The laptop's own database needs no command: it migrates itself when the app opens it.
import { loadEnv } from './boot.ts';
import { databaseUrl } from './config.ts';
import { migrate, openPostgresStore } from './store.ts';

loadEnv();
const url = databaseUrl(process.env);
if (!url) {
  console.error('Set DATABASE_URL (in .env, or the deploy\'s secrets) to the database to migrate. The laptop database migrates itself on start.');
  process.exit(1);
}
const store = openPostgresStore(url);
try {
  const applied = await migrate(store);
  console.log(applied.length ? applied.map((name) => `Applied ${name}`).join('\n') : 'The database is already up to date.');
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
} finally {
  await store.close();
}
