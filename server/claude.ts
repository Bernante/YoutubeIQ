import { spawn } from 'node:child_process';
import { LimitError, SleptError, type Ask, type ClaudeSize, type OwnPicture } from './ai-jobs.ts';
import { readPicture } from './pictures.ts';

const TIMEOUT_MS = 3 * 60_000; // two tries must fit in the 10 minutes after which another worker takes the job (ai-jobs.ts)
const SLEPT_MS = 30_000; // stopped this much later than the limit: the laptop was asleep meanwhile
/** All Claude gets to see of our settings: no keys, no database address, and no ANTHROPIC_API_KEY, so it uses the owner's own plan. */
const ENV = ['PATH', 'PATHEXT', 'SYSTEMROOT', 'SYSTEMDRIVE', 'COMSPEC', 'WINDIR', 'TEMP', 'TMP', 'HOME', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH',
  'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA', 'USERNAME', 'USER', 'LANG', 'CLAUDE_CONFIG_DIR'];
/** No tools, MCP servers, skills, hooks, CLAUDE.md or saved chat. Never --bare: it skips the plan's login (checked 2026-12-23). */
const FLAGS = ['--safe-mode', '--tools', '', '--strict-mcp-config', '--disable-slash-commands', '--setting-sources', '', '--no-session-persistence'];
/** Text goes in as it is. A picture needs Claude Code's message form, which it only takes together with a line of output for every step. */
const TEXT = ['--output-format', 'json'], WITH_PICTURE = ['--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose'];
/** Names Claude Code knows for the newest model of each size (code.claude.com/docs/en/model-config). Opus uses the plan up faster. */
const MODELS: Record<ClaudeSize, string> = { small: 'haiku', large: 'opus' };
const SIGN_IN = 'Claude on the laptop is not signed in with a Claude plan. Open a terminal, run "claude" and sign in with /login.';

type Result = { type?: string; is_error?: boolean; result?: string; api_error_status?: number | null; structured_output?: unknown };

/**
 * Claude Code on this computer, signed in with the owner's plan. `cwd`: an empty folder, so it finds no project files.
 * `command`, `timeoutMs` and `fetch` are for tests.
 */
export function createClaude(deps: { env: Record<string, string | undefined>; cwd: string; command?: string[]; timeoutMs?: number; fetch?: typeof globalThis.fetch }) {
  const [program, ...first] = deps.command ?? ['claude'];
  const timeoutMs = deps.timeoutMs ?? TIMEOUT_MS;
  // Windows writes some names in mixed case (Path).
  const env = Object.fromEntries(Object.entries(deps.env).filter(([name]) => ENV.includes(name.toUpperCase())));

  const run = (args: string[], input = '') => new Promise<string>((resolve, reject) => {
    const child = spawn(program, [...first, ...args], { cwd: deps.cwd, env, windowsHide: true, timeout: timeoutMs, killSignal: 'SIGKILL' });
    const started = Date.now();
    let out = '', err = '';
    child.stdout.setEncoding('utf8').on('data', (text) => { out += text; });
    child.stderr.setEncoding('utf8').on('data', (text) => { err += text; });
    child.stdin.on('error', () => {}); // it stopped before reading everything; its exit says why
    child.on('error', (e) => reject(new Error(`Claude Code did not start on the laptop (${e.message}).`)));
    child.on('close', (_code, signal) => {
      if (signal && Date.now() - started > timeoutMs + SLEPT_MS) return reject(new SleptError('The laptop went to sleep while Claude was working.'));
      if (signal) return reject(new Error(`Claude took longer than ${Math.ceil(timeoutMs / 60_000)} minutes.`));
      if (!out.trim()) return reject(new Error(`Claude gave no answer. ${err.trim().split('\n')[0]}`.trim()));
      resolve(out);
    });
    child.stdin.end(input);
  });

  /** The question with its pictures, as one message. `null`: one that is gone, whose place stays, because the question counts them. */
  function withPictures(user: string, pictures: (OwnPicture | null)[]): string {
    const content = [...pictures.map((p, i) => (p ? { type: 'image', source: { type: 'base64', media_type: p.type, data: p.base64 } } : { type: 'text', text: `Picture ${i + 1} could not be loaded. Say nothing about it.` })), { type: 'text', text: user }];
    return JSON.stringify({ type: 'user', message: { role: 'user', content }, parent_tool_use_id: null }) + '\n';
  }

  const ask: Ask = async ({ system, user, schema, picture, pictures = [], more = [], model }) => {
    const load = (url: string) => readPicture(deps.fetch ?? globalThis.fetch, url);
    const shown = [...pictures, ...(picture ? [await load(picture)] : await Promise.all(more.map((url) => load(url).catch(() => null))))];
    const input = shown.length ? withPictures(user, shown) : user;
    const out = await run(['-p', ...(shown.length ? WITH_PICTURE : TEXT), ...FLAGS, '--model', model ? MODELS[model] : deps.env.CLAUDE_MODEL?.trim() || 'sonnet', '--system-prompt', system, '--json-schema', JSON.stringify(schema)], input);
    let result: Result | undefined;
    try {
      result = shown.length ? out.trim().split('\n').map((text): Result => JSON.parse(text)).findLast((r) => r.type === 'result') : JSON.parse(out);
    } catch { /* told below */ }
    if (!result) throw new Error("Claude's answer could not be read.");
    if (!result.is_error) return result.structured_output;
    const text = result.result ?? '';
    if (result.api_error_status === 429 || /hit your .*limit|usage limit/i.test(text)) throw new LimitError(text);
    if (result.api_error_status === 401 || /\/login|not logged in|log ?in expired/i.test(text)) throw new Error(SIGN_IN);
    throw new Error(`Claude could not answer: ${text.split('\n')[0].slice(0, 300) || 'no reason given'}`);
  };

  /** Throws unless Claude Code is signed in with a Claude plan. Costs nothing. */
  async function checkSignedIn() {
    let status: { authMethod?: string } = {};
    try { status = JSON.parse(await run(['auth', 'status'])); } catch (err) { if (!(err instanceof SyntaxError)) throw err; }
    if (status.authMethod !== 'claude.ai') throw new Error(SIGN_IN);
  }

  return { ask, checkSignedIn };
}
