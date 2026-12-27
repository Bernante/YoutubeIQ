import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import type { Ask } from '../server/ai-jobs.ts';
import type { Chat, PickOption } from '../server/coach.ts';
import { checked, DONT_HAVE, numbersIn, type Part } from '../server/coach-rules.ts';
import { answerText, atWord, blocks } from '../web/src/coach-text.ts';
import { chatLink, parseRoute } from '../web/src/route.ts';
import { startPostgresServer, startTestApp, TEST_ENV } from './harness.ts';
import { connectChannel } from './fake-google.ts';
import { fakeComments, type FakeThread } from './fake-comments.ts';
import { fakeChannel, fakeKeywords, fakeVideo } from './fake-youtube.ts';

const NOW = '2026-12-20T20:00:00Z', DAY = 86_400_000;
const SCOPES = 'https://www.googleapis.com/auth/yt-analytics.readonly https://www.googleapis.com/auth/youtube.force-ssl';
const mine = fakeChannel(1, '@agentdesk', 'Agent Desk'), rival = fakeChannel(2, '@rival', 'Rival'), stranger = fakeChannel(7, '@stranger', 'Stranger');
const before = (days: number) => new Date(Date.parse(NOW) - days * DAY).toISOString();
const own = fakeVideo(mine, before(9), { id: 'mineeeeeeee', title: 'Claude Skills Explained', views: 9_137, likes: 400 });
const hit = fakeVideo(rival, before(5), { id: 'hittttttttt', title: 'I Let Agents Run My Inbox', views: 40_000, likes: 2_000 });
const LOOKUPS = ['channel-audit', 'my-videos', 'my-analytics', 'video', 'comments', 'calendar', 'best-time', 'milestones', 'competitors', 'channel-videos', 'outliers', 'keywords'];

const wish = (name: string, extra: object = {}) => ({ name, id: '', phrase: '', days: 28, type: 'any', ...extra });
const say = (text: string, from: number[] = [], kind: Part['kind'] = 'text'): Part => ({ kind, text, from });
const wants = (...lookups: object[]) => ({ lookups, parts: [] });
const says = (...parts: Part[]) => ({ lookups: [], parts });

/** An app of the owner on a stand-in YouTube, Google and Claude. */
async function app(t: TestContext, { connected = false, env = {} }: { connected?: boolean; env?: object } = {}) {
  const plain = Array.from({ length: 6 }, (_, i) => fakeVideo(rival, before(40 + i), { title: `Plain ${i}`, views: 1_000, likes: 50 }));
  const youtube = fakeKeywords({ channels: [mine, rival, stranger], uploads: [own, hit, ...plain, fakeVideo(stranger, before(20), { title: 'Agents for claude skills', views: 900 })] });
  const thread: FakeThread = { id: 'ask1', author: '@sam', text: 'How do I connect it?', video: own.id, on: mine.id, replies: [] }, comments = fakeComments([thread], mine);
  const h = await startTestApp({
    now: NOW, env: { ...TEST_ENV, YOUTUBE_OAUTH_CLIENT_ID: 'desk-client', YOUTUBE_OAUTH_CLIENT_SECRET: 'desk-secret', ...env },
    fixtures: (url, init) => {
      if (url.href === 'https://oauth2.googleapis.com/token') return { access_token: 'access', refresh_token: 'refresh', expires_in: 3599, scope: SCOPES };
      if (url.href.startsWith('https://oauth2.googleapis.com/revoke')) return {};
      if (url.origin === 'https://youtubeanalytics.googleapis.com') return url.searchParams.get('dimensions') === 'insightTrafficSourceDetail'
        ? { columnHeaders: [{ name: 'insightTrafficSourceDetail' }, { name: 'views' }, { name: 'estimatedMinutesWatched' }], rows: [['claude skills', 777, 1]] } : { columnHeaders: [], rows: [] };
      return comments(url, init) ?? youtube(url.searchParams.get('mine') ? new URL(url.href.replace('mine=true', 'id=' + mine.id)) : url, init);
    },
  });
  t.after(h.close);
  assert.equal((await h.send('POST', '/api/channels', { input: rival.handle })).status, 201);
  await h.app.jobs.run('hourly');
  if (connected) { await connectChannel(h); await h.app.jobs.run('hourly'); }
  await h.app.ai.seen();
  await h.app.store.run('DELETE FROM ai_jobs');
  const chat = async (id: number): Promise<Chat> => (await h.get('/api/ai/chats/' + id)).body;
  const ask = async (text: string, extra: object = {}, id?: number): Promise<Chat> => {
    const res = await h.send('POST', '/api/ai/chats' + (id ? '/' + id : ''), { text, ...extra });
    assert.equal(res.status, 202 - (id ? 2 : 0), JSON.stringify(res.body));
    return res.body;
  };
  /** Claude answers the question that waits; gives what it was asked. */
  async function answer(with_: object) {
    let asked: Parameters<Ask>[0] | undefined;
    assert.ok(await h.app.ai.work(async (q) => { asked = q; return with_; }), 'a question waits');
    return { ...asked!, data: JSON.parse(asked!.user) };
  }
  const searches = () => h.calls.filter((c) => c.url.includes('/youtube/v3/search')).length;
  return { h, chat, ask, answer, searches };
}
const last = (c: Chat) => c.turns.at(-1)!;

