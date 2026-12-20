import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { startTestApp, tempDir, TEST_ENV, type Responder } from './harness.ts';
import { fakeChannel, fakeKeywords, fakeVideo, type FakeKeywords } from './fake-youtube.ts';
import { connect, ENV as VIDIQ_ENV, fakeVidiq, vidiqFixture } from './fake-vidiq.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = '2026-12-18T12:00:00.000Z';
const ENV = { ...TEST_ENV, GROQ_API_KEY: 'test-groq-key' };
const GROQ = 'https://api.groq.com/openai/v1/chat/completions';

const mine = fakeChannel(1, '@agentdesk', 'Agent Desk');
const other = fakeChannel(2, '@other');
const daysBefore = (d: number) => new Date(Date.parse(NOW) - d * DAY).toISOString();
/** Ten autocomplete ideas, so nothing counts as rarely searched. */
const ten = (...ideas: string[]) => [...ideas, ...Array.from({ length: 10 - ideas.length }, (_, i) => `${ideas[0]} filler ${i}`)];

const TOPICS = ['AI agents', 'Claude Code', 'n8n', 'Prompt engineering', 'AI automation'];

/** Five topics with two ideas each. An idea's only search result is `views` views this month, so that is its demand. */
function world(extra: Partial<FakeKeywords> = {}) {
  const ideas: Record<string, [string, number][]> = {
    'ai agents': [['ai agents', 900_000], ['ai agents explained', 40_000]],
    'claude code': [['claude code', 2_000_000], ['claude code tutorial', 300_000]],
    n8n: [['n8n tutorial', 500_000], ['n8n ai agent', 80_000]],
    'prompt engineering': [['prompt engineering', 700_000], ['prompt engineering course', 60_000]],
    'ai automation': [['ai automation', 400_000], ['ai automation agency', 100_000]],
  };
  const suggestions: Record<string, string[]> = {};
  const results: NonNullable<FakeKeywords['results']> = {};
  for (const [topic, list] of Object.entries(ideas)) {
    for (const [idea, views] of list) {
      suggestions[idea] = ten(idea);
      results[idea] = [fakeVideo(other, daysBefore(5), { views })];
    }
    suggestions[topic] = ten(...list.map(([idea]) => idea));
  }
  const uploads = Array.from({ length: 35 }, (_, i) => fakeVideo(mine, daysBefore(i + 1), { title: `My video ${i + 1}` }));
  return { channels: [mine, other], uploads, suggestions, results, ...extra } satisfies FakeKeywords;
}

type GroqCall = { url: string; auth: string | null; body: any };
/** Groq answers `reply` (topics, or a Response such as a refusal); `calls` records what it was asked. */
function fakeGroq(reply: { topics: unknown } | (() => Response)) {
  const state = { reply, calls: [] as GroqCall[] };
  const respond: Responder = (url, init) => {
    if (url.href !== GROQ) return undefined;
    state.calls.push({ url: url.href, auth: new Headers(init?.headers).get('authorization'), body: JSON.parse(String(init?.body)) });
    const r = state.reply;
    if (typeof r === 'function') return r();
    return { choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify({ topics: r.topics }) } }] };
  };
  return Object.assign(state, { respond });
}

async function setup(opts: { yt?: FakeKeywords; env?: Record<string, string | undefined>; dataDir?: string } = {}) {
  const groq = fakeGroq({ topics: TOPICS });
  const yt = fakeKeywords(opts.yt ?? world());
  const h = await startTestApp({ now: NOW, env: opts.env ?? ENV, dataDir: opts.dataDir, fixtures: (url, init) => groq.respond(url, init) ?? yt(url, init) });
  const forYou = async () => (await h.get('/api/keywords/for-you')).body;
  return { h, groq, forYou, used: async () => (await h.get('/api/keywords/limit')).body.used };
}

