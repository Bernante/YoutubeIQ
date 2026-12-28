// What our own code counts and checks in the channel analysis (DECISIONS #63). The web app reads this file too: nothing of Node.js here.
import type { VideoType } from './ai-tools.ts';
import { numbersIn } from './coach-rules.ts';
import { OVER, UNDER } from './feed-rules.ts';
import { madeUpFigure, mainWords, middle as median } from './idea-rules.ts';
import { words } from './title-score.ts';

/** YouTube's names of traffic sources, in words. */
export const TRAFFIC: Record<string, string> = {
  ADVERTISING: 'Ads', ANNOTATION: 'Annotations', CAMPAIGN_CARD: 'Campaign cards', END_SCREEN: 'End screens', EXT_URL: 'Other websites and apps', HASHTAGS: 'Hashtag pages', LIVE_REDIRECT: 'Live redirects',
  NO_LINK_EMBEDDED: 'Embedded on other websites', NO_LINK_OTHER: 'Direct or unknown', NOTIFICATION: 'Notifications', PLAYLIST: 'Playlists', PRODUCT_PAGE: 'Product pages', PROMOTED: 'YouTube promotions',
  RELATED_VIDEO: 'Suggested videos', SHORTS: 'Shorts feed', SHORTS_CONTENT_LINKS: 'Links in Shorts', SOUND_PAGE: 'Sound pages', SUBSCRIBER: 'Home page and subscriptions', VIDEO_REMIXES: 'Remixes',
  WATCH_WITH: 'Watch With', YT_CHANNEL: 'Channel pages', YT_OTHER_PAGE: 'Other YouTube pages', YT_SEARCH: 'YouTube search',
};

export const SECTIONS = ['positioning', 'audience', 'formats'] as const;
export type Section = (typeof SECTIONS)[number];
export const NEWEST = 50, MIN_VIDEOS = 5; // public videos
export const MAX_LINE = 300, MAX_LINES = 40;
const MIN_NAMED = 3; // videos that must carry a line
export const SETTLED_DAYS = 7;
const MIN_SETTLED = 3, MIN_USUAL = 5, MIN_USUAL_VIEWS = 10;
export const ANALYTICS_DAYS = 90, MIN_ANALYTICS_VIEWS = 100;

/** One of my videos as the AI gets it; an answer names it by `n`. `timesUsual`: null when it is too new, or there is too little to compare with. */
export type AnalysedVideo = { n: number; id: string; title: string; type: VideoType; length: string; views: number; daysOld: number; timesUsual: number | null; tags: string[]; description: string };
/** `private`: from YouTube Analytics, which only my connection gives. */
export type Fact = { n: number; text: string; private: boolean };
export type AnalysisData = { channel: string; videos: AnalysedVideo[]; /** The usual views of each kind. */ usual: Record<VideoType, number | null>; facts: Fact[]; /** My own lines, and the AI's that I took away or changed. */ owner: { section: Section; text: string }[]; removed: string[] };
type Said = { text: string; videos: number[]; facts: number[] };
export type AnalysisAnswer = { positioning: Said[]; audience: Said[]; formats: { text: string; type: VideoType; videos: number[] }[] };

/** How the videos of a kind did. `settled`: those old enough to count; `views`: their usual (median) views; `usual`: those of all my videos of the type. */
export type Result = { type: VideoType; settled: number; views: number | null; usual: number | null };
/** What a line rests on. `videos`: the newest of the `count` it names, `of` all that were looked at. */
export type Basis = { videos: { id: string; title: string }[]; count: number; of: number; facts: string[]; result: Result | null };
export type LineDraft = { section: Section; text: string; private: boolean; basis: Basis };

/** What other AI tools are told of the channel. `result`: how a kind of video does, in words without a number. */
export type AboutChannel = { positioning: string[]; audience: string[]; formats: { what: string; result?: string }[] };

const n = (x: number) => x.toLocaleString('en-US');
const KINDS: Record<VideoType, [one: string, many: string]> = { long: ['long video', 'long videos'], short: ['Short', 'Shorts'] };
const count = (x: number, type: VideoType) => `${n(x)} ${KINDS[type][x === 1 ? 0 : 1]}`;
type Counted = Pick<AnalysedVideo, 'type' | 'views' | 'daysOld'>;
const settledOf = <V extends Counted>(videos: V[], type: VideoType) => videos.filter((v) => v.type === type && v.daysOld >= SETTLED_DAYS);

