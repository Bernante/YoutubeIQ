import { words } from './title-score.ts';

// The text of a script, for the server and the page. Lines that start with # and notes in [brackets] are never read aloud.

/** Measured on the owner's own voice; an estimate for any other. shortcut: one pace for all, move it to the style profile when a voice differs much. */
export const WORDS_A_MINUTE = 168;
/** Seconds of silence. `result`: before a paragraph that starts with [pause]. */
export const PAUSES = { step: 0.3, paragraph: 0.6, closing: 0.8, result: 1 };
/** What the page and the server take, in characters. */
export const MAX_IDEA = 5_000, MAX_SOURCES = 15_000, MAX_TRANSCRIPT = 15_000, MAX_SCRIPT = 80_000, MAX_PART = 6_000, MAX_STYLE = 2_000, MAX_EXAMPLES = 10_000;
/** The lengths to pick from. The longest is what the laptop's AI can write within its 3 minutes for an answer. */
export const LENGTHS = { long: [180, 300, 480, 600, 720, 900], short: [30, 45, 60, 90, 180] } as const;
export const CHANGES = ['shorter', 'hook', 'tone', 'keyword'] as const;
export type Change = (typeof CHANGES)[number];
export const CHECK = '[check this]';
const LEFT_OUT = '[line left out: it was copied from the reference video]';
const COPIED_WORDS = 8; // in a row
const NAME_WORDS = 6; // of a part, so it can't be a copied line

const NOTE = /[ \t]*\[[^\]\n]*\]/g, PAUSE = /\[pause\]/i, HEADING = /^\s*#/;
const BREAK = /<break\s+time="([\d.]+)(ms|s)"\s*\/?>/gi, ENDS_IN_BREAK = /<break[^<>]*>\s*$/i;
const round = (seconds: number) => Math.round(seconds * 10) / 10;
const breakTag = (seconds: number) => ` <break time="${seconds.toFixed(1)}s" />`;
const countWords = (text: string) => text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

export type Voice = { text: string; words: number; /** Break tags. */ breaks: number; spokenSeconds: number; pauseSeconds: number; seconds: number };

/** The script as a text-to-speech voice reads it, with ElevenLabs break tags: short ones between the lines of a list, longer ones between paragraphs. */
export function voiceVersion(script: string): Voice {
  const lines: { text: string; newParagraph: boolean; result: boolean }[] = [];
  let newParagraph = true, result = false;
  for (const raw of script.split('\n')) {
    const heading = HEADING.test(raw), text = heading ? '' : raw.replace(/^\s*\[pause\]/i, '').replace(/\s*\[pause\]/gi, breakTag(PAUSES.result)).replace(NOTE, '').replace(/\*\*/g, '').replace(/^\s*[-•*]\s+/, '').trim();
    result ||= !heading && /^\s*\[pause\]/i.test(raw);
    if (!text) { newParagraph ||= heading || !raw.trim(); continue; }
    lines.push({ text, newParagraph, result });
    newParagraph = result = false;
  }
  const closing = lines.findLastIndex((l) => l.newParagraph);
  const text = lines.map((line, i) => {
    const next = lines[i + 1];
    if (!next) return line.text;
    const pause = next.result ? PAUSES.result : i + 1 === closing ? PAUSES.closing : next.newParagraph ? PAUSES.paragraph : PAUSES.step;
    return line.text + (ENDS_IN_BREAK.test(line.text) ? '' : breakTag(pause)) + (next.newParagraph ? '\n\n' : '\n');
  }).join('');
  const breaks = [...text.matchAll(BREAK)], pauseSeconds = round(breaks.reduce((all, [, time, unit]) => all + Number(time) / (unit.toLowerCase() === 'ms' ? 1000 : 1), 0));
  const said = countWords(text.replace(BREAK, ' ')), spoken = round(said / WORDS_A_MINUTE * 60);
  return { text, words: said, breaks: breaks.length, spokenSeconds: spoken, pauseSeconds, seconds: round(spoken + pauseSeconds) };
}