test('the daily job asks Groq for 5 topics from my last 30 titles and scores the top 2 ideas of each, highest demand first', async (t) => {
  const { h, groq, forYou, used } = await setup();
  t.after(h.close);

  const run = await h.app.jobs.run('daily');
  assert.equal(run.status, 'ok');

  assert.equal(groq.calls.length, 1);
  assert.equal(groq.calls[0].auth, 'Bearer test-groq-key');
  const asked = JSON.stringify(groq.calls[0].body.messages);
  assert.match(asked, /My video 1\b/);
  assert.match(asked, /My video 30\b/);
  assert.doesNotMatch(asked, /My video 31\b/);

  const body = await forYou();
  assert.deepEqual(body.topics, TOPICS);
  assert.equal(body.custom, false);
  assert.equal(body.updatedAt, NOW);
  assert.deepEqual(body.ideas.map((i: any) => [i.keyword, i.topic, i.words, i.score.demand]), [
    ['claude code', 'Claude Code', 2, 2_000_000],
    ['ai agents', 'AI agents', 2, 900_000],
    ['prompt engineering', 'Prompt engineering', 2, 700_000],
    ['n8n tutorial', 'n8n', 2, 500_000],
    ['ai automation', 'AI automation', 2, 400_000],
    ['claude code tutorial', 'Claude Code', 3, 300_000],
    ['ai automation agency', 'AI automation', 3, 100_000],
    ['n8n ai agent', 'n8n', 3, 80_000],
    ['prompt engineering course', 'Prompt engineering', 3, 60_000],
    ['ai agents explained', 'AI agents', 3, 40_000],
  ]);
  assert.equal(body.searchesUsed, 10);
  assert.equal(await used(), 10);
});

test('topics survive a restart and the 30-day cleanup; ideas follow the 30-day YouTube rule', async (t) => {
  const dataDir = join(tempDir('yiq-foryou-'), 'pglite');
  const first = await setup({ dataDir });
  await first.h.app.jobs.run('daily');
  await first.h.close();

  const again = await setup({ dataDir, env: TEST_ENV, yt: world({ suggestFails: true }) }); // no Groq, no autocomplete: nothing is refreshed
  t.after(again.h.close);
  assert.deepEqual((await again.forYou()).topics, TOPICS);
  assert.equal((await again.forYou()).ideas.length, 10);
  again.h.clock.advance(31 * DAY);
  await again.h.app.jobs.run('daily');
  const body = await again.forYou();
  assert.deepEqual(body.topics, TOPICS);
  assert.deepEqual(body.ideas, []);
});

test('my own topics replace the detected ones, without asking Groq, until I reset them', async (t) => {
  const { h, groq, forYou } = await setup();
  t.after(h.close);
  await h.app.jobs.run('daily');

  const saved = await h.send('POST', '/api/settings/topics', { topics: ['  n8n ', 'N8N', '', 'Claude   Code'] });
  assert.equal(saved.status, 200);
  assert.deepEqual([saved.body.topics, saved.body.custom, saved.body.outdated], [['n8n', 'Claude Code'], true, true]);

  h.clock.advance(DAY);
  await h.app.jobs.run('daily');
  assert.equal(groq.calls.length, 1); // only the first night's
  const own = await forYou();
  assert.deepEqual(own.ideas.map((i: any) => i.keyword), ['claude code', 'n8n tutorial', 'claude code tutorial', 'n8n ai agent']);
  assert.equal(own.outdated, false);

  const reset = await h.send('POST', '/api/settings/topics', { topics: [] });
  assert.deepEqual([reset.body.topics, reset.body.custom], [TOPICS, false]);
});

test('at most 5 topics of at most 60 characters', async (t) => {
  const { h, forYou } = await setup();
  t.after(h.close);
  for (const topics of [['a', 'b', 'c', 'd', 'e', 'f'], ['x'.repeat(61)], 'n8n', [1]]) {
    assert.equal((await h.send('POST', '/api/settings/topics', { topics })).status, 400);
  }
  assert.deepEqual((await forYou()).topics, []);
});

test('running again within 24 hours costs no searches', async (t) => {
  const { h, forYou, used } = await setup();
  t.after(h.close);
  await h.get('/api/keywords?q=claude%20code'); // someone searched this idea earlier today
  await h.app.jobs.run('daily');
  assert.deepEqual([await used(), (await forYou()).searchesUsed], [10, 9]);

  h.clock.advance(2 * HOUR);
  await h.app.jobs.run('daily');
  assert.deepEqual([await used(), (await forYou()).searchesUsed], [10, 9]);

  h.clock.advance(DAY); // the next Pacific day
  assert.equal((await forYou()).searchesUsed, 0);
});

