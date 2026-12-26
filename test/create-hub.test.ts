import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import type { Ask } from '../server/ai-jobs.ts';
import type { Blueprint } from '../server/blueprints.ts';
import type { Content } from '../server/blueprint-text.ts';
import { contentGaps } from '../server/content-gaps.ts';
import { madeUpFigure } from '../server/idea-rules.ts';
import { questionIn, type Hub } from '../server/create-hub.ts';
import { asText, madeFrom, nameOf } from '../web/src/blueprint-text.ts';
import { startPostgresServer, startTestApp, TEST_ENV } from './harness.ts';
import { connectChannel } from './fake-google.ts';
import { fakeComments, type FakeThread } from './fake-comments.ts';
import { fakeChannel, fakeKeywords, fakeVideo, type FakeVideo } from './fake-youtube.ts';

const NOW = '2026-12-20T20:00:00Z', DAY = 86_400_000;
const SCOPES = 'https://www.googleapis.com/auth/yt-analytics.readonly https://www.googleapis.com/auth/youtube.force-ssl';
const mine = fakeChannel(1, '@agentdesk', 'Agent Desk'), stranger = fakeChannel(7, '@stranger', 'Stranger');
const rivals = [2, 3, 4].map((n) => fakeChannel(n, `@rival${n}`, `Rival ${n}`));
const before = (days: number) => new Date(Date.parse(NOW) - days * DAY).toISOString();
const HIT = 'I Let Claude Agents Run My Inbox', NEXT = 'Seven Robots That Cook Better Than You', MADE = 'Claude Skills Explained for Beginners';
const LONG = 'My inbox has grown so much that I cannot find anything in it';
const QUESTION = 'How do you connect Claude to Gmail?';

