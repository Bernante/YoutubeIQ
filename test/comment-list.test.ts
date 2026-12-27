import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answerOf, fillTemplate, hasPlaceholder, isQuestion, replyUnits } from '../server/comment-text.ts';
import { NO_FILTER, pickComments, templatesFor, type Filter } from '../web/src/comment-list.ts';
import { commentsLink, parseRoute } from '../web/src/route.ts';

const ME = 'UCme';
const comment = (id: string, text: string, more: object = {}) => ({ id, text, author: '@sam', authorChannelId: 'UCsam', subscribers: 10 as number | 'hidden' | null, replyCount: 0, replies: [] as { authorChannelId: string | null }[], ...more });
const mine = { authorChannelId: ME }, theirs = { authorChannelId: 'UCx' };
const list = [
  comment('plain', 'Nice video'), comment('question', 'Does this work on Windows?', { author: '@Anna-k', subscribers: 5000 }), comment('answered', 'How do I start', { replyCount: 2, replies: [theirs, mine] }),
  comment('long', 'Big thread', { replyCount: 9, replies: [theirs, theirs, theirs, theirs, theirs], subscribers: 'hidden' }), comment('own', 'Pinned by me', { authorChannelId: ME, subscribers: null }),
];
const ids = (filter: Partial<Filter>) => pickComments(list, { ...NO_FILTER, ...filter }, ME).map((c) => c.id);

test('Unanswered leaves out comments with a reply of mine and my own comments; when YouTube sent only some replies, it stays in', () => {
  assert.deepEqual(list.map((c) => answerOf(c, ME)), ['none', 'none', 'mine', 'unknown', 'own']);
  assert.deepEqual(ids({ unanswered: true }), ['plain', 'question', 'long']);
});

test('questions are found with and without a question mark, but not by one inside a link', () => {
  for (const text of ['Really?', 'これは何？', 'How do I start', 'love it. can you show n8n', 'what is the best model', 'Is there a free way']) assert.equal(isQuestion(text), true, text);
  for (const text of ['Nice video', 'What a great video!', 'How cool', 'See https://x.com/a?b=c', 'Whatever works', 'I know how it works', 'Can confirm, works']) assert.equal(isQuestion(text), false, text);
});

test('words, left-out words, author and replies filter together, in any case', () => {
  assert.deepEqual(ids({ words: 'WINDOWS, nice video' }), ['plain', 'question']);
  assert.deepEqual(ids({ without: 'video, , thread' }), ['question', 'answered', 'own']);
  assert.deepEqual([ids({ author: '@anna' }), ids({ author: 'ANNA-K' }), ids({ author: '@' })], [['question'], ['question'], list.map((c) => c.id)]);
  assert.deepEqual([ids({ replies: 'with' }), ids({ replies: 'without' })], [['answered', 'long'], ['plain', 'question', 'own']]);
  assert.deepEqual(ids({ questions: true, unanswered: true }), ['question']);
});

test('a least number of subscribers only keeps commenters whose number is known', () => {
  assert.deepEqual([ids({ subscribers: 10 }), ids({ subscribers: 11 }), ids({ subscribers: 0 }).length], [['plain', 'question', 'answered'], ['question'], 5]);
});

test("templates for all videos and for this comment's own video are offered, not another video's", () => {
  const all = [{ id: 1, videoId: null, text: 'a' }, { id: 2, videoId: 'v1', text: 'b' }, { id: 3, videoId: 'v2', text: 'c' }];
  assert.deepEqual([templatesFor(all, ['v1']), templatesFor(all, ['v1', 'v2']), templatesFor(all, [null])].map((x) => x.map((y) => y.id)), [[1, 2], [1], [1]]);
});

test('a template gets the names in one go, so a name can neither add another placeholder nor break the text', () => {
  assert.equal(fillTemplate('Hi {user-name}, {Channel Name} here. {user-name}!', { user: '@sam', channel: 'Agent Desk' }), 'Hi @sam, Agent Desk here. @sam!');
  assert.equal(fillTemplate('Hi {user-name}', { user: "$& {channel name} $'", channel: 'X' }), "Hi $& {channel name} $'");
  assert.deepEqual(['{user-name}', '{ user name }', '{channel-name}', '{name}', 'user-name', 'It needs [[which plan]].', 'See [0:42]'].map(hasPlaceholder), [true, true, true, false, false, true, false]);
});

test('a reply costs 51 units, more when a long thread must be read first', () => {
  assert.deepEqual([0, 5, 6, 100, 101].map(replyUnits), [51, 51, 52, 52, 53]);
});

test('Comments has links for one video, the saved ones and the templates', () => {
  assert.deepEqual(parseRoute(commentsLink({})), { route: { page: 'comments' } });
  assert.deepEqual(parseRoute(commentsLink({ video: 'MzwYKfSxToU' })), { route: { page: 'comments', video: 'MzwYKfSxToU' } });
  assert.deepEqual(parseRoute(commentsLink({ video: 'MzwYKfSxToU', unanswered: true })), { route: { page: 'comments', unanswered: true, video: 'MzwYKfSxToU' } });
  assert.deepEqual(parseRoute(commentsLink({ kept: 'insights' })), { route: { page: 'comments', kept: 'insights' } });
  assert.deepEqual(parseRoute(commentsLink({ kept: 'saved', video: 'MzwYKfSxToU' })), { route: { page: 'comments', kept: 'saved', video: 'MzwYKfSxToU' } });
  assert.deepEqual(parseRoute('#/comments?view=nope&video=x'), { route: { page: 'comments' } });
});
