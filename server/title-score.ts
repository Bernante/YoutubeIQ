/** One rule of the title score: the points a title got of the most it can get, and why. */
export type Rule = { rule: 'length' | 'phrase' | 'number' | 'clarity'; points: number; of: number; why: string };
export type TitleScore = { score: number; rules: Rule[] };

/** Lower case words (also 1.0, c++ and c#) with one space between them and around them, so whole words can be looked up. */
export const words = (text: string) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}.+#]+|\.(?!\p{N})|(?<!\p{L})#/gu, ' ').replace(/ +/g, ' ').trim()} `;

const MIN_COPIED = 4; // words: a text with a whole title this long in it copies it
/** Says of a text whether a whole title of `others` stands in it. What stands in `own` is no copy, also when it is somebody's whole title. */
export function copying(others: string[], own: string[] = []): (text: string) => boolean {
  const mine = own.map(words), long = others.map(words).filter((x) => x.trim().split(' ').length >= MIN_COPIED && !mine.some((o) => o.includes(x)));
  return (text) => long.some((x) => words(text).includes(x));
}

function length(title: string): Rule {
  const n = [...title].length;
  const [points, why] = n < 20 ? [10, 'too short to say what the video gives']
    : n < 30 ? [20, 'a bit short']
    : n <= 60 ? [30, 'fits on a phone']
    : n <= 70 ? [20, 'the end may be cut off on a phone']
    : [10, 'the end is cut off in most places'];
  return { rule: 'length', points, of: 30, why: `${n} characters: ${why}` };
}

function phraseRule(title: string, phrase: string): Rule {
  const text = words(title), wanted = words(phrase);
  const [points, why] = text.includes(wanted) ? [25, 'is in the title']
    : wanted.trim().split(' ').every((w) => text.includes(` ${w} `)) ? [15, 'is in the title, but its words are not together']
    : [0, 'is not in the title'];
  return { rule: 'phrase', points, of: 25, why: `The search phrase "${phrase}" ${why}` };
}

function number(title: string): Rule {
  const has = /\p{N}/u.test(title);
  return { rule: 'number', points: has ? 15 : 0, of: 15, why: has ? 'Has a number' : 'Has no number' };
}

function clarity(title: string): Rule {
  const count = (pattern: RegExp) => (title.match(pattern) ?? []).length;
  const problems = [
    count(/(?<!\p{L})\p{Lu}{4,}(?!\p{L})/gu) > 1 && 'more than one word in capitals',
    count(/\s[-–—]\s|[:|]/g) > 1 && 'more than two parts',
    count(/[!?]/g) > 1 && 'more than one ! or ?',
    count(/\p{Extended_Pictographic}/gu) > 0 && 'an emoji',
    count(/#\p{L}/gu) > 0 && 'a hashtag',
    title.trim().split(/\s+/).length > 12 && 'more than 12 words',
  ].filter((p) => p !== false);
  return { rule: 'clarity', points: Math.max(0, 30 - 10 * problems.length), of: 30, why: problems.length ? `Has ${problems.join(', ')}` : 'Easy to read at a glance' };
}

/** The rules above in words, for the pages. Keep them the same. */
export const TITLE_RULES: { rule: Rule['rule']; of: number; text: string }[] = [
  { rule: 'length', of: 30, text: '30 to 60 characters. 20 to 29, or 61 to 70, gives 20 points; shorter or longer gives 10.' },
  { rule: 'phrase', of: 25, text: 'The search phrase you aim for is in the title. Its words, but not together, give 15 points.' },
  { rule: 'number', of: 15, text: 'Has a number.' },
  { rule: 'clarity', of: 30, text: 'Easy to read. 10 points off for each of these: more than one word of 4 or more letters in capitals, more than two parts, more than one ! or ?, an emoji, a hashtag, more than 12 words.' },
];

/**
 * What can be counted in a title, as 0 to 100: a checklist, not a forecast of views (docs/calibration.md). The same title
 * and phrase always give the same score. Without a phrase that rule is left out and the others make up the 100.
 */
export function scoreTitle(title: string, phrase?: string): TitleScore {
  const rules = [length(title), ...(phrase ? [phraseRule(title, phrase)] : []), number(title), clarity(title)];
  const sum = (key: 'points' | 'of') => rules.reduce((all, r) => all + r[key], 0);
  return { score: Math.round((100 * sum('points')) / sum('of')), rules };
}