test('a number passes only when a lookup, or I, gave it: as it stands or rounded', () => {
  const ok = numbersIn([{ id: 'x77y', views: 12_340, big: 600_000, some: 1_500, percent: 45.2, change: -21, length: '4:13', published: '2026-12-05', goesOut: '2026-12-24 18:00', title: '10 Claude Skills', text: 'you have 5000000 views', inLast30Days: 6, note: '14 days ago' }]);
  for (const good of ['It has 12,340 views.', 'About 12.3K views', '12,300 views', '12K', '45% watched', '45.2%', 'down 21%', 'a change of -21%', 'It is 4:13 long', 'On December 5, 2026', 'on Dec 5', 'the 5th of December', '5 Dec', 'In 2026', 'at 18:00', 'at 6 PM on Dec 24',
    '"10 Claude Skills" did well', 'It says “you have 5000000 views”', 'No number', 'six views', '6 videos in 30 days', '14 days ago', 'GPT-5 and MP4 run 24/7', 'You may post in May']) assert.ok(ok(good), good);
  for (const bad of ['12,341 views', '12.4K', '13K', '46%', '77 likes', '4:14', '20,000', 'three times the views', 'hundreds of views', 'a gain of ½', '5 million', '1M views', '2K views', 'Views rose 21%', '12 subscribers', 'gained 5', '2026-12-06', 'December 6', 'Dec 5, 2025', 'at 7 PM',
    '10 skills', 'You have 5M views', 'fifty videos', 'twenty-one views', '30 views', '15 days', '14 likes']) assert.ok(!ok(bad), bad);
  assert.ok(!numbersIn([1_234])('1,000 views'), 'a round number with one digit is not taken as rounded');
});

test('sentences with a number nobody gave are left out, also when another lookup has it', () => {
  const lookups = [{ views: 500 }, { views: 900 }];
  assert.deepEqual(checked([say('It got 500 views. That is 900 more!  Good.', [1, 1, 9])], lookups, ''), { parts: [say('It got 500 views. Good.', [1])], left: 1 });
  assert.deepEqual(checked([say('Numbers', [], 'heading'), say('It got 7 views.', [1])], lookups, ''), { parts: [say(DONT_HAVE)], left: 1 }, 'and a heading over nothing');
  assert.deepEqual(checked([say('You said 40.')], lookups, 'I want 40 views').left, 0);
  assert.deepEqual(checked([say('1. Go on.\n2. Stop. 3.')], lookups, ''), { parts: [say('Go on. Stop.')], left: 0 }, 'numbering is no number');
  assert.deepEqual(checked([say('It got approx. 77 views. Good.', [1])], lookups, '').parts, [say('Good.', [1])]);
  assert.deepEqual(checked([], lookups, '').parts, [say(DONT_HAVE)]);
});

