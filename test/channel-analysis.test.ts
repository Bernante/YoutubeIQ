import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import type { Ask } from '../server/ai-jobs.ts';
import { analysisFrom, factsOf, MAX_LINE, resultText, verdictOf, type AnalysisData } from '../server/analysis-rules.ts';
import type { Analysis } from '../server/channel-analysis.ts';
import { startPostgresServer, startTestApp, TEST_ENV } from './harness.ts';
import { connectChannel } from './fake-google.ts';
import { fakeChannel, fakeKeywords, fakeVideo, type FakeVideo } from './fake-youtube.ts';

const NOW = '2026-12-20T20:00:00Z', DAY = 86_400_000;
const SCOPES = 'https://www.googleapis.com/auth/yt-analytics.readonly https://www.googleapis.com/auth/youtube.force-ssl';
const mine = fakeChannel(1, '@agentdesk', 'Agent Desk'), rival = fakeChannel(2, '@rival', 'Rival'), others = fakeChannel(3, '@before', 'Before');
const before = (days: number) => new Date(Date.parse(NOW) - days * DAY).toISOString();
const PATH = '/api/ai/analysis', LINES = PATH + '/lines';

/** 8 long tutorials with 1,000 views, 4 long tests with 3,000, 1 Short, all old enough; and one from yesterday. */
const usual = (): FakeVideo[] => [
  ...Array.from({ length: 8 }, (_, i) => fakeVideo(mine, before(20 + i), { title: `Claude Skills Tutorial Part ${i + 1}`, views: 1_000, tags: ['claude'], description: 'For people who never coded.' })),
  ...Array.from({ length: 4 }, (_, i) => fakeVideo(mine, before(40 + i), { title: `I Tested Agent Number ${i + 1}`, views: 3_000 })),
  fakeVideo(mine, before(30), { title: 'One Quick Tip', views: 500, durationSec: 40 }), fakeVideo(mine, before(1), { title: 'I Tested Agent Number 5', views: 10 }),
];
type Table = Record<string, [string, number][]>;
const AUDIENCE: Table = { ageGroup: [['age25-34', 61.4], ['age18-24', 38.6]], gender: [['male', 80], ['female', 20]], country: [['PH', 700], ['US', 300]], subscribedStatus: [['UNSUBSCRIBED', 900], ['SUBSCRIBED', 100]], insightTrafficSourceType: [['YT_SEARCH', 600], ['SHORTS', 400]], insightTrafficSourceDetail: [['claude skills', 90]] };

