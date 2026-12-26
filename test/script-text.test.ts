import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkedText, claims, compareScripts, partOf, putPart, sentences, voiceVersion, writeScript } from '../server/script-text.ts';

test('the voice version: break tags where a voice needs them, and the seconds they add', () => {
  const voice = voiceVersion(`## Hook
You explain the same thing every day. This fixes it.

## Steps
Open the settings.
Click **Memory**. [check this]
Turn it on.

[pause] And it remembers you.

## Closing
The prompt is in the pinned comment.`);
  assert.equal(voice.text, `You explain the same thing every day. This fixes it. <break time="0.6s" />

Open the settings. <break time="0.3s" />
Click Memory. <break time="0.3s" />
Turn it on. <break time="1.0s" />

And it remembers you. <break time="0.8s" />

The prompt is in the pinned comment.`);
  assert.deepEqual([voice.words, voice.breaks, voice.pauseSeconds], [29, 5, 3]);
  assert.equal(voice.spokenSeconds, 10.4); // 29 words at 168 a minute
  assert.equal(voice.seconds, 13.4);
});

test('the voice version keeps break tags of my own, counts them, and never reads notes aloud', () => {
  const voice = voiceVersion('One. <break time="1.5s" />\n\nTwo <break time="500ms" /> three.\n\n[pause]\n\n[On screen: a map]\nFour.\n');
  assert.equal(voice.text, 'One. <break time="1.5s" />\n\nTwo <break time="500ms" /> three. <break time="1.0s" />\n\nFour.');
  assert.deepEqual([voice.words, voice.breaks, voice.pauseSeconds], [4, 3, 3]);
  assert.equal(voiceVersion('One.\n\nTwo. [pause] Three.\n\nFour.').text, 'One. <break time="0.6s" />\n\nTwo. <break time="1.0s" /> Three. <break time="0.8s" />\n\nFour.');
  assert.deepEqual([voiceVersion('').text, voiceVersion(' \n## Hook\n[pause]').text, voiceVersion('').seconds], ['', '', 0]);
});

test('sentences end where a voice stops, not at a decimal point', () => {
  assert.deepEqual(sentences('It costs $3.50 a month. "Really?" Yes! And'), ['It costs $3.50 a month.', '"Really?"', 'Yes!', 'And']);
});

const write = (text: string, facts: { n: number; quote: string }[], sources = '', reference = '') => writeScript([{ name: 'Hook', text }], facts, { sources, reference });
const NOTES = 'The Pro plan costs $20 a month. It was released on 3 May 2026 and has 268,000 stars. 60% of users are new.';

test('a claim that is not in my sources is marked "check this", whatever the AI says about it', () => {
  const text = write('The Pro plan costs $20 a month [1]. It came out in May [2]. Ten million people use it [3]. It won a prize [4]. Try it today.',
    [{ n: 1, quote: 'Pro plan costs $20 a month' }, { n: 2, quote: 'released on 3 May' }, { n: 3, quote: 'ten million people' }], NOTES);
  assert.equal(text, '## Hook\n\nThe Pro plan costs $20 a month. It came out in May. Ten million people use it. [check this] It won a prize. [check this] Try it today.');
  assert.deepEqual(claims(text).map((c) => c.sentence), ['Ten million people use it.', 'It won a prize.']);
  // A number is looked up by our code: a quote that is really there does not cover another number, and none needs a hint of the AI.
  assert.match(write('The Pro plan costs $25 a month [1].', [{ n: 1, quote: 'Pro plan costs' }], NOTES), /\$25 a month\. \[check this\]$/);
  assert.match(write('It saves 40 hours.', [], NOTES), /\[check this\]$/);
  assert.match(write('It has millions of fans. Over ninety percent stay.', [], ''), /fans\. \[check this\] .*stay\. \[check this\]$/);
  for (const fine of ['It has 268000 stars.', '60 percent are new.', 'Step 3 is easy.', '1. Open it.']) assert.doesNotMatch(write(fine, [], NOTES), /check this/, fine);
  assert.match(write('It is the best [1].', [{ n: 1, quote: 'the' }], NOTES), /check this/, 'a word proves nothing');
  assert.match(write('It is free [1]!', [], NOTES), /It is free! \[check this\]$/);
});

test('a claim stays marked when the quote has nothing to do with it, or the number is only written in another way', () => {
  const marked = (text: string, facts: { n: number; quote: string }[] = [], sources = NOTES) => /check this/.test(write(text, facts, sources));
  assert.ok(marked('It was banned in France [1].', [{ n: 1, quote: 'The Pro plan' }]));
  assert.ok(marked('Most companies use it [1, 2].', [{ n: 1, quote: 'The Pro plan costs' }]));
  assert.ok(marked('It costs €3,50.', [], 'It costs €350.'));
  assert.ok(!marked('It costs €3,50 and has 268,000 stars.', [], 'It costs 3.50 and has 268000 stars.'));
  assert.ok(marked('It costs twenty dollars.'));
  for (const text of ['On day 40 they died.', 'Reason 300 people left.']) assert.ok(marked(text), text);
});