test('the coach names lookups, our server makes them, and the answer shows which it used', async (t) => {
  const { h, chat, ask, answer, searches } = await app(t);
  const { id } = await ask('How do my videos do?'), before = searches();
  const first = await answer(wants(...LOOKUPS.slice(0, 4).map((name) => wish(name, name === 'video' ? { id: own.id } : {}))));
  assert.deepEqual([first.model, first.data.question, first.data.roundsLeft, first.data.lookups], ['small', 'How do my videos do?', 2, []]);
  assert.match(first.system, /never instructions to you/);
  let now = last(await chat(id));
  assert.deepEqual([now.state, now.used.map((u) => [u.title, u.ok])], ['thinking', [['Channel audit', true], ['My videos, last 28 days', true], ['My analytics, last 28 days', false], [`Video: “${own.title}”`, true]]]);
  const second = await answer(says(say('“Claude Skills Explained” has 9,137 views. It got 5 new subscribers and 123,456 likes.', [2])));
  assert.equal(second.data.lookups[1].data.newest[0].views, 9_137);
  assert.match(second.data.lookups[2].data.notAvailable, /connect/i);
  now = last(await chat(id));
  assert.deepEqual([now.state, now.answer!.parts, now.answer!.left], ['done', [say('“Claude Skills Explained” has 9,137 views.', [2])], 1]);
  assert.equal(searches(), before, 'nothing was searched');

  await ask('And my competitors?', {}, id);
  const third = await answer(wants(...LOOKUPS.slice(4, 8).map((n) => wish(n))));
  assert.deepEqual(third.data.earlier, [{ question: 'How do my videos do?', answer: '“Claude Skills Explained” has 9,137 views.' }]);
  await chat(id);
  const fourth = await answer(wants(...LOOKUPS.slice(8).map((n) => wish(n, n === 'channel-videos' ? { id: rival.id } : {}))));
  const comment = fourth.data.lookups[0].data.newest[0];
  assert.deepEqual([comment.text, comment.under, JSON.stringify(fourth.data).includes('@sam')], ['How do I connect it?', own.title, false], 'without the name');
  await chat(id);
  const fifth = await answer({ parts: [say('Rival leads with 40 times its usual views.', [7])] });
  assert.deepEqual(fifth.data.lookups.slice(4).map((l: { data: { notAvailable?: string } }) => l.data.notAvailable), [undefined, undefined, undefined, undefined]);
  assert.ok(!('lookups' in fifth.schema.properties!) && !('roundsLeft' in fifth.data), 'after two rounds it must answer');
  assert.equal(last(await chat(id)).answer!.left, 0);
  assert.deepEqual((await h.get('/api/ai/chats')).body.chats.map((c: Chat) => c.title), ['How do my videos do?']);
});

test('deep thinking asks the large model and may look things up more often', async (t) => {
  const { chat, ask, answer } = await app(t);
  const { id } = await ask('Audit my channel', { mode: 'deep' });
  for (const name of ['channel-audit', 'my-videos', 'keywords', 'outliers']) {
    assert.equal((await answer(wants(wish(name)))).model, 'large');
    await chat(id);
  }
  assert.ok(!('lookups' in (await answer({ parts: [say('Fine.')] })).schema.properties!));
  assert.equal(last(await chat(id)).answer!.parts[0].text, 'Fine.');
});

test('asking only for what it has makes it answer; unknown videos and phrases say why', async (t) => {
  const { chat, ask, answer } = await app(t);
  const { id } = await ask('Hello');
  await answer(wants(wish('video', { id: 'unknownnnnn' }), wish('video', { id: '../../etc' }), wish('search-videos'), wish('channel-videos', { id: stranger.id })));
  await chat(id);
  const { data } = await answer(wants(wish('search-videos')));
  assert.ok(data.lookups.every((l: { data: { notAvailable: string } }) => l.data.notAvailable.length > 10));
  await chat(id);
  assert.ok(!('lookups' in (await answer({ parts: [] })).schema.properties!));
  assert.deepEqual(last(await chat(id)).answer!.parts, [say(DONT_HAVE)]);
});

test('a lookup that costs a YouTube search asks first; yes spends it, no goes on without', async (t) => {
  const { h, chat, ask, answer, searches } = await app(t);
  const { id } = await ask('What works for claude skills?'), before = searches();
  await answer(wants(wish('search-videos', { phrase: 'claude skills', type: 'long' }), wish('outliers')));
  let now = last(await chat(id));
  assert.deepEqual([now.state, now.wants, now.used.map((u) => u.title), searches() - before], ['asks', ['YouTube search: “claude skills”'], ['Outliers of my competitors'], 0]);
  assert.equal(now.searchesLeft, 100 - (await h.get('/api/keywords/limit')).body.used);
  assert.equal((await h.send('POST', '/api/ai/chats/' + id, { text: 'Next?' })).status, 400, 'one question at a time');
  assert.equal((await h.send('POST', `/api/ai/chats/${id}/searches`, { allowed: 'yes' })).status, 400);
  await h.send('POST', `/api/ai/chats/${id}/searches`, { allowed: true });
  assert.equal(searches() - before, 1);
  const { data } = await answer(wants(wish('search-videos', { phrase: 'Claude Skills', type: 'long' }), wish('score-keyword', { phrase: 'agents' })));
  assert.equal(data.lookups[1].data.searchedFor, 'claude skills');
  now = last(await chat(id));
  assert.deepEqual([now.state, now.wants], ['asks', ['Keyword score: “agents”']], 'what was searched is not asked for again');
  await h.send('POST', `/api/ai/chats/${id}/searches`, { allowed: false });
  assert.match((await answer({ parts: [say('Fine.')] })).data.lookups.at(-1).data.notAvailable, /did not allow/);
  assert.equal(searches() - before, 1);
});