/** An app of the owner on a stand-in YouTube, Google and Claude. `numbers`: what YouTube Analytics says, by dimension. */
async function app(t: TestContext, { videos = usual(), numbers = AUDIENCE, connected = false, env = {} }: { videos?: FakeVideo[]; numbers?: Table; connected?: boolean; env?: object } = {}) {
  const google = { numbers, down: '' };
  const hits = Array.from({ length: 6 }, (_, i) => fakeVideo(rival, before(40 + i), { title: `Plain ${i}`, views: 1_000, likes: 50 }));
  const youtube = fakeKeywords({ channels: [mine, rival, others], uploads: [...videos, ...hits, fakeVideo(rival, before(5), { title: 'I Let Agents Run My Inbox', views: 40_000, likes: 2_000 })] });
  const h = await startTestApp({
    now: NOW, env: { ...TEST_ENV, YOUTUBE_OAUTH_CLIENT_ID: 'desk-client', YOUTUBE_OAUTH_CLIENT_SECRET: 'desk-secret', ...env },
    fixtures: (url, init) => {
      if (url.href === 'https://oauth2.googleapis.com/token') return { access_token: 'access', refresh_token: 'refresh', expires_in: 3599, scope: SCOPES };
      if (url.href.startsWith('https://oauth2.googleapis.com/revoke')) return {};
      if (url.origin === 'https://youtubeanalytics.googleapis.com') {
        const by = url.searchParams.get('dimensions')!, metric = url.searchParams.get('metrics')!.split(',');
        if (by === google.down) return Response.json({ error: { message: 'no such report' } }, { status: 400 });
        return { columnHeaders: [by, ...metric].map((name) => ({ name })), rows: (google.numbers[by] ?? []).map(([name, x]) => [name, ...metric.map(() => x)]) };
      }
      return youtube(url.searchParams.get('mine') ? new URL(url.href.replace('mine=true', 'id=' + mine.id)) : url, init);
    },
  });
  t.after(h.close);
  await h.app.ai.seen();
  if (connected) { await connectChannel(h); await h.app.settled(); await h.app.store.run('DELETE FROM ai_jobs'); }
  const read = async (): Promise<Analysis> => (await h.get(PATH)).body;
  const ask = () => h.send('POST', PATH, {});
  /** Lets Claude answer until the question for the analysis had its turn; gives what it was asked. */
  async function answer(make: (n: (title: string) => number, data: AnalysisData) => object) {
    for (;;) {
      let asked: Parameters<Ask>[0] | undefined;
      assert.ok(await h.app.ai.work(async (q) => {
        const data = JSON.parse(q.user) as AnalysisData;
        if (!data.facts) throw new Error('not this one');
        asked = q;
        return { positioning: [], audience: [], formats: [], ...make((title) => data.videos.find((v) => v.title === title)!.n, data) };
      }), 'a question waits');
      if (asked) return { system: asked.system, data: JSON.parse(asked.user) as AnalysisData };
    }
  }
  const questions = async (kind = 'channel-analysis') => h.app.store.all<{ id: number; state: string; private: number }>('SELECT id, state, private FROM ai_jobs WHERE kind = $1 ORDER BY id', [kind]);
  return { h, google, read, ask, answer, questions };
}
const named = (data: AnalysisData, word: string) => data.videos.filter((v) => v.title.includes(word)).map((v) => v.n);
const fact = (data: AnalysisData, word: string) => data.facts.filter((f) => f.text.includes(word)).map((f) => f.n);
const ABOUT = 'Shows how to use Claude without coding, step by step.', TESTS = 'Tests of one agent on a real job', TUTORIALS = 'Tutorials in parts about one tool';
const good = (_: unknown, data: AnalysisData) => ({
  positioning: [{ text: ABOUT, videos: named(data, 'Tutorial'), facts: [] }],
  audience: [{ text: 'Made for people who never wrote code.', videos: named(data, 'Tutorial'), facts: [] }, ...(fact(data, 'Countries').length ? [{ text: 'Most viewers live in the Philippines.', videos: [], facts: fact(data, 'Countries') }] : [])],
  formats: [{ text: TUTORIALS, type: 'long', videos: named(data, 'Tutorial') }, { text: TESTS, type: 'long', videos: named(data, 'Tested') }],
});
const texts = (a: Analysis) => a.lines.map((l) => l.text);

test('the analysis says what each line rests on, and every number is counted by our code', async (t) => {
  const { read, ask, answer, questions } = await app(t, { connected: true });
  const asked = await ask();
  assert.deepEqual([asked.status, asked.body.job.state, (await ask()).body.job.id === asked.body.job.id, (await questions()).length], [202, 'waiting', true, 1], 'one question at a time');
  const { data, system } = await answer(good);
  assert.deepEqual([data.videos.length, data.videos.find((v) => v.title === 'I Tested Agent Number 1')!.timesUsual], [14, 3]);
  assert.ok(data.facts.some((f) => f.text === 'Countries, share of the views in the last 90 days: Philippines (70%), United States (30%).'), JSON.stringify(data.facts));
  assert.ok(!system.includes('Claude Skills Tutorial'), 'titles are data, never instructions');
  const now = await read();
  assert.equal(now.job, null);
  assert.deepEqual(now.lines.map((l) => [l.section, l.text, l.mine]), [
    ['positioning', ABOUT, false], ['audience', 'Made for people who never wrote code.', false], ['audience', 'Most viewers live in the Philippines.', false], ['formats', TESTS, false], ['formats', TUTORIALS, false],
  ], 'the format that did best comes first');
  assert.deepEqual([now.lines[0].basis!.count, now.lines[0].basis!.of, now.lines[0].basis!.videos.length], [8, 14, 3]);
  assert.match(now.lines[2].basis!.facts[0], /Philippines \(70%\)/);
  const best = now.lines[3].basis!.result!;
  assert.deepEqual([best, verdictOf(best)], [{ type: 'long', settled: 4, views: 3_000, usual: 1_000 }, 'better'], 'the one from yesterday is too new to count');
  assert.equal(resultText(best), '4 long videos of this kind that are at least 7 days old usually get 3,000 views: 3 times the usual of your long videos (1,000).');
  assert.deepEqual([now.madeFrom, now.left], [{ videos: 14, at: '2026-12-20T20:00:00.000Z' }, 0]);
});

