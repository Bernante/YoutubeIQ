export const REQUIRED_ENV = ['YOUTUBE_API_KEY', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID', 'AGENT_DESK_HANDLE'] as const;

export type Config = Record<(typeof REQUIRED_ENV)[number], string>;

export class ConfigError extends Error {}

const DEFAULT_QUOTA_WARN = 8_000;

/** QUOTA_WARN_UNITS from .env (optional): the daily units after which Telegram gets one warning. */
export function quotaWarnLevel(env: Record<string, string | undefined>): number {
  const raw = env.QUOTA_WARN_UNITS?.trim();
  if (!raw) return DEFAULT_QUOTA_WARN;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 10_000) throw new ConfigError(`QUOTA_WARN_UNITS in .env must be a whole number from 1 to 10000 (got ${raw}).`);
  return n;
}

/** Reads required settings; throws naming every missing one so the user knows what to put in .env. */
export function loadConfig(env: Record<string, string | undefined>): Config {
  const missing = REQUIRED_ENV.filter((key) => !env[key]?.trim());
  if (missing.length > 0) {
    throw new ConfigError(`Missing in .env: ${missing.join(', ')}. Add ${missing.length === 1 ? 'it' : 'them'} and start again.`);
  }
  return Object.fromEntries(REQUIRED_ENV.map((key) => [key, env[key]!.trim()])) as Config;
}

/** Host names that mean "this machine". */
export const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

export type ServerSettings = { host: string; port: number; publicUrl: string };

/**
 * Where the server listens and the address people open (HOST, PORT, PUBLIC_URL in .env). Defaults keep the laptop
 * setup: this machine only, port 4545. On the cloud server Caddy answers at PUBLIC_URL and forwards to HOST:PORT.
 */
export function serverSettings(env: Record<string, string | undefined>): ServerSettings {
  const host = env.HOST?.trim() || '127.0.0.1';
  const rawPort = env.PORT?.trim();
  const port = rawPort ? Number(rawPort) : 4545;
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new ConfigError(`PORT in .env must be a whole number from 1 to 65535 (got ${rawPort}).`);
  const rawUrl = env.PUBLIC_URL?.trim();
  if (!rawUrl) return { host, port, publicUrl: `http://localhost:${port}` };
  let url: URL;
  try { url = new URL(rawUrl); } catch { throw new ConfigError(`PUBLIC_URL in .env must be a full address like https://youtubeiq.duckdns.org (got ${rawUrl}).`); }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new ConfigError(`PUBLIC_URL in .env must start with https:// (got ${rawUrl}).`);
  return { host, port, publicUrl: url.origin };
}

/** A Vercel branch preview: Vercel's login guards it, as Google can't accept its changing address (DECISIONS #22). */
export const isVercelPreview = (env: Record<string, string | undefined>) => env.VERCEL_ENV === 'preview';

/** The live app on Vercel: any Vercel run (VERCEL=1, set by Vercel) that is not a preview or `vercel dev`. */
export const isVercelLive = (env: Record<string, string | undefined>) =>
  (env.VERCEL === '1' || env.VERCEL_ENV === 'production') && !isVercelPreview(env) && env.VERCEL_ENV !== 'development';

/** The addresses Vercel gives a preview (this deploy's and its branch's), which the API must accept. */
export function previewHosts(env: Record<string, string | undefined>): string[] {
  if (!isVercelPreview(env)) return [];
  return [env.VERCEL_URL, env.VERCEL_BRANCH_URL].map((h) => h?.trim().toLowerCase()).filter((h): h is string => !!h);
}

/** DATABASE_URL (optional): the Postgres server to use (Supabase); unset means the laptop's own database. */
export function databaseUrl(env: Record<string, string | undefined>): string | undefined {
  return env.DATABASE_URL?.trim() || undefined;
}