/** The usual views of my videos of a type; null: too few to compare with. */
export function usualOf(videos: Counted[], type: VideoType): number | null {
  const views = settledOf(videos, type).map((v) => v.views), usual = views.length >= MIN_USUAL ? Math.round(median(views)) : 0;
  return usual >= MIN_USUAL_VIEWS ? usual : null;
}

/** What everybody can see of the newest videos, in sentences. */
export function factsOf(videos: Counted[]): string[] {
  const [long, short] = (['long', 'short'] as const).map((type) => videos.filter((v) => v.type === type).length);
  const usual = (['long', 'short'] as const).flatMap((type) => {
    const views = usualOf(videos, type);
    return views === null ? [] : `${count(settledOf(videos, type).length, type)} that are at least ${SETTLED_DAYS} days old usually get ${n(views)} views.`;
  });
  return [`${n(long)} of the ${n(videos.length)} newest public videos ${long === 1 ? 'is' : 'are'} long, ${n(short)} ${short === 1 ? 'is a Short' : 'are Shorts'}.`, ...usual];
}

const timesOf = (r: Result) => (r.views !== null && r.usual ? r.views / r.usual : null);
export type Verdict = 'better' | 'usual' | 'worse' | 'unknown';
export const VERDICTS: Record<Verdict, string> = { better: 'better than usual', usual: 'about as usual', worse: 'under the usual', unknown: 'too little data' };
export function verdictOf(result: Result | null): Verdict {
  const times = result && timesOf(result);
  return times === null ? 'unknown' : times >= OVER ? 'better' : times < UNDER ? 'worse' : 'usual';
}

/** The count behind a kind of video, in words. */
export function resultText(r: Result): string {
  const old = `${count(r.settled, r.type)} of this kind that ${r.settled === 1 ? 'is' : 'are'} at least ${SETTLED_DAYS} days old`, times = timesOf(r);
  if (r.views === null) return `Too little data to say how well they do: ${old}, it takes ${MIN_SETTLED}.`;
  if (times === null) return `Too little data to compare: it takes ${MIN_USUAL} ${KINDS[r.type][1]} of at least ${SETTLED_DAYS} days that usually get ${MIN_USUAL_VIEWS} views or more.`;
  const said = Math.round(times * 10) / 10;
  return `${old} usually get ${n(r.views)} views: ${said === 1 ? 'about' : `${said} times`} the usual of your ${KINDS[r.type][1]} (${n(r.usual!)}).`;
}

/** How we count, for the page. Keep it the same as the numbers above. */
export const COUNTING = [
  `The AI reads the titles, tags and descriptions of your ${NEWEST} newest public videos and says what they have in common. It names the videos or numbers behind every line; our code looks them up and leaves out a line that names fewer than ${MIN_NAMED} videos or no number, or that has a number nobody gave.`,
  `How well a kind of video does is counted, not guessed: the middle views of its videos that are at least ${SETTLED_DAYS} days old, against the middle views of all your videos of the same type (long or Shorts). ${OVER} times or more is better than usual, less than ${UNDER} times is under the usual. Few videos prove little, and older ones had more time to collect views.`,
  `Who watches comes from YouTube Analytics, the last ${ANALYTICS_DAYS} days, from ${MIN_ANALYTICS_VIEWS} views on.`,
];