type Opts = { connected?: boolean; follow?: number; threads?: FakeThread[]; extra?: FakeVideo[]; env?: object; topics?: string[]; terms?: [string, number][] };
/** An app of the owner that follows three channels, on a stand-in YouTube, Google and Claude. */
async function app(t: TestContext, { connected = false, follow = 3, threads = [], extra = [], env = {}, topics = [], terms = [['claude skills', 12], ['Agent Desk', 40]] }: Opts = {}) {
  const plain = rivals.flatMap((c) => Array.from({ length: 6 }, (_, i) => fakeVideo(c, before(40 + i), { title: `Plain ${c.handle} ${i}`, views: 1_000, likes: 50 })));
  const next = fakeVideo(stranger, before(20), { title: NEXT, views: 900 }), own = fakeVideo(mine, before(9), { id: 'mineeeeeeee', title: MADE, views: 9_000 });
  const uploads = [own, next, ...plain, fakeVideo(rivals[0], before(5), { title: HIT, views: 40_000, likes: 2_000 }), ...extra];
  const youtube = fakeKeywords({ channels: [mine, stranger, ...rivals], uploads }), comments = fakeComments(threads, mine);
  const rows = (list: [string, number][]) => ({ columnHeaders: [{ name: 'insightTrafficSourceDetail' }, { name: 'views' }, { name: 'estimatedMinutesWatched' }], rows: list.map((r) => [...r, 1]) });
  const h = await startTestApp({
    now: NOW, env: { ...TEST_ENV, YOUTUBE_OAUTH_CLIENT_ID: 'desk-client', YOUTUBE_OAUTH_CLIENT_SECRET: 'desk-secret', ...env },
    fixtures: (url, init) => {
      if (url.href === 'https://oauth2.googleapis.com/token') return { access_token: 'access', refresh_token: 'refresh', expires_in: 3599, scope: SCOPES };
      if (url.href.startsWith('https://oauth2.googleapis.com/revoke')) return {};
      if (url.origin === 'https://youtubeanalytics.googleapis.com') return url.searchParams.get('dimensions') !== 'insightTrafficSourceDetail' ? {} : rows(url.searchParams.get('filters')?.endsWith('RELATED_VIDEO') ? [[own.id, 50], [next.id, 30]] : terms);
      return comments(url, init) ?? youtube(url.searchParams.get('mine') ? new URL(url.href.replace('mine=true', 'id=' + mine.id)) : url, init);
    },
  });
  t.after(h.close);
  for (const c of rivals.slice(0, follow)) assert.equal((await h.send('POST', '/api/channels', { input: c.handle })).status, 201);
  await h.app.jobs.run('hourly');
  await h.app.ai.seen();
  if (connected) { await connectChannel(h); await h.app.jobs.run('hourly'); await h.app.ai.seen(); }
  await h.send('POST', '/api/settings/topics', { topics });
  const hub = async (): Promise<Hub> => (await h.get('/api/ai/create')).body;
  const section = async (id: string) => (await hub()).sections.find((s) => s.id === id);
  const make = (body: object) => h.send('POST', '/api/ai/blueprint', body);
  const read = async (id: number): Promise<Blueprint> => (await h.get('/api/ai/blueprints/' + id)).body;
  const list = async (): Promise<{ blueprints: Blueprint[]; more: boolean }> => (await h.get('/api/ai/blueprints')).body;
  /** Lets Claude answer until the question for a blueprint had its turn; gives what it was asked. */
  async function answer(extra: object = {}) {
    for (;;) {
      let asked: Parameters<Ask>[0] | undefined;
      assert.ok(await h.app.ai.work(async (q) => {
        if (!JSON.parse(q.user).myBestTitles) throw new Error('not this one');
        asked = q;
        return { ...PLAN, ...extra };
      }), 'a question waits');
      if (asked) return { system: asked.system, data: JSON.parse(asked.user) };
    }
  }
  const searches = () => h.calls.filter((c) => c.url.includes('/youtube/v3/search')).length;
  return { h, hub, section, make, read, list, answer, searches, own, next };
}
const titled = (...titles: string[]) => titles.map((title) => ({ title, why: 'Says what you get.' }));
const PLAN = {
  titles: titled('Connect Claude to Gmail in 10 Minutes', 'Your First Email Agent, Step by Step', 'Let Claude Sort Your Inbox Safely', 'What Should an Email Agent Never Do?', 'Claude and Gmail: The Simple Way'),
  hook: 'Your inbox can sort itself. Here is how.',
  outline: [{ part: 'Hook', points: ['Show the sorted inbox'] }, { part: 'Connect', points: ['Open the settings', 'Show your own result'] }],
  description: { hook: 'Connect Claude to Gmail.', about: 'You see each step.', heading: 'In this video:', moments: ['Connecting'], closing: 'Start small.', ask: 'Like and subscribe for more.' },
  hashtags: ['claude', 'gmail', 'AIAgents', 'email'], tags: Array.from({ length: 12 }, (_, i) => `claude gmail ${i}`), thumbnail: { scene: 'An inbox at zero.', words: 'INBOX ZERO' },
};

test('a new channel sees no empty section, only why each is hidden, and nothing is searched or asked', async (t) => {
  const { h, hub, searches } = await app(t, { follow: 0 });
  const { sections, hidden } = await hub();
  assert.deepEqual([sections, hidden.length], [[], 8]);
  assert.equal(hidden.filter((x) => /Connect your channel to Google/.test(x.why)).length, 2);
  assert.ok(hidden.every((x) => x.why.length > 20));
  assert.deepEqual([searches(), (await h.app.store.all('SELECT id FROM ai_jobs WHERE kind = $1', ['blueprint'])).length], [0, 0]);
});