test("the day's 50 searches are never passed: ideas that don't fit have no score, and the job is still ok", async (t) => {
  const yt = world();
  for (let i = 0; i < 47; i++) yt.results[`typed ${i}`] = [];
  const { h, forYou, used } = await setup({ yt });
  t.after(h.close);
  for (let i = 0; i < 47; i++) await h.get('/api/keywords?q=' + encodeURIComponent(`typed ${i}`));

  const run = await h.app.jobs.run('daily');
  assert.equal(run.status, 'ok');
  assert.match(run.detail!, /All 50 keyword searches for today are used/);
  assert.equal(await used(), 50);
  const { ideas, searchesUsed } = await forYou();
  assert.equal(searchesUsed, 3);
  assert.deepEqual(ideas.map((i: any) => i.score !== null), [true, true, true, ...Array(7).fill(false)]);
});

test("when Groq fails, yesterday's topics stay and still give ideas; the job says what went wrong", async (t) => {
  const { h, groq, forYou } = await setup();
  t.after(h.close);
  await h.app.jobs.run('daily');

  h.clock.advance(DAY);
  groq.reply = () => Response.json({ error: { message: 'Invalid API Key' } }, { status: 401 });
  const run = await h.app.jobs.run('daily');
  assert.equal(run.status, 'error');
  assert.match(run.detail!, /For you: Groq error: Invalid API Key/);
  const body = await forYou();
  assert.deepEqual(body.topics, TOPICS);
  assert.equal(body.updatedAt, h.clock.now().toISOString());
  assert.equal(body.searchesUsed, 10);

  h.clock.advance(DAY);
  groq.reply = { topics: ['', 7] };
  assert.match((await h.app.jobs.run('daily')).detail!, /Groq gave no topics/);
  assert.deepEqual((await forYou()).topics, TOPICS);
});