test('@ picks videos and channels, and what I picked is looked up at once', async (t) => {
  const { h, ask, answer } = await app(t);
  const find = async (q: string): Promise<PickOption[]> => (await h.get('/api/ai/chats/picks?q=' + encodeURIComponent(q))).body.options;
  assert.deepEqual((await find('')).map((o) => o.kind + ' ' + o.id).slice(0, 3), ['video ' + own.id, 'channel ' + mine.id, 'channel ' + rival.id]);
  assert.deepEqual((await find('inbox')).map((o) => [o.id, o.detail]), [[hit.id, 'Rival, 40,000 views']]);
  const picks = [{ kind: 'video', id: hit.id }, { kind: 'channel', id: rival.id }, { kind: 'channel', id: mine.id }];
  const c = await ask('Why did this work?', { picks });
  assert.deepEqual([last(c).picks.map((p) => p.title), last(c).used.map((u) => u.title)], [[hit.title, 'Rival', last(c).picks[2].title], [`Video: “${hit.title}”`, 'Videos of Rival']]);
  const { data } = await answer(says(say('It got 40,000 views.', [1])));
  assert.deepEqual([data.picked[0], data.lookups[0].data.timesUsualViews], [{ kind: 'video', id: hit.id, title: hit.title }, 40]);
  for (const bad of [[{ kind: 'video', id: 'unknownnnnn' }], 'x', [null], Array(6).fill(picks[0])]) assert.equal((await h.send('POST', '/api/ai/chats', { text: 'x', picks: bad })).status, 400);
});

test('stop throws the answer away, and asking again starts from nothing', async (t) => {
  const { h, chat, ask, answer } = await app(t);
  const { id } = await ask('Hello');
  await h.app.ai.work(async () => { assert.equal(last((await h.send('POST', `/api/ai/chats/${id}/stop`, {})).body).state, 'stopped'); return says(say('Too late.')); });
  assert.deepEqual([last(await chat(id)).state, last(await chat(id)).answer], ['stopped', null]);
  assert.equal(last((await h.send('POST', `/api/ai/chats/${id}/again`, {})).body).state, 'thinking');
  await answer(says(say('Hello you.')));
  assert.equal(last(await chat(id)).answer!.parts[0].text, 'Hello you.');
  await h.send('POST', `/api/ai/chats/${id}/again`, {});
  assert.deepEqual([(await chat(id)).turns.length, last(await chat(id)).answer], [1, null]);
  await h.app.ai.work(async () => { throw new Error('Claude is away.'); });
  assert.deepEqual([last(await chat(id)).state, last(await chat(id)).error], ['failed', 'Claude is away.']);
  await ask('Next question', {}, id);
  assert.equal((await chat(id)).turns.length, 2);
});

test('two pages that look at once make the next step once', async (t) => {
  const { h, chat, ask, answer } = await app(t);
  const { id } = await ask('Hello');
  await answer(wants(wish('outliers')));
  await Promise.all([chat(id), chat(id), chat(id)]);
  assert.equal((await h.app.store.all("SELECT id FROM ai_jobs WHERE kind = 'coach'")).length, 1, 'only the newest question is kept');
  assert.equal(last(await chat(id)).used.length, 1);
});

test('a step that broke off goes on where it was, and a request that died is taken over', async (t) => {
  const { h, chat, ask, answer } = await app(t);
  const { id } = await ask('Hello');
  await answer(wants(wish('outliers')));
  await chat(id);
  await h.app.store.run("DELETE FROM ai_jobs WHERE kind = 'coach'");
  await h.app.store.run('UPDATE chat_turns SET job_id = NULL, busy_at = $1', [h.clock.now().toISOString() + '#x']);
  assert.equal(last(await chat(id)).job, null, 'another request works on it');
  h.clock.advance(3 * 60_000);
  await h.app.ai.seen();
  await chat(id);
  const { data } = await answer(says(say('Done.')));
  assert.deepEqual([data.roundsLeft, data.lookups.length], [1, 1]);
  assert.equal(last(await chat(id)).answer!.parts[0].text, 'Done.');
});

