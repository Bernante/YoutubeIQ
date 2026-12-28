// What our own code decides about an idea of the AI (DECISIONS #53). The web app reads this file too: nothing of Node.js here.
import { copying, words } from './title-score.ts';
import type { VideoType } from './ai-tools.ts';
import type { AboutChannel } from './analysis-rules.ts';

export const MAX_OWN = 1_000; // characters of an idea or niche I type
export const DAILY_IDEAS = 10, ASKED_IDEAS = 6;

/** What the AI was given to make ideas from. */
export type Part =
  | { kind: 'outlier' | 'my-video'; id: string; title: string; type: VideoType; timesUsualViews: number | null; channel?: string }
  | { kind: 'topic' | 'keyword' | 'typed' | 'liked'; text: string };
/** `n`: how an idea names it. */
export type Given = Part & { n: number };
/** A source as it is kept: a video's title and score are null after 30 days (DECISIONS #7). */
export type Source =
  | { kind: 'outlier' | 'my-video'; id: string; title: string | null; times: number | null }
  | { kind: 'topic' | 'keyword' | 'typed' | 'liked'; text: string };

export type IdeasData = {
  count: number; type?: VideoType; sources: Given[];
  /** Titles of my newest videos, and of ideas I got before. */
  myVideos: string[]; earlier: string[]; dismissed: string[]; saved: string[];
  /** What the channel is, in my corrected words (server/channel-analysis.ts). */
  about?: AboutChannel;
};
export type IdeaDraft = { title: string; angle: string; why: string; phrase: string; type: VideoType; sources: Source[] };
export type IdeasAnswer = { label: string; ideas: IdeaDraft[] };

export type Prediction = 'very-high' | 'high' | 'medium' | 'low';
export const PREDICTION_TEXT: Record<Prediction, string> = { 'very-high': 'Very high', high: 'High', medium: 'Medium', low: 'Low' };
/** From this middle score, with at least this many videos like it. Below all of them: Low. */
const LEVELS: [Prediction, times: number, videos: number][] = [['very-high', 3, 5], ['high', 2, 2], ['medium', 1, 1]];
/** The rule in words, for the page. Keep it the same as LEVELS and `predict`. */
export const PREDICTION_RULE = [
  "It is youtubeIQ's own rule, not the AI's opinion, not a number from YouTube, and a weak sign rather than a promise.",
  'We take the videos the idea is made from and every video we count that shares two or more main words with its title, of the same kind (long or Shorts). Each has a score: its views against the usual views of its channel. The middle one of those scores decides.',
  'Very high: 3 times the usual views or more, from at least 5 videos. High: 2 times or more, from at least 2 videos. Medium: from the usual views up. Low: under the usual views.',
  'Without any video like it there is no prediction. Tried on 795 real videos (docs/calibration.md): of those the rule calls Low, 14 in 100 got twice the usual views or more; of Medium, 20 in 100. High and Very high came up too rarely to judge.',
];

const SMALL = new Set('a an and are as at be but by can did do does for from get how i if in is it its just me my new no not of on or our so than that the their them then these they this to too up us vs was we what when where which who why will with you your'.split(' '));
/** The words that say what a title is about, without a plural s and numbers. */
export const mainWords = (text: string) => new Set(words(text).trim().split(' ').filter((w) => w.length > 1 && !SMALL.has(w) && !/^[\d.]+$/.test(w)).map((w) => w.replace(/(?<=\p{L}{3})s$/u, '')));
const shared = (a: Set<string>, b: Set<string>) => [...a].filter((w) => b.has(w)).length;
const SAME = 0.7; // of all main words of both titles
/** Two titles for the same video. */
export function sameIdea(a: string, b: string): boolean {
  if (words(a) === words(b)) return true;
  const versions = [a, b].map((t) => words(t).trim().split(' ').slice(1).filter((w) => /^[\d.]+$/.test(w)).join()); // GPT 5 is not GPT 6; a number in front only counts things
  if (versions[0] && versions[1] && versions[0] !== versions[1]) return false;
  const x = mainWords(a), y = mainWords(b), both = shared(x, y);
  return both > 1 && both / (x.size + y.size - both) >= SAME;
}

type Scored = { id: string; title: string; type: VideoType; score: number | null };
export const middle = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b), mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

/** How well videos like this idea did; null when there is none. */
export function predict(idea: Pick<IdeaDraft, 'title' | 'type' | 'sources'>, videos: Scored[]): { prediction: Prediction; similar: { count: number; middle: number } } | null {
  const named = new Set(idea.sources.flatMap((s) => ('id' in s ? s.id : []))), about = mainWords(idea.title);
  const scores = [...new Map(videos.map((v) => [v.id, v])).values()]
    .filter((v) => v.score !== null && v.type === idea.type && (named.has(v.id) || shared(about, mainWords(v.title)) > 1)).map((v) => v.score!);
  if (!scores.length) return null;
  const times = middle(scores);
  return { prediction: LEVELS.find(([, from, atLeast]) => times >= from && scores.length >= atLeast)?.[0] ?? 'low', similar: { count: scores.length, middle: Math.round(times * 10) / 10 } };
}

/** The videos with a score among what the AI was given. */
export const scoredOf = (given: Given[]): Scored[] => given.flatMap((s) => ('id' in s ? [{ id: s.id, title: s.title, type: s.type, score: s.timesUsualViews }] : []));