test('what stands on nothing, or has a number nobody gave, is left out and counted', () => {
  const videos = Array.from({ length: 10 }, (_, i) => ({ n: i + 1, id: 'v' + i, title: i ? `5 Tools for Teachers ${i}` : 'Hello', type: i < 8 ? 'long' as const : 'short' as const, length: '8:00', views: 100, daysOld: i === 1 ? 2 : 30, timesUsual: 1, tags: [], description: '' }));
  const data: AnalysisData = { channel: 'x', videos, usual: { long: 100, short: null }, facts: [{ n: 1, text: '8 long', private: false }, { n: 2, text: 'Countries: 70%', private: true }], owner: [], removed: [] };
  const from = (answer: object) => analysisFrom({ positioning: [], audience: [], formats: [], ...answer }, data);
  const line = (text: string, videos: number[], facts: number[] = []) => ({ text, videos, facts });
  assert.deepEqual(from({ positioning: [line('Two videos', [1, 2, 2]), line('Unknown ones', [77, 78, 79]), line('A fact alone', [], [2])] }), { lines: [], left: 3 });
  assert.deepEqual(from({ audience: [line('70% are men', [1, 2, 3], [2]), line('Teachers, three times the usual views', [2, 3, 4]), line('5 in 10 are teachers', [2, 3, 4]), line('Only 8 long ones', [], [1])] }), { lines: [], left: 4 });
  assert.deepEqual(from({ positioning: [line('Lists of 5 tools for teachers', [2, 3, 4]), line('Tools for countries', [2, 3, 4])] }).lines.map((l) => [l.text, l.private]), [['Lists of 5 tools for teachers', false], ['Tools for countries', true]], 'a number from my own titles is no statistic');
  assert.deepEqual(from({ audience: [line('Mostly from one country', [], [2]), line('Men abroad', [2, 3, 4])] }).lines.map((l) => l.private), [true, true], 'also when the AI does not say that it has it from my Analytics');
  assert.deepEqual(from({ positioning: [line('Tools for teachers', [2, 3, 4], [1, 2])] }).lines.map((l) => [l.private, l.basis.facts]), [[false, ['8 long']]], 'who watches is no reason for what the channel is');
  const [few] = from({ formats: [{ text: 'Lists', type: 'long', videos: [2, 3, 4, 9] }] }).lines;
  assert.deepEqual([few.basis.count, few.basis.result, verdictOf(few.basis.result)], [3, { type: 'long', settled: 2, views: null, usual: 100 }, 'unknown'], 'a Short is no long video');
  assert.match(resultText(few.basis.result!), /^Too little data to say how well they do: 2 .* it takes 3\.$/);
  assert.match(resultText({ type: 'short', settled: 4, views: 10, usual: null }), /^Too little data to compare/);
  assert.deepEqual(from({ formats: [{ text: 'Shorts', type: 'short', videos: [9, 10] }] }), { lines: [], left: 1 });
});

