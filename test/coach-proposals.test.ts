import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Chat } from '../server/coach.ts';
import { unitsOf, warnings } from '../server/proposal-rules.ts';
import { pruneYouTubeData } from '../server/store.ts';
import { app, DAY, hit, last, own, rival, say, says, stranger, wants, wish } from './coach-app.ts';
import type { FakeVideo } from './fake-youtube.ts';

type App = Awaited<ReturnType<typeof app>>;
const DEFAULTS = { id: '', title: '', text: '', tags: [], date: '', why: '', from: [] };
const p = (kind: string, more: object) => ({ kind, ...DEFAULTS, ...more });
const proposes = (proposals: object[], scripts: object[] = []) => ({ ...says(say('Here it is.')), proposals, scripts });
const SCRIPT = { title: 'Skills in one minute', type: 'short', parts: [{ name: 'Hook', text: 'You type the same thing every day. It costs 45 dollars.' }], facts: [] };

/** A chat where the coach read my video and then proposed these. */
async function proposed({ ask, answer, chat }: App, proposals: object[], scripts: object[] = [], look: object[] = [wish('video', { id: own.id })]): Promise<Chat> {
  const { id } = await ask('Improve my video');
  await answer(wants(...look));
  await chat(id);
  await answer(proposes(proposals, scripts));
  return chat(id);
}
const decide = async ({ h }: App, c: Chat, what: string, ids = last(c).proposed.list.map((x) => x.id)) => {
  const res = await h.send('POST', `/api/ai/chats/${c.id}/proposals`, { turn: last(c).id, ids, what });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return last(res.body as Chat).proposed.list;
};
const puts = ({ h }: App) => h.calls.filter((c) => c.init?.method === 'PUT' && c.url.includes('/youtube/v3/videos')).length;
/** My video as the stand-in YouTube has it, put back after the test. */
function live(t: { after: (f: () => void) => void }, to: Partial<FakeVideo> = {}) {
  const was = { ...own };
  t.after(() => { for (const key of Object.keys(own)) delete (own as Record<string, unknown>)[key]; Object.assign(own, was); });
  return Object.assign(own, { description: 'About skills\nhttps://example.com/guide', tags: ['claude'], ...to });
}

test('a proposal shows what is there now, what comes and what it costs, and nothing happens on its own', async (t) => {
  const video = live(t), a = await app(t, { connected: true });
  const c = await proposed(a, [p('title', { id: own.id, title: ' Claude Skills in 5 Minutes ', why: 'It has 9,137 views. It lost 77 viewers.', from: [1] }), p('tags', { id: own.id, tags: ['#claude', 'claude skills', 'Claude'] })]);
  const { list, leftOut } = last(c).proposed;
  assert.deepEqual(leftOut, []);
  assert.deepEqual(list.map((x) => ('video' in x ? [x.kind, x.before.title, x.before.tags, x.to, x.why, x.state] : [])), [
    ['title', 'Claude Skills Explained', ['claude'], { title: 'Claude Skills in 5 Minutes' }, 'It has 9,137 views.', 'open'],
    ['tags', 'Claude Skills Explained', ['claude'], { tags: ['claude', 'claude skills'] }, '', 'open'],
  ]);
  assert.equal(unitsOf(list), 51, 'both are published together');
  await a.h.app.jobs.run('hourly');
  await a.chat(c.id);
  assert.deepEqual([video.title, puts(a)], ['Claude Skills Explained', 0]);
});

test('several accepted together: one publish for one video, with the old version kept', async (t) => {
  const video = live(t), a = await app(t, { connected: true });
  const c = await proposed(a, [
    p('title', { id: own.id, title: 'Claude Skills, step by step' }), p('description', { id: own.id, text: 'New words\nhttps://example.com/guide' }),
    p('calendar', { title: 'Agents for beginners', text: 'A note', date: '2026-12-24 18:00' }), p('competitor', { id: stranger.id }),
  ], [], [wish('video', { id: own.id }), wish('suggested-channels')]);
  assert.equal(unitsOf(last(c).proposed.list), 52);
  const done = await decide(a, c, 'accept');
  assert.deepEqual(done.map((x) => [x.state, x.note]), Array(4).fill(['accepted', null]));
  assert.deepEqual([video.title, video.description, video.tags, puts(a)], ['Claude Skills, step by step', 'New words\nhttps://example.com/guide', ['claude'], 1]);
  assert.deepEqual((await a.h.get(`/api/optimize/videos/${own.id}/history`)).body.versions.map((v: { title: string; changed: string[] }) => [v.title, v.changed]), [['Claude Skills Explained', ['title', 'description']]]);
  const { drafts } = (await a.h.get('/api/drafts')).body;
  assert.deepEqual(drafts.map((d: Record<string, unknown>) => [d.id, d.title, d.description, d.idea, d.plannedAt]), [[done[2].made, 'Agents for beginners', 'A note', true, '2026-12-24T10:00:00.000Z']]);
  assert.ok((await a.h.get('/api/channels')).body.channels.some((x: { id: string }) => x.id === stranger.id));
  await decide(a, c, 'accept');
  assert.deepEqual([puts(a), (await a.h.get('/api/drafts')).body.drafts.length], [1, 1], 'a second yes does nothing more');
});