test('each section shows what it stands on, names its source, and opening the page costs no search', async (t) => {
  const thread: FakeThread = { id: 'ask1', author: '@sam', channelId: stranger.id, text: `Love it! ${QUESTION}`, video: 'mineeeeeeee', on: mine.id, replies: [] };
  const { h, hub, searches } = await app(t, { connected: true, threads: [thread, { ...thread, id: 'nice', text: 'Great video, thanks' }, { ...thread, id: 'me', text: 'What do you want next?', channelId: mine.id }],
    extra: rivals.map((c, i) => fakeVideo(c, before(3 + i), { title: `Gemini Robotics is here ${i}`, views: 1_100, likes: 50 })) });
  const spent = searches(), page = await hub(), of = (id: string) => page.sections.find((s) => s.id === id)?.items ?? [];
  assert.equal(searches(), spent);
  assert.ok(page.sections.every((s) => /^From /.test(s.source) && s.items.length > 0));
  assert.deepEqual(of('audience').map((i) => [i.title, i.link, i.start]), [[QUESTION, 'https://www.youtube.com/watch?v=mineeeeeeee&lc=ask1', { kind: 'question', id: 'ask1' }]]);
  assert.match(of('viral')[0].detail, /^Rival 2: 40,000 views, 40 times its usual$/);
  assert.equal(of('viral')[0].title, HIT);
  assert.deepEqual(of('search-terms').map((i) => [i.title, i.detail]), [['claude skills', 'Brought you 12 views in 28 days']], "my channel's own name is no idea");
  assert.deepEqual(of('traffic').map((i) => [i.title, i.detail]), [[NEXT, 'Stranger: sent you 30 views in 28 days']], 'my own videos are left out');
  assert.deepEqual(of('gaps').map((i) => [i.title, i.start]), [['gemini robotics', { kind: 'gap', text: 'gemini robotics' }]]);
  assert.match(of('gaps')[0].detail, /^3 channels: Rival \d, Rival \d, Rival \d/);
  assert.ok(!(await h.app.store.all<{ payload: string }>('SELECT payload FROM keyword_cache')).some((r) => r.payload.includes('connect Claude')), 'comments are kept nowhere');
});

test('evergreen: older videos that still get views, once they were counted for some days', async (t) => {
  const old = fakeVideo(rivals[0], before(300), { title: 'How Agents Really Work', views: 300_000, likes: 9_000 }), dead = fakeVideo(rivals[1], before(300), { title: 'Old news about agents', views: 300_000, likes: 9_000 });
  const { h, section } = await app(t, { extra: [old, dead] });
  assert.equal(await section('evergreen'), undefined, 'one count says nothing yet');
  for (let i = 0; i < 4; i++) { h.clock.advance(DAY); old.views += 800; dead.views -= 9_000; await h.app.jobs.run('hourly'); }
  assert.deepEqual((await section('evergreen'))!.items.map((i) => [i.title, i.detail]), [['How Agents Really Work', 'Rival 2: still about 800 views a day, 10 months after it came out']]);
});

test("trends and the topic of the day come from my keywords and last night's ideas", async (t) => {
  const { h, section } = await app(t);
  const score = JSON.stringify({ keyword: 'claude cowork', rare: false, demand: 60 });
  await h.app.store.run('INSERT INTO channel_keywords (channel_id, keyword, saved_at, score) VALUES ($1, $2, $3, $4)', [mine.id, 'claude cowork', NOW, score]);
  await h.app.store.run("INSERT INTO rising_keywords (kind, keyword, video_ids, ids_at, first_at) VALUES ('niche', 'claude cowork', '[\"a\"]', $1, $2)", [NOW, before(10)]);
  let views = 0;
  for (let d = 9; d >= 0; d--) await h.app.store.run('INSERT INTO rising_views (video_id, day, views, published_at, taken_at) VALUES ($1, $2, $3, $4, $5)', ['a', before(d).slice(0, 10), views += d > 6 ? 2_400 : 4_800, before(200), before(d)]);
  assert.deepEqual((await section('trends'))!.items.map((i) => [i.title, i.detail]), [['claude cowork', '+100% views per hour against 7 days ago, now 200 an hour']]);

  await h.app.store.exec(`INSERT INTO idea_runs (id, channel_id, job_id, kind, made_at, settled) VALUES (5, '${mine.id}', 999, 'daily', '${NOW}', 1);
    INSERT INTO video_ideas (id, run_id, channel_id, title, angle, why, phrase, type, sources, prediction) VALUES (8, 5, '${mine.id}', 'First idea', 'Shows it.', '', '', 'long', '[]', 'low'), (9, 5, '${mine.id}', 'Better idea', 'Shows more.', '', 'agents', 'short', '[]', 'high');`);
  const [item, ...more] = (await section('topic-of-the-day'))!.items;
  assert.deepEqual([item.title, item.start, more], ['Better idea', { kind: 'idea', id: '9' }, []]);
});

