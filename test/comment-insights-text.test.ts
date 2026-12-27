import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { LabelledComment } from '../server/comment-insights.ts';
import type { Mood, Topic } from '../server/comment-text.ts';
import { behind, notable, shares, titleOfPick, voiceText, type Pick } from '../web/src/comment-insights.ts';
import { titleOf, waitingOn } from '../web/src/feed-text.ts';

const ME = 'UCme';
const comment = (id: string, topic: Topic, mood: Mood = 'neutral', more: object = {}) => ({ id, topic, mood, pick: null, why: '', mine: false, author: '@' + id, authorChannelId: 'UC' + id, subscribers: 10, replyCount: 0, replies: [], ...more }) as unknown as LabelledComment;
const answered = { replyCount: 1, replies: [{ authorChannelId: ME }] };
const list = [
  comment('a', 'question', 'neutral', { pick: 2 }), comment('b', 'question', 'neutral', { ...answered, pick: 3 }), comment('c', 'praise', 'positive', { subscribers: 90_000 }), comment('d', 'correction', 'negative', { pick: 1, subscribers: 'hidden' }),
  comment('e', 'praise', 'positive', { authorChannelId: 'UCe', subscribers: null }), comment('f', 'praise', 'positive', { authorChannelId: 'UCe', subscribers: null }), comment('g', 'question', 'neutral', { authorChannelId: 'UCe', subscribers: null }), comment('h', 'other', 'neutral', { authorChannelId: null }),
];
const ids = (pick: Pick) => behind(list, pick, ME).map((c) => c.id);

test('each label opens the comments behind it', () => {
  assert.deepEqual(ids({ kind: 'picks' }), ['d', 'a'], 'the best first, without what I answered since');
  assert.deepEqual(ids({ kind: 'questions' }), ['a', 'g']);
  assert.deepEqual([ids({ kind: 'mood', mood: 'negative' }), ids({ kind: 'topic', topic: 'praise' }), ids({ kind: 'by', author: 'UCe', name: '@e' }), ids({ kind: 'all' }).length], [['d'], ['c', 'e', 'f'], ['e', 'f', 'g'], 8]);
  assert.deepEqual([titleOfPick({ kind: 'topic', topic: 'request' }), titleOfPick({ kind: 'by', author: 'UCe', name: '@e' })], ['Requests', 'Written by @e']);
});

test('shares are whole percents of all scanned comments', () => {
  assert.deepEqual(shares(['positive', 'neutral', 'negative'], list.map((c) => c.mood)).map((s) => [s.count, s.percent]), [[3, 38], [4, 50], [1, 13]]);
  assert.deepEqual(shares(['positive'], []), [{ key: 'positive', count: 0, percent: 0 }]);
});

test('notable are bigger channels and those who write often', () => {
  assert.deepEqual(notable(list), [{ author: 'UCc', name: '@c', subscribers: 90_000, comments: 1 }, { author: 'UCe', name: '@e', subscribers: null, comments: 3 }]);
});

test('the words of the drafts and of the Feed card', () => {
  assert.equal(voiceText({ replies: 1, templates: 2 }), 'Written like your last 1 reply and 2 templates.');
  assert.match(voiceText({ replies: 0, templates: 0 }), /no public replies or templates yet/);
  const waiting = [{ id: '1', videoId: 'v1', on: '2026-12-19T10:00:00Z', asks: false }, { id: '2', videoId: 'v2', on: '2026-12-18T10:00:00Z', asks: true }, { id: '3', videoId: 'v2', on: '2026-12-17T10:00:00Z', asks: false }];
  const card = { id: 1, kind: 'comments' as const, madeAt: '', waiting, videos: [{ id: 'v2', title: 'Two', thumbnail: null }] };
  assert.deepEqual([titleOf(card), titleOf({ ...card, waiting: waiting.slice(1, 2) })], ['3 comments wait for your answer', '1 comment waits for your answer']);
  assert.deepEqual(waitingOn(card).map((v) => [v.title, v.count, v.asks, v.newest.slice(0, 10)]), [['Two', 2, 1, '2026-12-18'], ['A video of yours', 1, 0, '2026-12-19']]);
});
