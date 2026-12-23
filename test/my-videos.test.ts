import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstTab, pickVideos, type Picked } from '../web/src/my-videos.ts';
import { scoreTitle, TITLE_RULES } from '../server/title-score.ts';

const video = (id: string, type: 'long' | 'short', visibility: 'public' | 'unlisted' | 'private' | 'scheduled', title: string, views: number, score: number) => ({ id, type, visibility, title, views, titleScore: { score } });
/** Newest first, as the server sends them. */
const videos = [
  video('sched', 'long', 'scheduled', 'Next week', 0, 60), video('priv', 'long', 'private', 'Rough cut', 1, 40), video('unl', 'long', 'unlisted', 'For friends', 9, 60),
  video('skills', 'long', 'public', '10 Claude Skills', 250, 90), video('agents', 'long', 'public', 'AI Agents Explained', 900, 40), video('short', 'short', 'public', 'Claude in 30 seconds', 5000, 70),
];
const shown = (picked: Partial<Picked> = {}) => pickVideos(videos, { tab: 'long', show: 'all', sort: 'newest', q: '', ...picked }).map((v) => v.id);

test('the tabs split long videos and Shorts; All, Public and Drafts split what everybody sees from what only I see', () => {
  assert.deepEqual([shown(), shown({ tab: 'short' })], [['sched', 'priv', 'unl', 'skills', 'agents'], ['short']]);
  assert.deepEqual([shown({ show: 'public' }), shown({ show: 'drafts' })], [['skills', 'agents'], ['sched', 'priv', 'unl']]);
});

test('sorts by date, views, or title score with the weakest title first; the same score keeps the newest first', () => {
  assert.deepEqual(shown({ sort: 'views' }), ['agents', 'skills', 'unl', 'priv', 'sched']);
  assert.deepEqual(shown({ sort: 'score' }), ['priv', 'agents', 'sched', 'unl', 'skills']);
});

test('the search finds titles with every typed word, in any case', () => {
  assert.deepEqual([shown({ q: ' skills CLAUDE ' }), shown({ q: 'claude agents' }), shown({ q: 'claude', tab: 'short' })], [['skills'], [], ['short']]);
});

test('a channel with only Shorts opens on Shorts', () => {
  assert.deepEqual([firstTab(videos), firstTab(videos.slice(5)), firstTab([])], ['long', 'short', 'long']);
});

test('the rules the page lists are the rules titles are scored by', () => {
  assert.deepEqual(TITLE_RULES.map(({ rule, of }) => [rule, of]), scoreTitle('A title', 'a phrase').rules.map(({ rule, of }) => [rule, of]));
});