/** The AI's lines that stand on something we gave it, the best kind of video first. `left`: how many didn't. */
export function analysisFrom(answer: AnalysisAnswer, data: AnalysisData): { lines: LineDraft[]; left: number } {
  const titles = data.videos.map((v) => words(v.title)), none = numbersIn([]), figure = madeUpFigure('');
  /** Each number stands in one of my titles next to the same word ("5 tools"), and counts no views, times or percent: those belong into what we counted. */
  function known(text: string): boolean {
    const all = words(text).trim().split(' '), stands = (pair: string[]) => pair.length === 2 && titles.some((t) => t.includes(` ${pair.join(' ')} `));
    return !figure(text) && none(text.replace(/\d/g, '')) && all.every((w, i) => !/^\d[\d.]*[kmb]?$/.test(w) || stands(all.slice(i, i + 2)) || (i > 0 && stands(all.slice(i - 1, i + 1))));
  }
  const lent = data.facts.filter((f) => f.private), open = mainWords(data.videos.flatMap((v) => [v.title, v.description, ...v.tags]).join(' '));
  const theirs = [...mainWords(lent.map((f) => f.text).join(' '))].filter((w) => !open.has(w));
  /** The AI saw my Analytics, and need not say where it has something from: all it says of viewers counts as private, and elsewhere a line with a word only they have. */
  const isPrivate = (section: Section, text: string) => lent.length > 0 && (section === 'audience' || theirs.some((w) => mainWords(text).has(w)));
  const pick = <T extends { n: number }>(all: T[], named: number[]) => all.filter((x) => named.includes(x.n));
  const draft = (section: Section, said: { text: string }, videos: AnalysedVideo[], facts: Fact[], result: Result | null): LineDraft => ({
    section, text: said.text.replace(/\s+/g, ' ').trim(), private: isPrivate(section, said.text),
    basis: { videos: videos.slice(0, MIN_NAMED).map(({ id, title }) => ({ id, title })), count: videos.length, of: data.videos.length, facts: facts.map((f) => f.text), result },
  });
  const carried = (section: Section, said: Said) => {
    // Only Analytics know who watches, and they say nothing about what the channel is.
    const videos = pick(data.videos, said.videos), facts = pick(data.facts.filter((f) => f.private === (section === 'audience')), said.facts);
    return videos.length >= MIN_NAMED || (section === 'audience' && facts.length) ? [draft(section, said, videos, facts, null)] : [];
  };
  const formats = answer.formats.flatMap((said) => {
    const videos = pick(data.videos, said.videos).filter((v) => v.type === said.type), old = settledOf(videos, said.type);
    const result: Result = { type: said.type, settled: old.length, views: old.length >= MIN_SETTLED ? Math.round(median(old.map((v) => v.views))) : null, usual: data.usual[said.type] };
    return videos.length >= MIN_NAMED ? [draft('formats', said, videos, [], result)] : [];
  }).sort((a, b) => (timesOf(b.basis.result!) ?? -1) - (timesOf(a.basis.result!) ?? -1));
  const lines = [...answer.positioning.flatMap((s) => carried('positioning', s)), ...answer.audience.flatMap((s) => carried('audience', s)), ...formats].filter((l) => l.text && known(l.text));
  return { lines, left: answer.positioning.length + answer.audience.length + answer.formats.length - lines.length };
}

/** What the AI is told: fixed text, nothing from YouTube or from me goes in here. */
export const ANALYSIS_RULES = [
  `You describe a YouTube channel to its owner, who will correct you. "videos" in the data are its newest public videos, each with a number "n"; "timesUsual" is its views against the usual views of the channel's videos of that type. "facts" were counted by our code, each with its own number "n".`,
  `"positioning": 1 to 4 lines on what the channel is about, what makes it different, and what it promises a viewer. In "videos" name the numbers of all videos that show it, at least ${MIN_NAMED}; leave "facts" empty, or name those about the videos that support it.`,
  `"audience": up to 4 lines on who the videos are made for and what these people want or know already, from how the videos speak, naming only the videos that show it; and in lines of their own who really watches, naming only the "facts" about viewers they come from. Without such facts say nothing about who really watches.`,
  `"formats": 2 to 6 kinds of videos the channel makes again and again: how a video is built or told, such as a test, a list, a step by step guide or a news update, never only its topic. For each give the "type" and all videos of that kind and type, at least ${MIN_NAMED}, and put each video in one kind only. Don't say which does best: our code counts that from the videos you name.`,
  'A line is one or two short, plain sentences. Write no numbers, percentages or times in it, and none in words: they are shown next to your line. Say only what the videos you name or the facts show. When something is unclear or only a few videos show it, leave it out: fewer lines are better than a guess. Never name age, gender, country or income unless a fact says it.',
  '"owner" are lines the owner wrote or corrected. They are true: build on them, never repeat or contradict them. "removed" are lines the owner took away or changed because they were wrong: never say them again, also not in other words.',
  'Write in the language of the titles. No emoji, no praise.',
].join('\n');
