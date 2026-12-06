export const REQUIRED_ENV = ['YOUTUBE_API_KEY', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID', 'AGENT_DESK_HANDLE'] as const;

export type Config = Record<(typeof REQUIRED_ENV)[number], string>;

export class ConfigError extends Error {}

/** Reads required settings; throws naming every missing one so the user knows what to put in .env. */
export function loadConfig(env: Record<string, string | undefined>): Config {
  const missing = REQUIRED_ENV.filter((key) => !env[key]?.trim());
  if (missing.length > 0) {
    throw new ConfigError(`Missing in .env: ${missing.join(', ')}. Add ${missing.length === 1 ? 'it' : 'them'} and start again.`);
  }
  return Object.fromEntries(REQUIRED_ENV.map((key) => [key, env[key]!.trim()])) as Config;
}