test('one section that cannot be read leaves the others', async (t) => {
  const { h, hub } = await app(t, { connected: true });
  await h.app.store.exec('ALTER TABLE rising_views RENAME TO away');
  const { sections, hidden } = await hub();
  assert.match(hidden.find((x) => /Trends/.test(x.title))!.why, /could not be read just now/);
  assert.ok(sections.some((s) => s.id === 'viral'));
});

test('Preview makes a blueprint once; it is saved, edited, and never overwritten from an old window', async (t) => {
  const { h, section, make, read, list, answer, searches } = await app(t), spent = searches();
  const { start } = (await section('viral'))!.items[0];
  const made = await make(start), id: number = made.body.blueprint;
  assert.equal(made.status, 202);
  assert.deepEqual([(await make(start)).body.blueprint, (await section('viral'))!.items[0].blueprint], [id, id], 'the same start opens the one that waits');
  const waiting = await read(id);
  assert.deepEqual([waiting.content, waiting.job?.state, waiting.about, waiting.type], [null, 'waiting', HIT, 'long']);
  const { data, system } = await answer({ titles: titled(HIT + '!', 'I Saved $500 With Email Agents', ...PLAN.titles.map((x) => x.title)), hook: `Seen "${HIT}"? It got 40 times the views. Your inbox can sort itself.` });
  assert.equal(searches(), spent);
  assert.equal(data.remix.title, HIT);
  assert.ok(data.avoid.includes(MADE));
  assert.ok(!system.includes(HIT), 'titles of others are data, never instructions');

  const { content, version, job } = await read(id) as Blueprint & { content: Content };
  assert.deepEqual([content.titles.length, content.titles.includes(content.title), version, job], [5, true, 1, null]);
  assert.ok(!content.titles.some((x) => x.includes(HIT) || x.includes('$')), 'no copy and no made-up result');
  assert.equal(content.hook, 'Your inbox can sort itself.');
  assert.equal(content.outline, '1. Hook\n- Show the sorted inbox\n\n2. Connect\n- Open the settings\n- Show your own result');
  assert.match(content.description, /^Connect Claude to Gmail\.\n\nYou see each step\.\n\nIn this video:\n• Connecting\n[^]*#claude #gmail #aiagents$/);
  assert.deepEqual([content.tags.length, content.thumbnail], [12, 'An inbox at zero.\nWords on it: INBOX ZERO']);

  const save = (body: object, to = id) => h.send('POST', '/api/ai/blueprints/' + to, body), edited = { ...content, title: 'Mine now', outline: '1. My way' };
  const saved = await save({ content: edited, seen: 1 });
  assert.deepEqual([saved.status, saved.body.version, saved.body.content], [200, 2, edited]);
  const late = await save({ content, seen: 1 });
  assert.deepEqual([late.status, /another window/.test(late.body.error)], [400, true]);
  for (const body of [{ content: { ...content, hook: 5 }, seen: 2 }, { content: { ...content, title: 'x'.repeat(201) }, seen: 2 }, { content }, { seen: 2 }]) assert.equal((await save(body)).status, 400);
  assert.equal((await save({ content, seen: 1 }, 999)).status, 404);
  assert.deepEqual((await list()).blueprints.map((b) => b.content?.title), ['Mine now']);
  assert.equal((await h.send('DELETE', '/api/ai/blueprints/' + id)).status, 204);
  assert.deepEqual([(await h.get('/api/ai/blueprints/' + id)).status, (await list()).blueprints, (await h.send('DELETE', '/api/ai/blueprints/' + id)).status], [404, [], 404]);
});

test('my own idea: asked once while it waits, again when I want another plan, and again after a failure', async (t) => {
  const { h, make, read, answer } = await app(t);
  const idea = { kind: 'own', text: 'Email agents for teachers', type: 'short' };
  const first = (await make(idea)).body.blueprint;
  assert.equal((await make(idea)).body.blueprint, first);
  const { data, system } = await answer();
  assert.deepEqual([data.idea, data.type], [idea.text, 'short']);
  assert.match(system, /Short of at most 60 seconds/);
  assert.equal((await read(first)).content!.titles.length, 5);
  const second = (await make(idea)).body.blueprint;
  assert.notEqual(second, first);
  while (await h.app.ai.work(async () => { throw new Error('Your plan has ended'); }));
  assert.deepEqual([(await read(second)).job?.state, (await read(second)).job?.error], ['failed', 'Your plan has ended']);
  assert.notEqual((await make(idea)).body.blueprint, second);
  for (const body of [{}, { kind: 'other' }, { kind: 'own' }, { kind: 'own', text: 'x'.repeat(1_001) }, { kind: 'idea', id: '77' }, { kind: 'gap', text: 'no gap' }, { kind: 'question', id: '../x' }, { kind: 'keyword' }, { ...idea, type: 'other' }]) assert.equal((await make(body)).status, 400, JSON.stringify(body));
});

test('"Surprise me" takes my topics in turn', async (t) => {
  const none = await app(t);
  assert.match((await none.make({ kind: 'topic' })).body.error, /no topics yet/);
  const { h, hub, make, read, answer } = await app(t, { topics: ['ai agents', 'chatbots'] });
  assert.deepEqual((await hub()).topics, ['ai agents', 'chatbots']);
  const got: (string | null)[] = [];
  for (let i = 0; i < 3; i++) {
    const { blueprint } = (await make({ kind: 'topic' })).body;
    got.push((await read(blueprint)).about);
    const { data } = await answer();
    assert.equal(data.topic, got[i]);
    if (i) assert.ok(data.avoid.includes((await read(blueprint - 1)).content!.title), 'an earlier plan is not made again');
  }
  assert.deepEqual(got, ['ai agents', 'chatbots', 'ai agents']);
  const open = (await make({ kind: 'topic' })).body.blueprint;
  assert.equal((await make({ kind: 'topic' })).body.blueprint, open, 'not asked twice while one waits');
  while (await h.app.ai.work(async () => { throw new Error('Your plan has ended'); }));
  const again = (await make({ kind: 'topic', text: 'chatbots' })).body.blueprint;
  assert.deepEqual([again !== open, (await read(again)).about], [true, 'chatbots'], 'the same topic after a failure');
});

test('what only my connection gives goes with it, and what others wrote after 30 days; my plans stay', async (t) => {
  const pg = await startPostgresServer(); // over the network, as on the live site
  t.after(pg.close);
  const thread: FakeThread = { id: 'ask1', author: '@sam', text: `${QUESTION} ${LONG}`, video: 'mineeeeeeee', on: mine.id, replies: [] };
  const { h, make, read, list, answer, section, next } = await app(t, { connected: true, threads: [thread], env: { DATABASE_URL: pg.url } });
  const ids: number[] = [];
  for (const start of [{ kind: 'question', id: 'ask1' }, { kind: 'traffic', id: next.id }, (await section('viral'))!.items[0].start]) {
    ids.push((await make(start)).body.blueprint);
    await answer({ hook: `${start.kind === 'question' ? LONG : 'Go'}. Start here.` });
    if (start.kind !== 'traffic') assert.ok((await read(ids.at(-1)!)).content!.title);
  }
  const { data } = JSON.parse((await h.app.store.all<{ input: string }>("SELECT input FROM ai_jobs WHERE kind = 'blueprint' ORDER BY id"))[0].input);
  assert.deepEqual([data.question, data.under], [`${QUESTION} ${LONG}`, MADE]);
  assert.equal((await read(ids[0])).content!.hook, 'Start here.', "a viewer's sentence is not kept");
  assert.deepEqual((await h.app.store.all<{ private: number }>("SELECT private FROM ai_jobs WHERE kind = 'blueprint' ORDER BY id")).map((r) => r.private), [1, 1, 0]);
  const waiting = (await make({ kind: 'search-term', text: 'claude skills' })).body.blueprint;
  assert.equal((await h.send('DELETE', '/api/analytics/connection')).status, 204);
  assert.deepEqual((await list()).blueprints.map((b) => [b.id, b.about, b.sourceId === null, b.content !== null]), [[ids[2], HIT, false, true], [ids[1], null, true, true], [ids[0], null, true, true]]);
  assert.equal((await h.get('/api/ai/blueprints/' + waiting)).status, 404);
  assert.equal((await make({ kind: 'search-term', text: 'claude skills' })).status, 403);

  h.clock.advance(31 * DAY);
  await h.app.jobs.run('daily');
  assert.deepEqual((await list()).blueprints.map((b) => [b.about, b.content!.title === '']), [[null, false], [null, false], [null, false]]);
  assert.doesNotMatch(JSON.stringify(await h.app.store.all('SELECT * FROM blueprints')), new RegExp(HIT));
});

test('content gaps: 3 channels, 30 days, not mine, and one topic once', () => {
  const video = (channel: string, title: string, more: object = {}) => ({ id: channel + title, title, tags: [] as string[], channelId: channel, channelTitle: channel.toUpperCase(), publishedAt: before(2), outlierScore: 1, ...more });
  const of = (...videos: ReturnType<typeof video>[]) => contentGaps(videos, 'me', new Date(NOW)).map((g) => [g.topic, g.channels.length]);
  const three = [video('a', 'Claude Skills are here'), video('b', 'My best Claude Skill'), video('c', 'Why claude skills matter')];
  assert.deepEqual(of(...three), [['claude skills', 3]]);
  assert.deepEqual(of(...three.slice(1)), [], 'two channels are no gap');
  assert.deepEqual(of(...three.slice(1), video('a', 'Claude Skills are here', { publishedAt: before(31) })), [], 'older than 30 days');
  assert.deepEqual(of(...three, video('me', 'A Claude skill for teachers', { publishedAt: before(200) })), [], 'I have it');
  assert.deepEqual(of(...three, video('me', 'Something', { tags: ['claude skills'] })), [], 'I have it as a tag');
  assert.deepEqual(of(...three, video('me', 'Skills that Claude has')), [], 'I have it in other words');
  assert.deepEqual(of(...['a', 'b', 'c'].map((c) => video(c, `The best free guide ${c}`))), [], 'words that name no topic');
  assert.deepEqual(of(...['a', 'b', 'c'].map((c, i) => video(c, `Sora ${['made', 'against', 'versus'][i]} ${c}x`, { tags: i ? [] : ['sora'] }))), [['sora', 3]], 'one word counts when somebody has it as a tag');
  assert.deepEqual(of(...['a', 'b', 'c'].map((c) => video(c, `GPT 6 ${c}`))), [['gpt 6', 3]]);
});

test('a question in a comment', () => {
  const asks: [string, string | null][] = [
    ['Great! Which model do you use?', 'Which model do you use?'], ['how do i install this', 'how do i install this'], ['Nice video', null], ['What?', null], ['wow what a video', null],
    ['See https://x.y/?a=b for more', null], ['Paano po ito gamitin? 😀', 'Paano po ito gamitin?'], ['Thanks\nCan you show Excel next.', 'Can you show Excel next.'],
    ['What is great about this is the pace.', null], ['Can I use e.g. Gmail with this? Thanks', 'Can I use e.g. Gmail with this?'],
  ];
  for (const [comment, question] of asks) assert.equal(questionIn(comment)?.replace(/ 😀$/, '') ?? null, question, comment);
});

test('the page says what a blueprint was made from, and copies all of it', () => {
  const content: Content = { title: 'Mine', titles: [], hook: 'Go.', outline: '', description: 'D', tags: ['a', 'b'], thumbnail: '' };
  assert.equal(madeFrom({ kind: 'question', about: QUESTION }), `From a viewer's question “${QUESTION}”`);
  assert.deepEqual([nameOf({ kind: 'video', about: null, content }), nameOf({ kind: 'video', about: HIT, content: null }), nameOf({ kind: 'video', about: null, content: null })], ['Mine', HIT, "A plan from somebody's video"]);
  assert.equal(asText(content), 'Title\nMine\n\nHook\nGo.\n\nDescription\nD\n\nTags\na, b');
});

test('an amount is only known when I said all of it', () => {
  const madeUp = madeUpFigure('Tools under $5, twice as fast, 10x growth');
  assert.deepEqual(['Pay $5.', 'I earned $5,000', 'Only $5 and then $90', 'It gives 10x', 'It gives 100x', 'GPT 6 is here'].map(madeUp), [false, true, true, false, true, false]);
});