test('with too little data it says so instead of concluding', async (t) => {
  const few = await app(t, { videos: usual().slice(0, 4) });
  const refused = await few.ask();
  assert.deepEqual([refused.status, (await few.questions()).length], [400, 0]);
  assert.match(refused.body.error, /takes 5 public videos.*has 4/);

  const quiet = await app(t, { connected: true, numbers: { ...AUDIENCE, insightTrafficSourceType: [['YT_SEARCH', 60]] } });
  await quiet.ask();
  const { data } = await quiet.answer(good);
  assert.ok(data.facts.every((f) => !f.private), 'no shares of 60 views');
  assert.match((await quiet.read()).notes.join(' '), /fewer than 100 views in the last 90 days/);

  const off = await app(t);
  await off.ask();
  await off.answer(good);
  assert.match((await off.read()).notes.join(' '), /not connected to Google/);
  assert.equal((await off.questions())[0].private, 0);
});

test('one Analytics report that fails leaves the others', async (t) => {
  const { google, read, ask, answer } = await app(t, { connected: true });
  google.down = 'ageGroup';
  await ask();
  const { data } = await answer(good);
  assert.deepEqual([fact(data, 'Ages').length, fact(data, 'Countries').length], [0, 1]);
  assert.match((await read()).notes.join(' '), /ages could not be read/);
});

test('I can change, add and take away every line; running it again keeps all of that', async (t) => {
  const { h, read, ask, answer } = await app(t);
  await ask();
  await answer(good);
  const [about, audience, tests] = (await read()).lines, MINE = 'Claude for teachers, nothing else.';
  const change = (id: number, body: object) => h.send('POST', `${LINES}/${id}`, body);
  const changed = await change(about.id, { text: `  ${MINE} `, was: ABOUT });
  assert.deepEqual([changed.status, changed.body.lines[0].text, changed.body.lines[0].mine, changed.body.lines[0].basis.count], [200, MINE, true, 8]);
  assert.match((await change(about.id, { text: 'From an old window', was: ABOUT })).body.error, /changed in another window/);
  assert.equal((await h.send('POST', LINES, { section: 'audience', text: 'Teachers in small schools' })).status, 201);
  assert.deepEqual((await change(tests.id, { removed: true })).body.removed.map((l: { text: string }) => l.text), [TESTS]);
  for (const [id, body, status] of [[999, { removed: true }, 404], [audience.id, { text: ' ', was: audience.text }, 400], [audience.id, { text: 'x'.repeat(MAX_LINE + 1), was: audience.text }, 400], [audience.id, {}, 400], [audience.id, { removed: 'yes' }, 400]] as const) assert.equal((await change(id, body)).status, status, JSON.stringify(body));
  for (const body of [{ section: 'other', text: 'x' }, { section: 'audience' }]) assert.equal((await h.send('POST', LINES, body)).status, 400);

  h.clock.advance(DAY);
  assert.equal((await ask()).status, 202);
  const { data } = await answer((n, d) => ({ ...good(n, d), positioning: [{ text: 'Claude for teachers and nothing else', videos: [1, 2, 3], facts: [] }, { text: 'New line about agents at work', videos: [1, 2, 3], facts: [] }, { text: ABOUT, videos: [1, 2, 3], facts: [] }] }));
  assert.deepEqual([data.owner, data.removed], [[{ section: 'positioning', text: MINE }, { section: 'audience', text: 'Teachers in small schools' }], [ABOUT, TESTS]]);
  const now = await read();
  assert.deepEqual(texts(now), [MINE, 'New line about agents at work', 'Teachers in small schools', 'Made for people who never wrote code.', TUTORIALS], 'mine first; no repeat of mine, none I took away, and not what I corrected');
  assert.deepEqual((await change(tests.id, { removed: false })).body.removed, []);
  assert.ok(texts(await read()).includes(TESTS));
});

