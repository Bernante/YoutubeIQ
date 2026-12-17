import { reason } from './alerts.ts';

const URL_CHAT = 'https://api.groq.com/openai/v1/chat/completions';
/** Groq's small production model (2026-12-17); GROQ_MODEL_SMALL in .env replaces it when Groq retires it. */
const DEFAULT_SMALL = 'openai/gpt-oss-20b';
const TIMEOUT_MS = 20_000; // "Run now" has 60 s on Vercel for this and the keyword scores

export class GroqError extends Error {}
/** Groq's free limit is used up for now (DECISIONS #9: wait and try again every hour). */
export class GroqLimitError extends GroqError {}

/** The only code that calls Groq. */
export function createGroq(deps: { env: Record<string, string | undefined>; fetch: typeof globalThis.fetch }) {
  const key = deps.env.GROQ_API_KEY?.trim();
  const model = deps.env.GROQ_MODEL_SMALL?.trim() || DEFAULT_SMALL;

  /** The small model's answer as JSON in the shape of `schema` (strict: every field required, additionalProperties false). */
  async function ask(opts: { system: string; user: string; name: string; schema: object }): Promise<unknown> {
    if (!key) throw new GroqError('GROQ_API_KEY is not set.');
    let res: Response;
    try {
      res = await deps.fetch(URL_CHAT, {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        body: JSON.stringify({
          model,
          messages: [{ role: 'system', content: opts.system }, { role: 'user', content: opts.user }],
          response_format: { type: 'json_schema', json_schema: { name: opts.name, strict: true, schema: opts.schema } },
        }),
      });
    } catch (err) {
      throw new GroqError(`Can't reach Groq (${reason(err)}).`);
    }
    if (res.status === 429) throw new GroqLimitError("Groq's free limit is used up for now.");
    const body = await res.json().catch(() => null);
    if (!res.ok) throw new GroqError(`Groq error: ${body?.error?.message ?? `HTTP ${res.status}`}`);
    try {
      return JSON.parse(body.choices[0].message.content);
    } catch {
      throw new GroqError("Groq's answer could not be read.");
    }
  }

  return { enabled: Boolean(key), ask };
}

export type Groq = ReturnType<typeof createGroq>;