/** Money, a percentage, or how many times or views: nothing an idea can know. */
const FIGURE = /[$€£₱]\s*\d[\d.,]*|\d[\d.,]*\s*(?:%|(?:x|times|percent|(?:[km]\s*)?views|dollars)\b)/gi;
const figuresIn = (text: string) => (text.match(FIGURE) ?? []).map((x) => x.toLowerCase().replace(/\s|[.,]+$/g, ''));

/** Says of a text whether it has such a figure that isn't in what I `said`. */
export function madeUpFigure(said: string): (text: string) => boolean {
  const known = new Set(figuresIn(said));
  return (text) => figuresIn(text).some((x) => !known.has(x));
}

/**
 * The AI's ideas that stand on something: each names sources it was really given, and is no copy of somebody's title, no repeat of a
 * video of mine and none of an earlier or dismissed idea. What I typed, or the idea I liked, is always a source.
 */
export function ideasFrom(found: (Omit<IdeaDraft, 'sources'> & { sources: number[] })[], data: IdeasData): IdeaDraft[] {
  const start = data.sources.filter((s) => s.kind === 'typed' || s.kind === 'liked').map((s) => s.n);
  const others = data.sources.flatMap((s) => (s.kind === 'outlier' ? s.title : []));
  const mine = data.sources.flatMap((s) => ('text' in s ? s.text : [])), copied = copying(others, mine);
  const figure = madeUpFigure(mine.concat(data.myVideos).join('\n'));
  const known = [...others, ...data.sources.flatMap((s) => (s.kind === 'my-video' ? s.title : s.kind === 'liked' ? s.text : [])), ...data.myVideos, ...data.earlier, ...data.dismissed, ...data.saved];
  const ideas: IdeaDraft[] = [];
  for (const { sources, ...idea } of found) {
    const named = new Set([...start, ...sources]);
    const real = data.sources.filter((s) => named.has(s.n)).map((s): Source => ('id' in s ? { kind: s.kind, id: s.id, title: s.title, times: s.timesUsualViews } : { kind: s.kind, text: s.text }));
    if (!real.length || copied(idea.title) || figure(idea.title) || [...known, ...ideas.map((i) => i.title)].some((t) => sameIdea(t, idea.title))) continue;
    // Kept for good, so nothing of other people's videos may be in it: the sources, which go after 30 days, say that.
    const own = (text: string) => (copied(text) || figure(text) ? '' : text);
    ideas.push({ ...idea, type: data.type ?? idea.type, angle: own(idea.angle), why: own(idea.why), sources: real });
  }
  return ideas.slice(0, data.count);
}

/** What the AI is told. The arguments only say which parts the data has: none of their text goes in here. */
export function ideaRules({ count, from, about }: { count: number; from: 'daily' | 'own' | 'like'; about: boolean }): string {
  return [
    `You find ideas for the next videos of a YouTube channel. Give up to ${count} different ideas, the strongest first. Fewer is right when the data carries fewer: never fill up with an idea that stands on nothing.`,
    from === 'own' && 'The owner typed "typed" in the sources: an idea or a niche. Every idea must be a different direction for it: another angle, viewer, question or form. Stay with what it says.',
    from === 'like' && 'The owner likes "liked" in the sources: give more like it, with the same kind of subject and viewer, but each its own video and not the same one in other words.',
    `"sources" is everything you may build on, each with a number "n": "outlier" is a video of somebody else with the times it got its channel's usual views (under 1 means it did badly: learn what to stay away from), "my-video" is a video of this channel, "topic" is what the channel is about, and "keyword" is what people search for. In "sources" of an idea, name the numbers of those it really comes from, 1 to 4 of them. Never name one that has nothing to do with it.`,
    '"myVideos" are videos this channel has already: never suggest one again. "earlier" and "saved" are ideas the owner has already: give others. "saved" shows the owner\'s taste. The owner does not want "dismissed": stay away from their subject and angle, not only from their words.',
    'For each idea give: "title", a working title of 69 characters at most, better 30 to 60; "angle", one or two sentences on what the video shows and what the viewer gets; "why", one short sentence on why it can work for this channel now, going by its sources; "phrase", the 2 to 4 words people would type to find it; "type", "long" or "short".',
    about && '"about" is what the channel is, corrected by its owner: what it is about, who it is for, and its kinds of videos with how well they do. Every idea must fit this channel and these viewers, and most of them a kind of video that does better than usual when there is one. It is no source: never name it in "sources".',
    '"makes" says how many of the channel\'s newest videos are long and how many are Shorts: give mostly the kind it makes. When "type" is given, every idea is of that type.',
    'Write in the language of "typed" when it is there, else of "myVideos", else in English.',
    'Take the subject and what makes people click from a source, never its title with a word or two changed. The owner has not made the video yet: never write as if a test, a result, money, a number of days or a reaction already exists, and never take one from somebody else\'s video. Say nothing as a fact that the data does not say: an idea can ask it as a question instead. Write no numbers of views or scores, no expected views, and no titles of others in "angle" and "why". No emoji, no hashtags, no words in capitals just to be loud. Use plain words.',
  ].filter(Boolean).join('\n');
}