test('two windows that accept at once do it once', async (t) => {
  live(t);
  const a = await app(t, { connected: true }), c = await proposed(a, [p('calendar', { title: 'Agents for beginners', date: '2026-12-24 18:00' }), p('title', { id: own.id, title: 'Claude Skills, step by step' })]);
  await Promise.all([decide(a, c, 'accept'), decide(a, c, 'accept')]);
  assert.deepEqual([(await a.h.get('/api/drafts')).body.drafts.length, puts(a), last(await a.chat(c.id)).proposed.list.map((x) => x.state)], [1, 1, ['accepted', 'accepted']]);
});

test('never over a change somebody made meanwhile; another field that changed stays as it is there', async (t) => {
  const video = live(t), a = await app(t, { connected: true }), c = await proposed(a, [p('title', { id: own.id, title: 'Claude Skills, step by step' })]);
  video.title = 'From Studio';
  const [refused] = await decide(a, c, 'accept');
  assert.equal(refused.state, 'open');
  assert.match(refused.note!, /the title of this video changed on YouTube/);
  assert.deepEqual([video.title, puts(a)], ['From Studio', 0]);
  Object.assign(video, { title: 'Claude Skills Explained', description: 'From Studio too' });
  assert.equal((await decide(a, c, 'accept'))[0].state, 'accepted');
  assert.deepEqual([video.title, video.description], ['Claude Skills, step by step', 'From Studio too']);
});

test('without a connection to YouTube accepting says what is missing and changes nothing', async (t) => {
  live(t);
  const a = await app(t), c = await proposed(a, [p('title', { id: own.id, title: 'Claude Skills, step by step' })]);
  const [x] = await decide(a, c, 'accept');
  assert.equal(x.state, 'open');
  assert.match(x.note!, /connect/i);
  assert.equal(puts(a), 0);
});

test('rejected stays undone, and can be taken back', async (t) => {
  live(t);
  const a = await app(t, { connected: true }), c = await proposed(a, [p('title', { id: own.id, title: 'Claude Skills, step by step' })]);
  assert.equal((await decide(a, c, 'reject'))[0].state, 'rejected');
  assert.equal((await decide(a, c, 'accept'))[0].state, 'rejected', 'an old window can not accept it');
  assert.equal((await decide(a, c, 'reopen'))[0].state, 'open');
  assert.equal(puts(a), 0);
  const { id } = c;
  await a.ask('Another one', {}, id);
  const next = await a.answer(says(say('Fine.')));
  assert.deepEqual(next.data.earlier[0].proposals, [{ kind: 'title', owner: 'has not decided', video: { id: own.id, title: 'Claude Skills Explained' }, new: 'Claude Skills, step by step' }]);
});

test('what could not be done, or should not, is left out with the reason', async (t) => {
  live(t);
  const a = await app(t, { connected: true });
  const c = await proposed(a, [
    p('title', { id: own.id, title: 'x'.repeat(101) }), p('title', { id: own.id, title: 'A <b> title' }), p('title', { id: own.id, title: own.title }), p('title', { id: hit.id, title: 'Mine now' }),
    p('title', { id: own.id, title: 'Why I Let Agents Run My Inbox' }), p('title', { id: own.id, title: 'I made $5,000 with skills' }), p('calendar', { title: 'Late', date: '2026-12-19 18:00' }),
    p('calendar', { title: 'Never', date: '2027-02-30 18:00' }), p('calendar', { title: 'When?', date: 'Friday' }), p('competitor', { id: rival.id }),
  ], [], [wish('outliers')]);
  assert.deepEqual(last(c).proposed.list, []);
  const reasons = last(c).proposed.leftOut;
  for (const [i, why] of [/1 character over/, /can't have < or >/, /exactly that already/, /not on your channel/, /somebody else's title/, /never told/, /over already/, /does not exist/, /date/, /track Rival already/].entries()) assert.match(reasons[i], why);
});

test('what changed on YouTube after the coach read it leaves its proposal out', async (t) => {
  const video = live(t), a = await app(t, { connected: true }), { id } = await a.ask('Improve my video');
  await a.answer(wants(wish('video', { id: own.id })));
  await a.chat(id);
  video.description += '\nThanks to our sponsor';
  await a.answer(proposes([p('description', { id: own.id, text: 'All new' }), p('tags', { id: own.id, tags: ['new'] })]));
  const { list, leftOut } = last(await a.chat(id)).proposed;
  assert.deepEqual(list.map((x) => x.kind), ['tags']);
  assert.match(leftOut[0], /changed on YouTube while the coach worked/);
});