test("Groq's limit: one Telegram message, then a quiet try every hour until it works", async (t) => {
  const { h, groq, forYou } = await setup();
  t.after(h.close);
  groq.reply = () => Response.json({ error: { message: 'Rate limit reached' } }, { status: 429 });
  assert.equal((await h.app.jobs.run('daily')).status, 'error');
  for (let i = 0; i < 2; i++) {
    h.clock.advance(HOUR);
    assert.equal((await h.app.jobs.run('hourly')).status, 'ok');
  }
  assert.equal(groq.calls.length, 3);
  assert.equal(h.telegram.length, 1);
  assert.match((h.telegram[0] as any).text, /Groq's free limit is used up/);
  assert.deepEqual([(await forYou()).searchesUsed, (await forYou()).waiting], [0, true]);

  h.clock.advance(HOUR);
  groq.reply = { topics: TOPICS };
  await h.app.jobs.run('hourly');
  assert.equal((await forYou()).ideas.length, 10);
  h.clock.advance(HOUR);
  await h.app.jobs.run('hourly');
  assert.equal(groq.calls.length, 4); // done: no more hourly tries
});

test('Run now fills the list without waiting for the night', async (t) => {
  const { h, forYou } = await setup();
  t.after(h.close);
  const before = await forYou();
  assert.deepEqual([before.topics, before.ideas, before.updatedAt], [[], [], null]);
  const { status, body } = await h.send('POST', '/api/keywords/for-you/run', {});
  assert.equal(status, 200);
  assert.deepEqual([body.status, body.ideas.length, body.searchesUsed], ['ok', 10, 10]);
});

test('without a Groq key the daily job is ok and says so; my own topics still work', async (t) => {
  const { h, forYou } = await setup({ env: TEST_ENV });
  t.after(h.close);
  const run = await h.app.jobs.run('daily');
  assert.equal(run.status, 'ok');
  assert.match(run.detail!, /GROQ_API_KEY is not set/);
  await h.send('POST', '/api/settings/topics', { topics: ['n8n'] });
  assert.equal((await h.app.jobs.run('for-you')).detail, null);
  assert.deepEqual((await forYou()).ideas.map((i: any) => i.keyword), ['n8n tutorial', 'n8n ai agent']);
});

test("a topic whose autocomplete fails keeps its ideas; a rarely searched idea comes after the searched ones", async (t) => {
  const yt = world();
  const { h, forYou } = await setup({ yt });
  t.after(h.close);
  await h.app.jobs.run('daily');
  h.clock.advance(DAY);
  delete (yt.suggestions as Record<string, string[]>).n8n;
  yt.suggestions['claude code'] = ['claude code', 'claude code tutorial']; // too few ideas: rarely searched
  await h.app.jobs.run('daily');
  const { ideas } = await forYou();
  assert.equal(ideas.length, 10);
  assert.deepEqual(ideas.filter((i: any) => i.topic === 'n8n').map((i: any) => i.keyword), ['n8n tutorial', 'n8n ai agent']);
  assert.equal(ideas.at(-1).keyword, 'claude code');
});

test('two For you runs at once (nightly job and Run now) do the work and count its searches once', async (t) => {
  const { h, groq, forYou, used } = await setup();
  t.after(h.close);
  await Promise.all([h.app.jobs.run('daily'), h.app.jobs.run('for-you')]);
  assert.equal(groq.calls.length, 1);
  assert.deepEqual([await used(), (await forYou()).searchesUsed], [10, 10]);
});

test('a Run now that was cut off blocks the next one for 10 minutes, not an hour', async (t) => {
  const { h, forYou } = await setup();
  t.after(h.close);
  await h.app.store.run('INSERT INTO job_locks (name, acquired_at) VALUES ($1, $2)', ['for-you', NOW]);
  h.clock.advance(5 * 60_000);
  assert.equal((await h.app.jobs.run('for-you')).status, 'skipped');
  h.clock.advance(6 * 60_000);
  assert.equal((await h.app.jobs.run('for-you')).status, 'ok');
  assert.equal((await forYou()).ideas.length, 10);
});

/** The same world with vidIQ connected; `detected` is vidIQ's reply with my channel's topics (shape seen 2026-12-20). */
async function withVidiq(detected: unknown) {
  const groq = fakeGroq({ topics: ['From Groq'] });
  const yt = fakeKeywords(world({ suggestions: { 'ai agents': ten('ai agents'), n8n: ten('n8n tutorial'), 'from groq': ten('from groq') } }));
  const vidiq = fakeVidiq({ tools: { vidiq_balance: vidiqFixture('vidiq_balance') }, web: { '/pyapi/onboarding/topics': detected } });
  const h = await startTestApp({ now: NOW, env: { ...VIDIQ_ENV, GROQ_API_KEY: 'test-groq-key' }, fixtures: async (url, init) => (await vidiq.responder(url, init)) ?? groq.respond(url, init) ?? yt(url, init) });
  await connect(h, vidiq);
  await h.app.jobs.run('for-you');
  return { h, groq, vidiq, topics: (await h.get('/api/keywords/for-you')).body.topics };
}

test("with vidIQ connected, the topics are the ones vidIQ detected, without their emoji, and Groq isn't asked", async (t) => {
  const { h, groq, vidiq, topics } = await withVidiq({ detected_topics: ['🤖 AI agents', '🧩 n8n'], predefined_topics: {} });
  t.after(h.close);
  assert.deepEqual(topics, ['AI agents', 'n8n']);
  assert.equal(groq.calls.length, 0);
  assert.equal(vidiq.state.webCalls[0].url, '/pyapi/onboarding/topics?channel_id=UCpbgloPu2UqmfGUVGLj4VXQ');
});

test('when vidIQ refuses or has no topics, Groq still finds them', async (t) => {
  for (const reply of [() => new Response('blocked', { status: 403 }), () => Response.json(null), { detected_topics: [] }]) {
    const { h, topics } = await withVidiq(reply);
    t.after(h.close);
    assert.deepEqual(topics, ['From Groq']);
  }
});
