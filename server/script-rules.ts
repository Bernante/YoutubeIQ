import type { VideoType } from './ai-tools.ts';
import { PAUSES, type Change } from './script-text.ts';

// What the AI is told for scripts. None of my or anybody's text goes in here: it is in the data.

const PARTS: Record<VideoType, string> = {
  long: `Its parts, in this order; leave out one that doesn't fit the idea:
- the hook, about 10 seconds: the first sentence is the viewer's problem or question, or the most surprising true thing, then what they get. By the fifth second they know what the video is about.
- the promise, about 15 seconds: what they can do or will know at the end, and in how many parts. Hold back one thing that comes later, and do give it later.
- the main idea in one plain picture, when something has to be understood first.
- 2 to 5 main parts, each named after what it is about: one new thing each. Link them: what the last part could not do yet, or what happens next.
- one full example or the real result, only as far as "idea" and "sources" have it.
- the recap: what to remember, and what to do in which case.
- the closing, one or two sentences: the next step, or one question to the viewer.`,
  short: `Its parts, in this order; leave out one that doesn't fit the idea:
- the hook, the first 3 to 5 seconds: the viewer's problem or question, or the most surprising true thing, then what they get.
- the point: the one fact or thought everything else rests on.
- the middle: the steps, or what happened, one thing at a time.
- the limit or catch, one sentence, when there is one.
- the closing, one short sentence: where to find it, or one question to the viewer.`,
};

export const SPOKEN = `Write only words that a voice reads aloud. Short sentences, most under 18 words, one thought each, the way a person talks. Explain a new word in one plain sentence when it first comes. Put a limit right behind the thing it limits. No greeting, introduction of the channel or goodbye, unless "style" has one. No headings, stage directions, sound or picture notes, links, emoji or symbols: a voice can't read them. Use [brackets] for nothing but what is named here; a place to fill in is said in words, such as "your name". No hype words, no urgency.`;

export const LAYOUT = `Paragraphs have an empty line between them. The steps of a list stand on a line of their own each, without an empty line. Begin a paragraph with [pause] when it reveals a result or a catch: that gives ${PAUSES.result} second of silence. Use it rarely.`;

export const facts = (known: string) => `Facts: put a number in brackets, [1], [2] and so on, behind every sentence that says something about the real world that could be wrong: a number, price, date or name, what a product can do, what happened, what people do or think. Do it also when you are sure. Advice, comparisons and examples that are clearly made up need none. In "facts" give for each number its "quote": the words of ${known} that say it, copied letter by letter, 3 to 25 words; an empty quote when they don't say it. The owner then checks those. Build on what ${known} say, and add little of your own: when they say little, explain and compare more, and make up nothing. Write a number that stands there as digits, the same way. A small number that only counts things in this script, such as its parts, is a word: "three parts". The numbers in brackets are notes for the owner: they are not read aloud and don't count as words.
Never say that the owner or the narrator did, tested, used, earned or saved something unless ${known} say so.`;

const STYLE = '"style" is how this channel sounds: write the way its "tone" describes, also where that is stricter than the rules here. Its "examples" are earlier texts of the channel: take over their rhythm, length of sentences, way to begin and to address the viewer, never their facts or whole sentences.';

const WHERE = 'Where "style" or the idea asks for another build, follow that.';

export function scriptRules(has: { type: VideoType; words: number; tone?: string; style?: object; reference?: { transcript?: string } }): string {
  return [
    `You write the script of a YouTube ${has.type === 'short' ? 'Short' : 'video'}. "idea" is what the owner wants to make, "sources" is what the owner knows to be true about it. Explain or tell a story, whatever the idea asks for.`,
    `Length: about ${has.words} words together, no more than 10% above or below. Count while you write. Write in the language of "idea".`,
    `${PARTS[has.type]}\n${WHERE}`,
    `Give each part a short "name" for the owner (never read aloud) and its "text". ${LAYOUT}`,
    SPOKEN,
    has.style && STYLE,
    has.tone && `"tone" is the tone the owner wants for this script.`,
    has.reference && `"reference" is a video whose build the owner likes. Learn from how it is made: how it begins, in which order it tells things, how fast it changes, how it ends. Never use its sentences, and never take a fact, result or story from it: those are somebody else's.${has.reference.transcript ? ' "transcript" is what is said in it, partly heard wrong by a machine.' : ' You only have its title, description and length.'}`,
    facts('"idea" or "sources"'),
  ].filter(Boolean).join('\n\n');
}

const HOW: Record<Change, string> = {
  shorter: 'Make "part" shorter: about half as many words. Keep what it says, its order and its most important facts; drop repeats, side remarks and filler.',
  hook: `Give "part" a stronger beginning. The first sentence makes the right viewer stop: their problem or question said with "you", or the most surprising true thing in it. Say the result or point sooner. Keep the rest and about the same length.`,
  tone: 'Say "part" in the tone that "value" names. Keep what it says, its facts and about the same length.',
  keyword: 'Work "value", the words people search for, into "part": once, or twice when it is long, where a person would say it. Keep what it says and about the same length.',
};

export function changeRules(change: Change, has: { tone?: string; style?: object }): string {
  return [
    `You change one part of the script of a YouTube video. "script" is all of it, for you to know what comes before and behind; "part" is the only piece you write again. Give its new "text", which goes exactly where "part" stood: it must fit what stands before and behind it. Write in the language of "part".`,
    HOW[change],
    'Words in [brackets] are notes and lines that start with # are headings: leave them out.',
    LAYOUT + ' Keep the lines and paragraphs of "part" where they still fit.',
    SPOKEN,
    has.style && STYLE + ' Its rules on how a script begins and ends hold only when "part" is that beginning or end.',
    has.tone && change !== 'tone' && '"tone" is the tone the owner wants for this script.',
    facts('"idea", "sources" or "script"').replace('when they say little, explain and compare more, and make up nothing', 'add no new claim'),
  ].filter(Boolean).join('\n\n');
}