/** A full stop that ends no sentence: titles, initials. shortcut: the usual ones only; any other splits a sentence in two, which are then checked one by one. */
const ABBREVIATION = /(?:^|[\s("“])(?:Dr|Dra|Mr|Mrs|Ms|Sr|Sra|Jr|St|Prof|Gen|Capt|Lt|Sgt|Col|vs|approx|e\.g|i\.e|\p{Lu})\.[ \t]+$/u;

/** Pieces of a text that give it back when joined: each ends after a sentence, with the notes and the space behind it. */
function pieces(text: string): string[] {
  const all: string[] = [];
  for (const piece of text.match(/(?:[ \t]*\d+[.)][ \t]+)?[^\n]*?[.!?…]+["”’')\]]*(?=\s|$)(?:[ \t]*\[[^\]\n]*\])*\s*|[^\n]+\n*|\n+/g) ?? []) {
    if (all.length && ABBREVIATION.test(all.at(-1)!)) all[all.length - 1] += piece;
    else all.push(piece);
  }
  return all;
}

export const sentences = (text: string) => pieces(text).map((p) => p.trim()).filter(Boolean);

/** The sentences marked "check this"; `at` and `end`: where the sentence starts, and where its mark ends. */
export function claims(script: string): { sentence: string; at: number; end: number }[] {
  const found: { sentence: string; at: number; end: number }[] = [];
  let from = 0;
  for (const piece of pieces(script)) {
    const mark = piece.lastIndexOf(CHECK), sentence = piece.replace(NOTE, '').trim();
    if (mark >= 0) found.push({ sentence, at: from + piece.search(/\S/), end: from + mark + CHECK.length });
    from += piece.length;
  }
  return found;
}

/** The script without its sentences that still need a check: what the owner has looked at. */
export const checkedText = (script: string) => pieces(script.split('\n').filter((l) => !HEADING.test(l)).join('\n')).filter((p) => !p.includes(CHECK)).join('').replace(NOTE, '');

/** 268,000 as 268000, and 3,50 as 3.50. */
const numbersIn = (text: string) => (text.match(/\d+(?:[.,]\d+)*/g) ?? []).map((x) => x.replace(/,(?=\d{3}(?!\d))/g, '').replace(/,/g, '.'));
/** Numbers as words that are hardly ever just a count of the script's own parts. shortcut: English only, the AI must name the others. */
const SPELLED = /\b(eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|(?:twen|thir|for|fif|six|seven|eigh|nine)ty|hundreds?|thousands?|millions?|billions?|trillions?|percent)\b/gi;
/** Numbers that only count the script's own parts. */
const COUNTING = /^\s*\d+[.)]\s|\b(?:step|part|number|tip)\s+\d+/gi;

const FILLER = new Set('the and for with was were that this are has had have you your can not but from its they will all about into than then when what who how'.split(' '));
/** The beginnings of the words that carry the sense, so "cost" and "costs" are the same. */
const stems = (text: string) => words(text).trim().split(' ').filter((w) => (w.length > 2 || /\d/.test(w)) && !FILLER.has(w)).map((w) => w.slice(0, 5).replace(/s$/, ''));

/** Whether a sentence says something my sources don't. `quotes`: where in them the AI says it stands; undefined where it names no place. A quote counts only when it is there and shares a word with the sentence. */
function isUnproven(sentence: string, quotes: (string | undefined)[], sources: string): boolean {
  const known = words(sources), says = new Set(stems(sentence));
  const standsThere = (quote = '') => (words(quote).trim().includes(' ') || /\d/.test(quote)) && known.includes(words(quote)) && stems(quote).some((x) => says.has(x));
  if (!quotes.every(standsThere)) return true;
  const numbers = new Set(numbersIn(sources));
  if (numbersIn(sentence.replace(COUNTING, ' ')).some((x) => !numbers.has(x))) return true;
  return !quotes.length && (sentence.match(SPELLED) ?? []).some((x) => !known.includes(words(x)) && !(/percent/i.test(x) && sources.includes('%')));
}

/** Which of these sentences have 8 words in a row, or are short and lie whole within 8, that somebody else said and I did not. */
export function copiedIn(all: string[], theirs: string, mine: string): boolean[] {
  if (!theirs.trim()) return all.map(() => false);
  const said = all.flatMap((s, i) => words(s).trim().split(' ').filter(Boolean).map((word) => ({ word, i }))), hit = said.map(() => false);
  const reference = words(theirs), own = words(mine);
  for (let at = 0; at + COPIED_WORDS <= said.length; at++) {
    const row = ` ${said.slice(at, at + COPIED_WORDS).map((x) => x.word).join(' ')} `;
    if (reference.includes(row) && !own.includes(row)) hit.fill(true, at, at + COPIED_WORDS);
  }
  const of = Map.groupBy(said.map(({ i }, at) => ({ i, hit: hit[at] })), (x) => x.i);
  return all.map((_, i) => { const w = of.get(i) ?? [], hits = w.filter((x) => x.hit).length; return hits > 0 && hits >= Math.min(COPIED_WORDS, w.length); });
}

export type Fact = { n: number; quote: string };
/** `sources`: what I gave as true. `reference`: what somebody else says in the reference video. */
export type Material = { sources: string; reference: string };

/** The AI's text of one part: only words to read, line breaks, [pause] and our own marks. The AI writes [1] after a claim and gives the place in my sources as a fact. */
export function markText(text: string, facts: Fact[], { sources, reference }: Material): string {
  const clean = text.replace(/\r\n?/g, '\n').replace(BREAK, ' ').split('\n').filter((l) => !HEADING.test(l)).map((l) => l
    .replace(/\[(\d+(?:\s*[,;–-]\s*\d+)+)\]/g, (_, all: string) => all.match(/\d+/g)!.map((x) => `[${x}]`).join(''))
    .replace(/\[pause[^\]]*\]/gi, '\u0001').replace(/[ \t]*\[(?!\d+\])[^\]\n]*\]/g, '').replace(/(\S)[ \t]*\u0001/g, '$1\n\n\u0001').replace(/\u0001\s*/g, '[pause] ')
    .replace(/((?:\s*\[\d+\])+)([.!?…]+["”’')]*)/g, '$2$1').replace(/[ \t]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  const all = pieces(clean), bare = all.map((p) => p.replace(NOTE, '').trim()), copied = copiedIn(bare, reference, sources);
  return all.map((piece, i) => {
    const space = /\s*$/.exec(piece)![0];
    if (!bare[i]) return piece;
    const quotes = [...piece.matchAll(/\[(\d+)\]/g)].map(([, n]) => facts.find((f) => f.n === Number(n))?.quote);
    const start = PAUSE.test(piece) ? '[pause] ' : '';
    if (copied[i]) return start + LEFT_OUT + space;
    return start + bare[i] + (isUnproven(bare[i], quotes, sources) ? ' ' + CHECK : '') + space;
  }).join('').trim();
}

/** The AI's parts as one text, each under its name. */
export function writeScript(parts: { name: string; text: string }[], facts: Fact[], material: Material): string {
  return parts.map(({ name, text }) => ({ name: name.replace(/[#\s]+/g, ' ').trim().split(' ').slice(0, NAME_WORDS).join(' '), text: markText(text, facts, material) }))
    .filter((p) => p.text).map((p) => `## ${p.name}\n\n${p.text}`).join('\n\n');
}

/** `script` with `now` in the place of `part`, at the one nearest to where it was; null when it is not in there any more. */
export function putPart(script: string, part: string, now: string, near: number): string | null {
  let best = -1;
  for (let at = script.indexOf(part); at >= 0; at = script.indexOf(part, at + 1)) if (best < 0 || Math.abs(at - near) < Math.abs(best - near)) best = at;
  return best < 0 ? null : script.slice(0, best) + now + script.slice(best + part.length);
}

export type Difference = { how: 'same' | 'gone' | 'new'; text: string };

/** What changed from one version to another, sentence by sentence. */
export function compareScripts(before: string, after: string): Difference[] {
  const a = pieces(before), b = pieces(after), same = (i: number, j: number) => a[i].trim() === b[j].trim();
  // The longest row of sentences both have, from the end.
  const long = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) long[i][j] = same(i, j) ? long[i + 1][j + 1] + 1 : Math.max(long[i + 1][j], long[i][j + 1]);
  const out: Difference[] = [];
  const add = (how: Difference['how'], text: string) => { if (out.at(-1)?.how === how) out.at(-1)!.text += text; else out.push({ how, text }); };
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && same(i, j)) { add('same', b[j]); i++; j++; }
    else if (j >= b.length || (i < a.length && long[i + 1][j] >= long[i][j + 1])) add('gone', a[i++]);
    else add('new', b[j++]);
  }
  return out;
}

/**
 * The part of a script from `from` to `to` that can be changed: without the space, heading and [pause] it begins with, and with
 * the "check this" right behind it. A string says why there is none.
 */
export function partOf(script: string, from: number, to: number): { part: string; from: number } | string {
  let start = from, end = to;
  const letter = /[\p{L}\p{N}]/u, note = (at: number) => [...script.matchAll(NOTE)].find((m) => m.index < at && at < m.index + m[0].length);
  const line = script.lastIndexOf('\n', start - 1) + 1;
  if (start < end && HEADING.test(script.slice(line, start + 1))) start = Math.min(end, (script.indexOf('\n', start) + 1) || end);
  const cut = note(start), cutEnd = note(end);
  if (start < end && cut) start = Math.min(end, cut.index + cut[0].length);
  if (start < end && cutEnd) end = cutEnd.index + cutEnd[0].length;
  while (start < end && start > 0 && letter.test(script[start]) && letter.test(script[start - 1])) start--;
  while (start < end && end < script.length && letter.test(script[end]) && letter.test(script[end - 1])) end++;
  const skip = /^(?:\s+|#[^\n]*(?:\n|$)|\[pause\])/i;
  for (let m = skip.exec(script.slice(start, end)); m; m = skip.exec(script.slice(start, end))) start += m[0].length;
  end = start + script.slice(start, end).trimEnd().length;
  const mark = script.slice(end);
  if (/^[ \t]*\[check this\]/.test(mark)) end += mark.indexOf(CHECK) + CHECK.length;
  const part = script.slice(start, end);
  if (!/[\p{L}\p{N}]/u.test(part.replace(NOTE, ''))) return 'Select a part of the script first.';
  if (/^\s*#/m.test(part)) return 'Select text inside one part, not across a heading.';
  if (part.length > MAX_PART) return `Select a shorter part: at most ${MAX_PART.toLocaleString('en-US')} characters.`;
  return { part, from: start };
}
