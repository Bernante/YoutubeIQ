import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ago, followed, site } from './extension-site.ts';
import { fakeVideo } from './fake-youtube.ts';

/** A channel I follow with one video far above its usual views: one Feed card. */
const breakout = () => [...Array.from({ length: 6 }, (_, i) => fakeVideo(followed, ago((40 + i) * 24), { views: 1_000, likes: 50 })), fakeVideo(followed, ago(30), { views: 90_000, likes: 4_000, title: 'Breakout' })];

test('the toolbar gets the numbers I chose and how many Feed cards are new, for no YouTube units', async (t) => {
  const { ask, key, owner, follow, spent } = await site(t, breakout());
  const read = async () => (await ask('GET', '/api/extension/toolbar', key)).body;
  assert.equal((await read()).newCards, 0);
  await follow();
  assert.equal((await ask('POST', '/api/settings/live-stats', owner, { show: ['views48h', 'views7d', 'subscribers'], exact: true })).status, 200);
  const before = await spent(), { stats, newCards } = await read();
  assert.deepEqual([stats.show, stats.exact, newCards], [['views48h', 'views7d', 'subscribers'], true, 1]);
  assert.equal(await spent(), before);
});

test('cards I saw on the Feed are not new any more, and only those', async (t) => {
  const { h, ask, key, owner, follow } = await site(t, breakout());
  await follow();
  const count = async () => (await ask('GET', '/api/extension/toolbar', key)).body.newCards;
  const { cards } = (await ask('GET', '/api/feed', owner)).body, seen = (madeAt: unknown, as = owner) => ask('POST', '/api/feed/seen', as, { madeAt });
  assert.equal(await count(), 1, 'reading the Feed alone changes nothing: apps read it too');
  assert.equal((await seen(cards[0].madeAt)).status, 204);
  assert.equal(await count(), 0);
  await seen('2020-01-01T00:00:00.000Z');
  assert.equal(await count(), 0, 'an older tab brings nothing back');
  await h.app.store.run(`INSERT INTO feed_cards (event, kind, made_at, data, channel_id) SELECT 'keyword:x', 'keyword', $1, '{}', channel_id FROM feed_cards LIMIT 1`, [new Date(h.clock.now().getTime() + 1).toISOString()]);
  assert.equal(await count(), 1);
  for (const wrong of [undefined, 7, 'soon', '2999-01-01T00:00:00.000Z']) assert.equal((await seen(wrong)).status, 400, String(wrong));
  assert.equal((await seen(cards[0].madeAt, key as never)).status, 403, 'a key changes nothing');
});

test('cards belong to the channel: seen by one account, they are not new for another one of the same channel, as with dismissed ones', async (t) => {
  const { ask, as, connect, owner, key, follow } = await site(t, breakout());
  await follow();
  const other = await connect(await as('member@gmail.com')), { cards } = (await ask('GET', '/api/feed', owner)).body;
  await ask('POST', '/api/feed/seen', owner, { madeAt: cards[0].madeAt });
  const count = async (its: typeof key) => (await ask('GET', '/api/extension/toolbar', its)).body.newCards;
  assert.deepEqual([await count(key), await count(other)], [0, 0]);
});
