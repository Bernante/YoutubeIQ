import { spawn } from 'node:child_process';
import { LimitError, SleptError, type Ask } from './ai-jobs.ts';

const TIMEOUT_MS = 3 * 60_000; // two tries must fit in the 10 minutes after which another worker takes the job (ai-jobs.ts)
const SLEPT_MS = 30_000; // stopped this much later than the limit: the laptop was asleep meanwhile
/** All Claude gets to see of our settings: no keys, no database address, and no ANTHROPIC_API_KEY, so it uses the owner's own plan. */
const ENV = ['PATH', 'PATHEXT', 'SYSTEMROOT', 'SYSTEMDRIVE', 'COMSPEC', 'WINDIR', 'TEMP', 'TMP', 'HOME', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH',
  'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA', 'USERNAME', 'USER', 'LANG', 'CLAUDE_CONFIG_DIR'];
/** No tools, MCP servers, skills, hooks, CLAUDE.md or saved chat. Never --bare: it skips the plan's login (checked 2026-12-23). */
const FLAGS = ['--output-format', 'json', '--safe-mode', '--tools', '', '--strict-mcp-config', '--disable-slash-commands', '--setting-sources', '', '--no-session-persistence'];
const SIGN_IN = 'Claude on the laptop is not signed in with a Claude plan. Open a terminal, run "claude" and sign in with /login.';

type Result = { is_error?: boolean; result?: string; api_error_status?: number | null; structured_output?: unknown };

/**
 * Claude Code on this computer, signed in with the owner's plan. `cwd`: an empty folder, so it finds no project files.
 * `command` and `timeoutMs` are for tests.
 */
export function createClaude(deps: { env: Record<string, string | undefined>; cwd: string; command?: string[]; timeoutMs?: number }) {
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

  const ask: Ask = async ({ system, user, schema }) => {
    const out = await run(['-p', ...FLAGS, '--model', deps.env.CLAUDE_MODEL?.trim() || 'sonnet', '--system-prompt', system, '--json-schema', JSON.stringify(schema)], user);
    let result: Result;
    try { result = JSON.parse(out); } catch { throw new Error("Claude's answer could not be read."); }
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