test('a title or initial does not end a sentence, so its claim is marked and shown whole', () => {
  assert.deepEqual(claims('Yes. Dr. Lee won. [check this] El Sr. L. Diaz too.').map((c) => c.sentence), ['Dr. Lee won.']);
  assert.match(write('It works [1], e.g. with most banks.', [{ n: 1, quote: '' }]), /It works, e\.g\. with most banks\. \[check this\]$/);
  assert.equal(checkedText('## Costs 49 dollars\n\nMr. A has 5 cats. [check this]\nOk.').trim(), 'Ok.', 'a heading of the AI proves nothing');
});

test('a line copied from the reference video is left out; my own words are not', () => {
  const theirs = 'Today I will show you the seven tools that changed how I work every day. Stay to the end. Now look.';
  const text = write('You waste time. Today I will show you the seven tools that changed how you work. Stay to the end. Open it.', [], '', theirs);
  assert.equal(text, '## Hook\n\nYou waste time. [line left out: it was copied from the reference video] Stay to the end. Open it.');
  assert.doesNotMatch(write('Today I will show you the seven tools that changed how I work every day.', [], 'Today I will show you the seven tools that changed how I work every day', theirs), /left out/);
  // Short sentences in a row, each too short to be a copy by itself.
  assert.doesNotMatch(write('Work every day. Stay to the end. Now look.', [], '', theirs), /Stay/);
});

test('the AI adds no notes, headings or tags of its own, except the longer pause', () => {
  assert.equal(write('# Title\n[On screen: x] One.\n\n\n\n[PAUSE] Two <break time="9s" /> three.  \n[check this]', []), '## Hook\n\nOne.\n\n[pause] Two three.');
  assert.equal(writeScript([{ name: ' # A \n b ', text: 'x' }, { name: 'Empty', text: '[note]' }], [], { sources: '', reference: '' }), '## A b\n\nx');
  assert.equal(writeScript([{ name: 'one two three four five six seven', text: 'x' }], [], { sources: '', reference: '' }), '## one two three four five six\n\nx');
  assert.equal(write('Two. [pause] Three.', []), '## Hook\n\nTwo.\n\n[pause] Three.');
});

test('a changed part goes where it was, also when the text around it changed', () => {
  assert.equal(putPart('a b a', 'a', 'X', 3), 'a b X');
  assert.equal(putPart('new start a b a', 'a b', 'X', 0), 'new start X a');
  assert.equal(putPart('gone', 'a b', 'X', 0), null);
  assert.equal(putPart('a', 'a', '$&', 0), '$&');
});

test('two versions side by side: what went, what came, what stayed', () => {
  assert.deepEqual(compareScripts('One. Two. Three.\n\nFour.', 'One. Three.\n\nNew. Four.'), [
    { how: 'same', text: 'One. ' }, { how: 'gone', text: 'Two. ' }, { how: 'same', text: 'Three.\n\n' }, { how: 'new', text: 'New. ' }, { how: 'same', text: 'Four.' },
  ]);
  assert.deepEqual(compareScripts('Same.', 'Same.'), [{ how: 'same', text: 'Same.' }]);
});

test('the part to change: what I selected, without its heading and with its mark', () => {
  const script = '## Hook\n\n[pause] It is fast. [check this] Really.\n\n## Next\n\nOpen it.';
  const pick = (part: string) => partOf(script, script.indexOf(part), script.indexOf(part) + part.length);
  assert.deepEqual(pick('It is fast.'), { part: 'It is fast. [check this]', from: 17 });
  assert.deepEqual(pick('## Hook\n\n[pause] It is fast. [check this] Really.\n\n'), { part: 'It is fast. [check this] Really.', from: 17 });
  for (const wrong of ['', '\n\n', '## Hook', '[check this]']) assert.match(pick(wrong) as string, /Select a part/, wrong);
  assert.deepEqual(pick('It is fast. [che'), { part: 'It is fast. [check this]', from: 17 });
  assert.deepEqual(pick('eck this] Reall'), { part: 'Really', from: 42 });
  assert.deepEqual(pick('s fas'), { part: 'is fast', from: 20 });
  assert.deepEqual(pick('ook\n\n[pause] It is fast.'), { part: 'It is fast. [check this]', from: 17 });
  assert.match(pick('Really.\n\n## Next\n\nOpen') as string, /inside one part/);
  assert.match(partOf('a'.repeat(6_001), 0, 6_001) as string, /at most 6,000/);
});