test("somebody else's title stays theirs when I picked the video or the coach named it before", async (t) => {
  live(t);
  const a = await app(t, { connected: true }), copy = proposes([p('title', { id: own.id, title: hit.title })]);
  const c = await a.ask('A title like this one', { picks: [{ kind: 'video', id: hit.id }] });
  await a.answer({ ...copy, parts: [say(`Take “${hit.title}”.`)] });
  assert.match(last(await a.chat(c.id)).proposed.leftOut[0], /somebody else's title/);
  await a.ask('Yes, that one', {}, c.id);
  await a.answer(copy);
  assert.match(last(await a.chat(c.id)).proposed.leftOut[0], /somebody else's title/);
});

test('links that come or go are pointed out', () => {
  assert.deepEqual(warnings('Hi\nMy guide: https://a.example/x\n0:00 Intro\n1:00 Next', 'Hi\nhttps://evil.example/y'), ['New, with a link or address in it: “https://evil.example/y”. Check that it is yours.', 'No longer there: “My guide: https://a.example/x”.', 'The chapters are no longer there.']);
  assert.deepEqual(warnings('Hi\nhttps://a.example/x', 'Hello\nhttps://a.example/x'), []);
});

test('while a change is made the answer can not be asked again; an interrupted one says so', async (t) => {
  live(t);
  const a = await app(t), c = await proposed(a, [p('calendar', { title: 'Agents for beginners', date: '2026-12-24 18:00' })]);
  await a.h.app.store.run("UPDATE chat_turns SET proposals = replace(replace(proposals, '\"state\":\"open\"', '\"state\":\"busy\"'), '\"at\":null', $1)", [`"at":"${a.h.clock.now().toISOString()}#x"`]);
  assert.equal((await a.h.send('POST', `/api/ai/chats/${c.id}/again`, {})).status, 400);
  assert.equal((await decide(a, c, 'accept'))[0].state, 'busy');
  a.h.clock.advance(3 * 60_000);
  const [x] = last(await a.chat(c.id)).proposed.list;
  assert.deepEqual([x.state, /interrupted/.test(x.note!)], ['open', true]);
  assert.equal((await decide(a, c, 'accept'))[0].state, 'accepted');
});

test('a new description needs a look at the old one first', async (t) => {
  live(t);
  const a = await app(t, { connected: true }), c = await proposed(a, [p('description', { id: own.id, text: 'All new' }), p('tags', { id: own.id, tags: ['new'] })], [], [wish('my-videos')]);
  assert.deepEqual([last(c).proposed.list.length, last(c).proposed.leftOut.filter((x) => /had not read/.test(x)).length], [0, 2]);
});

test('a script in a chat opens in the Script Writer, with what nobody said marked', async (t) => {
  const a = await app(t), c = await proposed(a, [], [SCRIPT]);
  const [script] = last(c).proposed.list;
  assert.deepEqual(script.kind === 'script' && script.to, { title: 'Skills in one minute', type: 'short', text: '## Hook\n\nYou type the same thing every day. It costs 45 dollars. [check this]' });
  assert.equal(unitsOf([script]), 0);
  const [{ made }] = await decide(a, c, 'accept');
  const opened = (await a.h.get('/api/ai/scripts/' + made)).body;
  assert.deepEqual([opened.idea, opened.type, opened.seconds, opened.versions.length, opened.text, opened.job], ['Skills in one minute', 'short', 30, 1, script.kind === 'script' && script.to.text, null]);
  assert.equal((await a.h.get('/api/ai/scripts')).body.scripts.length, 1);
  assert.equal((await a.h.send('DELETE', '/api/ai/scripts/' + made)).status, 204);
});

test('proposals go with their answer, and stay off a shared link', async (t) => {
  live(t);
  const a = await app(t, { connected: true }), c = await proposed(a, [p('title', { id: own.id, title: 'Claude Skills, step by step' })]);
  await a.h.send('POST', `/api/ai/chats/${c.id}/share`, { private: true });
  const { token } = (await a.chat(c.id)).share!, page = await a.h.raw('/shared/' + token);
  assert.equal(page.status, 200);
  assert.ok(!(await page.text()).includes('step by step'));
  assert.equal((await a.h.send('POST', `/api/ai/chats/${c.id}/proposals`, { turn: last(c).id, ids: [], what: 'accept' })).status, 400);
  await a.h.send('POST', `/api/ai/chats/${c.id}/again`, {});
  assert.deepEqual(last(await a.chat(c.id)).proposed, { list: [], leftOut: [] });
  const old = await a.h.send('POST', `/api/ai/chats/${c.id}/proposals`, { turn: last(c).id, ids: last(c).proposed.list.map((x) => x.id), what: 'accept' });
  assert.equal(old.status, 400, 'an old window can not accept what is gone');
  assert.equal(puts(a), 0);
  await a.answer(proposes([p('title', { id: own.id, title: 'Claude Skills, once more' })]));
  assert.equal(last(await a.chat(c.id)).proposed.list.length, 1);
  await pruneYouTubeData(a.h.app.store, new Date(a.h.clock.now().getTime() + 31 * DAY));
  assert.equal((await a.h.app.store.get<{ proposals: string }>('SELECT proposals FROM chat_turns'))!.proposals, '{"list":[],"leftOut":[]}');
});