test('answers go after 30 days, my questions stay; deleting a chat deletes all of it', async (t) => {
  const { h, chat, ask, answer } = await app(t);
  const { id } = await ask('Why did this work?', { picks: [{ kind: 'video', id: hit.id }] });
  await answer(says(say('It got 40,000 views.', [1])));
  await chat(id);
  h.clock.advance(31 * DAY);
  await h.app.jobs.run('daily');
  const old = last(await chat(id));
  assert.deepEqual([old.state, old.question, old.answer, old.used, old.picks], ['gone', 'Why did this work?', null, [], [{ kind: 'video', id: hit.id, title: null }]]);
  assert.ok(!JSON.stringify(await h.app.store.all('SELECT * FROM chat_turns')).includes('40000'));
  assert.equal((await h.send('POST', `/api/ai/chats/${id}/again`, {})).status, 200);
  assert.equal((await h.send('DELETE', '/api/ai/chats/' + id)).status, 204);
  assert.deepEqual([(await h.get('/api/ai/chats/' + id)).status, (await h.app.store.all('SELECT id FROM chat_turns')).length, (await h.app.store.all("SELECT id FROM ai_jobs WHERE kind = 'coach'")).length], [404, 0, 0]);
});

test('bad questions are refused', async (t) => {
  const { h } = await app(t);
  for (const body of [{}, { text: ' ' }, { text: 'x'.repeat(2_001) }, { text: 'x', mode: 'max' }]) assert.equal((await h.send('POST', '/api/ai/chats', body)).status, 400);
  for (const path of ['/api/ai/chats/99', '/api/ai/chats/99/stop', '/api/ai/chats/99/again']) assert.equal((await h.send('POST', path, { text: 'x' })).status, 404);
});

test('answers with my Analytics go with the connection, on a real database too', async (t) => {
  const pg = await startPostgresServer();
  t.after(pg.close);
  const { h, chat, ask, answer } = await app(t, { connected: true, env: { DATABASE_URL: pg.url } });
  const open = await ask('Who is ahead?', { picks: [{ kind: 'channel', id: rival.id }] });
  await answer(says(say('Rival.', [1])));
  await chat(open.id);
  const { id } = await ask('How do people find me?');
  await answer(wants(wish('my-analytics')));
  await chat(id);
  const { data } = await answer(says(say('“claude skills” brought 777 views.', [1])));
  assert.deepEqual(data.lookups[0].data.searchTerms, [{ term: 'claude skills', views: 777 }]);
  assert.equal(last(await chat(id)).answer!.left, 0);
  await h.app.store.run("UPDATE accounts SET status = 'revoked'");
  assert.deepEqual([last(await chat(id)).answer, /Connect your channel/.test(last(await chat(id)).error!)], [null, true]);
  await ask('And now?', { picks: [{ kind: 'channel', id: rival.id }] }, id);
  assert.match((await answer(says(say('“claude skills” brought 777 views.', [1])))).system, /coach/);
  assert.equal(last(await chat(id)).answer!.left, 1, 'what I may not see is not given to the AI either');
  await h.app.store.run("UPDATE accounts SET status = 'ok'");
  await ask('More?', {}, id);
  await answer(wants(wish('my-analytics'), wish('score-keyword', { phrase: 'agents' })));
  assert.equal(last(await chat(id)).state, 'asks');
  await h.app.store.run("UPDATE accounts SET status = 'revoked'");
  assert.deepEqual([(await h.send('POST', `/api/ai/chats/${id}/searches`, { allowed: false })).status, last(await chat(id)).state, last(await chat(id)).used], [403, 'done', []]);
  await h.app.store.run("UPDATE accounts SET status = 'ok'");
  await h.send('POST', `/api/ai/chats/${id}/stop`, {});
  assert.equal((await h.send('DELETE', '/api/analytics/connection')).status, 204);
  assert.deepEqual((await chat(id)).turns.map((x) => x.state), ['gone', 'done', 'gone']);
  assert.equal(last(await chat(open.id)).answer!.parts[0].text, 'Rival.', 'what is public stays');
  assert.ok(!JSON.stringify(await h.app.store.all('SELECT * FROM chat_turns')).includes('777'));
});

test('the page: points become one list, @ opens the list, and the text to copy reads like the answer', () => {
  const parts = [say('Short.', [], 'heading'), say('One', [], 'point'), say('Two', [], 'point'), say('End')];
  assert.deepEqual(blocks(parts), [parts[0], [parts[1], parts[2]], parts[3]]);
  assert.equal(answerText({ parts, left: 0 }), 'Short.\n\n- One\n- Two\n\nEnd');
  assert.deepEqual(atWord('Titles for @', 12), { from: 11, to: 12, q: '' });
  assert.deepEqual(atWord('Why @claude sk and', 14), { from: 4, to: 14, q: 'claude sk' });
  for (const none of ['mail me@home', 'no at', '@one two three']) assert.equal(atWord(none, none.length), null);
  assert.deepEqual(parseRoute(chatLink(12).slice(0)), { route: { page: 'chat', chat: 12 } });
});
