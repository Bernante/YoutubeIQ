import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LimitError } from '../server/ai-jobs.ts';
import { createClaude } from '../server/claude.ts';
import { tempDir } from './harness.ts';

const QUESTION = { system: 'Give a "reply".\nIn English.', user: '{"comment":"héllo & <b>"}', schema: { type: 'object' as const } };

/** Claude Code replaced by a small program: `body` runs with what it was given in `args`, `input` and `process.env`. */
function claudeThat(t: TestContext, body: string, opts: { env?: Record<string, string>; timeoutMs?: number } = {}) {
  const dir = tempDir('yiq-claude-');
  const file = join(dir, 'fake.mjs');
  writeFileSync(file, `import { readFileSync } from 'node:fs';
const args = process.argv.slice(2), input = readFileSync(0, 'utf8');
const say = (x) => console.log(JSON.stringify(x));
${body}`);
  return createClaude({ env: { ...process.env as Record<string, string>, ...opts.env }, cwd: dir, command: [process.execPath, file], timeoutMs: opts.timeoutMs });
}

test('Claude gets the question on standard input, no tools, no project files, and none of our keys', async (t) => {
  const secrets = { ANTHROPIC_API_KEY: 'k', ANTHROPIC_AUTH_TOKEN: 'k', DATABASE_URL_PRODUCTION: 'k', TELEGRAM_BOT_TOKEN: 'k', CLAUDE_CODE_SIMPLE: '1' };
  const claude = claudeThat(t, 'say({ is_error: false, structured_output: { args, input, env: Object.keys(process.env), cwd: process.cwd() } })', { env: secrets });
  const { args, input, env, cwd } = await claude.ask(QUESTION) as { args: string[]; input: string; env: string[]; cwd: string };
  const after = (flag: string) => args[args.indexOf(flag) + 1];
  assert.equal(args[0], '-p');
  assert.equal(input, QUESTION.user);
  assert.ok(!args.some((a) => a.includes('comment')), 'the data is never on the command line');
  assert.deepEqual([after('--tools'), after('--setting-sources'), after('--system-prompt'), after('--json-schema')], ['', '', QUESTION.system, '{"type":"object"}']);
  for (const flag of ['--safe-mode', '--strict-mcp-config', '--no-session-persistence']) assert.ok(args.includes(flag), flag);
  assert.ok(!args.includes('--bare'), '--bare skips the login of the Claude plan');
  assert.deepEqual(env.filter((name) => name in secrets), []);
  assert.doesNotMatch(cwd, /youtubeiq$/i);
});

test("the plan's limit, a missing sign-in and other failures are told apart", async (t) => {
  const failing = (result: string, status: number | null = null) => claudeThat(t, `say({ is_error: true, subtype: 'success', api_error_status: ${status}, result: ${JSON.stringify(result)} }); process.exitCode = 1;`).ask(QUESTION);
  await Promise.all([
    assert.rejects(failing("You've hit your session limit · resets 3pm"), LimitError),
    assert.rejects(failing("You've hit your weekly limit"), LimitError),
    assert.rejects(failing('Too many requests', 429), LimitError),
    assert.rejects(failing('Not logged in · Please run /login'), /not signed in.*\/login/),
    assert.rejects(failing('Overloaded', 529), (e: Error) => !(e instanceof LimitError) && /Claude could not answer: Overloaded/.test(e.message)),
  ]);
});

test('no structured answer is given back as nothing; no output, a crash and a hang are errors', async (t) => {
  assert.equal(await claudeThat(t, 'say({ is_error: false, result: "I would rather not" })').ask(QUESTION), undefined);
  await assert.rejects(claudeThat(t, 'console.error("boom"); process.exitCode = 1;').ask(QUESTION), /gave no answer\. boom/);
  await assert.rejects(claudeThat(t, 'console.log("hi")').ask(QUESTION), /could not be read/);
  await assert.rejects(claudeThat(t, 'setInterval(() => {}, 1000)', { timeoutMs: 1_000 }).ask(QUESTION), /took longer than/);
  await assert.rejects(createClaude({ env: process.env, cwd: tempDir('yiq-claude-'), command: ['no-such-program-yiq'] }).ask(QUESTION), /did not start/);
});

test('the worker only starts with a sign-in on a Claude plan', async (t) => {
  await claudeThat(t, 'say(args.join(" ") === "auth status" ? { authMethod: "claude.ai" } : {})').checkSignedIn();
  await assert.rejects(claudeThat(t, 'say({ authMethod: "api_key" })').checkSignedIn(), /not signed in with a Claude plan/);
  await assert.rejects(claudeThat(t, 'say({ authMethod: "none" }); process.exitCode = 1;').checkSignedIn(), /not signed in/);
});
