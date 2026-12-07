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