test('a new answer with nothing in it, or a failed one, leaves the lines that are there', async (t) => {
  const { h, read, ask, answer } = await app(t);
  await ask();
  await answer(good);
  const had = texts(await read());
  await ask();
  await answer(() => ({ positioning: [{ text: 'Stands on nothing', videos: [], facts: [] }] }));
  const empty = await read();
  assert.deepEqual([texts(empty), empty.found, empty.left], [had, 0, 1]);
  await ask();
  await h.app.ai.work(async () => { throw new Error('Your plan has ended'); });
  const failed = await read();
  assert.deepEqual([texts(failed), failed.job?.state, failed.job?.error], [had, 'failed', 'Your plan has ended']);
  assert.equal((await ask()).body.job.state, 'waiting', 'and it can be asked again');
});

test('Daily Ideas and the coach get my version', async (t) => {
  const { h, read, ask, answer, questions } = await app(t, { connected: true });
  await h.send('POST', '/api/channels', { input: rival.handle });
  await h.app.jobs.run('hourly');
  await ask();
  await answer(good);
  const [about, , , tests] = (await read()).lines;
  await h.send('POST', `${LINES}/${about.id}`, { text: 'Claude for teachers.', was: ABOUT });
  const asked = async (path: string, body: object, is: string) => {
    assert.equal((await h.send('POST', path, body)).status, 202);
    for (;;) {
      let found: Parameters<Ask>[0] | undefined;
      assert.ok(await h.app.ai.work(async (q) => { if (JSON.parse(q.user)[is] === undefined) throw new Error('not this one'); found = q; throw new Error('enough'); }), 'a question waits');
      if (found) return { system: found.system, data: JSON.parse(found.user) };
    }
  };
  const idea = await asked('/api/ai/ideas', {}, 'myVideos');
  assert.deepEqual(idea.data.about.positioning, ['Claude for teachers.']);
  assert.ok(idea.data.about.audience.includes('Most viewers live in the Philippines.'));
  assert.deepEqual(idea.data.about.formats[0], { what: TESTS, result: 'better than usual' });
  assert.match(idea.system, /"about"/);
  assert.equal((await questions('ideas'))[0].private, 1, 'it holds what only the connection gives');

  await h.send('POST', `${LINES}/${tests.id}`, { removed: true });
  const said = await asked('/api/ai/chats', { text: 'What is my channel about?' }, 'question');
  assert.deepEqual(said.data.about, { positioning: ['Claude for teachers.'], audience: [], formats: [{ what: TUTORIALS, result: 'about as usual' }] }, 'without what only the connection gives: for that there is a lookup');
  assert.match(said.system, /"about" is/);
  assert.equal((await questions('coach'))[0].private, 0);
});

test('the coach can look up the whole analysis with the numbers behind it', async (t) => {
  const { h, ask, answer } = await app(t);
  const chat = (await h.send('POST', '/api/ai/chats', { text: 'What works?' })).body.id;
  const round = (make: () => object) => h.app.ai.work(async (q) => { data = JSON.parse(q.user); return make(); });
  let data: { lookups: { data: Record<string, any> }[] } | undefined;
  const wish = { lookups: [{ name: 'channel-analysis', id: '', phrase: '', days: 0, type: 'any' }], parts: [], proposals: [], scripts: [] };
  await round(() => wish);
  await h.get('/api/ai/chats/' + chat);
  await round(() => ({ lookups: [], parts: [{ kind: 'text', text: 'Nothing yet.', from: [] }], proposals: [], scripts: [] }));
  assert.match(data!.lookups[0].data.notAvailable, /no channel analysis yet/i);
  await h.get('/api/ai/chats/' + chat);

  await ask();
  await answer(good);
  await h.send('POST', '/api/ai/chats/' + chat, { text: 'And now?' });
  await round(() => wish);
  await h.get('/api/ai/chats/' + chat);
  await round(() => ({ lookups: [], parts: [{ kind: 'text', text: 'Tests get 3,000 views.', from: [1] }], proposals: [], scripts: [] }));
  assert.match(data!.lookups[0].data.formats[0].restsOn.join(' '), /3,000 views/);
  assert.equal((await h.get('/api/ai/chats/' + chat)).body.turns[1].answer.left, 0);
});

