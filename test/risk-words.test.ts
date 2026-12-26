import { test } from 'node:test';
import assert from 'node:assert/strict';
import { riskWords } from '../server/risk-words.ts';

const of = (over: object) => riskWords({ title: '', description: '', tags: [], ...over }).map((r) => [r.category, r.found.map((f) => [f.word, f.fields])]);

test('risk words are named by category, with the field they are in and the reason', () => {
  assert.deepEqual(of({ title: 'The Shit Nobody Tells You', description: 'A massacre, and one more Massacre.', tags: ['massacre', 'porn'] }), [
    ['profanity', [['shit', ['title']]]],
    ['sexual', [['porn', ['tags']]]],
    ['tragedy', [['massacre', ['description', 'tags']]]],
  ]);
  for (const text of ['fuck', 'nude', 'killed', 'school shooting', 'Nazi', 'gore']) assert.ok(riskWords({ title: text, description: '', tags: [] })[0].why.length > 20, text);
  assert.deepEqual(['Fuckers', 'nude', 'raped', 'school shooting', 'Nazi', 'gore'].map((title) => of({ title })[0][0]), ['profanity', 'sexual', 'violence', 'tragedy', 'hate', 'shocking']);
});

test('only whole words count, and words YouTube calls fine for ads are left alone', () => {
  assert.deepEqual(of({ title: 'What the Hell? Damn Good Skills in Essex', description: 'Scunthorpe, Dickens, classic assets, a killer whale, analysis of the Raptors', tags: ['cocktail', 'grape'] }), []);
  assert.deepEqual(of({ title: 'KILLED!', description: 'She kills time: "murder".' }), [['violence', [['kills', ['description']], ['killed', ['title']], ['murder', ['description']]]]]);
  assert.deepEqual(of({}), []);
});