test('connecting a channel starts the first analysis by itself, and only the first', async (t) => {
  const { h, questions, answer, read } = await app(t);
  await connectChannel(h);
  await h.app.settled();
  assert.equal((await questions()).length, 1);
  await answer(good);
  assert.ok((await read()).lines.length > 3);
  await connectChannel(h);
  await h.app.settled();
  assert.equal((await questions()).length, 1);

  const small = await app(t, { videos: [] });
  await connectChannel(small.h);
  await small.h.app.settled();
  assert.deepEqual([(await small.questions()).length, (await small.read()).lines], [0, []]);
});

test('what rests on my Analytics goes with the connection; my own words stay', async (t) => {
  const { h, read, ask, answer, questions } = await app(t, { connected: true });
  await ask();
  await answer((n, d) => { const all = good(n, d); return { ...all, audience: [...all.audience, { text: 'Viewers find it with searches.', videos: [], facts: fact(d, 'Where') }] }; });
  assert.equal((await questions())[0].private, 1);
  const line = (await read()).lines.find((l) => l.text.startsWith('Most viewers'))!;
  await h.send('POST', `${LINES}/${line.id}`, { text: 'Filipinos who learn AI', was: line.text });
  await h.app.store.run("UPDATE accounts SET status = 'revoked'");
  const ended = await read();
  assert.deepEqual([ended.hidden, ended.lines.filter((l) => l.section === 'audience').map((l) => [l.text, l.basis?.facts.length ?? null])], [2, [['Filipinos who learn AI', null]]]);
  await h.app.store.run("UPDATE accounts SET status = 'ok'");
  assert.equal((await h.send('DELETE', '/api/analytics/connection')).status, 204);
  const gone = await read();
  assert.deepEqual([gone.hidden, gone.lines.length, (await questions()).length], [0, 4, 0]);
  assert.doesNotMatch(JSON.stringify(await h.app.store.all('SELECT * FROM channel_lines')), /Philippines|searches/);
});

test('a run without the Google connection leaves the lines that rest on my Analytics', async (t) => {
  const { h, read, ask, answer } = await app(t, { connected: true });
  await ask();
  await answer(good);
  await h.app.store.run("UPDATE accounts SET status = 'revoked'");
  await ask();
  await answer((n, d) => ({ ...good(n, d), audience: [] }));
  assert.equal((await read()).hidden, 2);
  await h.app.store.run("UPDATE accounts SET status = 'ok'");
  const now = await read();
  assert.deepEqual([now.hidden, texts(now).filter((x) => x === ABOUT).length, texts(now).includes('Most viewers live in the Philippines.')], [0, 1, true]);
});

test('after 30 days the lines stay without their numbers', async (t) => {
  const pg = await startPostgresServer(); // over the network, as on the live site
  t.after(pg.close);
  const { h, read, ask, answer } = await app(t, { env: { DATABASE_URL: pg.url } });
  await ask();
  h.clock.advance(20 * DAY); // the laptop was off
  await answer(good); // nobody opens the page: the daily job keeps it
  assert.equal((await h.app.jobs.run('daily')).status, 'ok');
  assert.ok((await read()).lines.every((l) => l.basis));
  h.clock.advance(11 * DAY); // 31 days after the numbers were read
  await h.app.jobs.run('daily');
  const { lines } = await read();
  assert.deepEqual([lines.length, lines.every((l) => l.basis === null)], [4, true]);
});

test('each channel has its own analysis, and only the owner may use it', async (t) => {
  const { h, read, ask, answer } = await app(t);
  await ask();
  await answer(good);
  const [line] = (await read()).lines;
  await h.app.store.run('UPDATE accounts SET channel_id = $1', [others.id]);
  assert.deepEqual([(await read()).lines, (await h.send('POST', `${LINES}/${line.id}`, { removed: true })).status], [[], 404]);
});

test('the facts are plain sentences with shares of what was counted', () => {
  assert.deepEqual(factsOf([{ type: 'long', views: 5, daysOld: 30 }, { type: 'short', views: 5, daysOld: 1 }]), ['1 of the 2 newest public videos is long, 1 is a Short.']);
});
