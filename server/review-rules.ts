// The AI video review (DECISIONS #60): what the AI is told, and what our own code measures and checks. The web app reads this file too: nothing of Node.js here.
import type { Schema } from './ai-jobs.ts';
import type { VideoType } from './ai-tools.ts';
import { numbersIn } from './coach-rules.ts';
import { madeUpFigure } from './idea-rules.ts';
import { clock, type Line } from './transcript.ts';

export const AREAS = ['hook', 'pacing', 'editing', 'value', 'retention'] as const;
export type Area = (typeof AREAS)[number];
/** What is compared before a video is out. */
export const PARTS = ['hook', 'sound', 'title', 'look'] as const;
export type Part = (typeof PARTS)[number];
export const POINTS = 20; // each area
const MIN_AREAS = 3; // fewer that can be judged: no score for the whole
const NEAR = 2; // seconds from a named time to a point of the curve that may be quoted for it
const FEW_VIEWS = 100; // a curve of fewer jumps by chance
export const SHEETS = 3, SHEET_FRAMES = 12; // pictures with frames, and frames on each
export const MAX_SAID = 30_000; // characters of what is said, about half an hour of talking
export const MAX_SAID_GIVEN = 100_000;

/** The sound in decibels (0 is the loudest there can be). `startsAt`: null for a video without any. `quiet`: stretches of a second or more. */
export type Sound = { startsAt?: number; quiet: { from: number; to: number }[]; opening: number; usual: number };
/** What the browser measures in the file, which stays on my computer. `sheets`, `thumbnail`: IDs of the small pictures it sent. `changes`: when the picture changed much, looked at `every` so many seconds. */
export type Measured = { seconds: number; sheets: { file: number; times: number[] }[]; thumbnail?: number; changes: { every: number; times: number[] }; /** Missing when the browser can't read it. */ sound?: Sound };

type Point = { at: number; watching: number; comparedToOthers: number | null };
export type Retention = { points: Point[]; drops: { from: number; to: number; lost: number }[] };

const tenth = (x: number) => Math.round(x * 10) / 10;
const middle = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1] ?? 0;

/** YouTube's curve in seconds and "of 100 views", with the places where clearly more people left than elsewhere, the worst first. */
export function retentionOf(curve: Point[], seconds: number): Retention {
  const steps = curve.slice(1).map((p, i) => ({ from: curve[i].at, to: p.at, lost: curve[i].watching - p.watching }));
  const steep = Math.max(0.02, 2 * middle(steps.map((s) => s.lost).filter((x) => x > 0)));
  const drops: typeof steps = [];
  for (const s of steps) {
    if (s.lost < steep || s.from > 0.95) continue; // at the very end people always leave
    const last = drops.at(-1);
    if (last?.to === s.from) { last.to = s.to; last.lost += s.lost; } else drops.push({ ...s });
  }
  return {
    points: curve.map((p) => ({ at: tenth(p.at * seconds), watching: Math.round(p.watching * 100), comparedToOthers: p.comparedToOthers })),
    drops: drops.sort((a, b) => b.lost - a.lost).slice(0, 5).map((d) => ({ from: tenth(d.from * seconds), to: tenth(d.to * seconds), lost: Math.round(d.lost * 100) })),
  };
}

/** Our own rule: how the curve compares with other videos of its length, on average (0.5 = as most, so 10 points). Null while YouTube doesn't compare it. */
function retentionPoints({ points }: Retention): number | null {
  const all = points.flatMap((p) => p.comparedToOthers ?? []);
  return all.length ? Math.round((all.reduce((sum, x) => sum + x, 0) / all.length) * POINTS) : null;
}

type Similar = { n: number; title: string; timesUsualViews: number | null; seconds: number; picture?: number };
export type ReviewData = {
  // `id` comes first: `about` in server/ai-jobs.ts finds the reviews by it.
  video?: { id: string; title: string; description: string; language?: string }; draft?: { id: string; title: string; description: string };
  type: VideoType; seconds: number; published: boolean; views?: number; areas: Area[]; compare: Part[];
  /** What is said: with times, or as one text. */
  lines?: Line[]; words?: string;
  frames?: { picture: number; times: number[] }[]; thumbnail?: { picture: number }; changes?: Measured['changes']; sound?: Sound;
  retention?: Retention; similar?: Similar[];
};

type Rated = { points: number; why: string };
type Said = {
  headline: string; areas: Partial<Record<Area, Rated>>; works: string[]; openers: string[];
  findings: { from: number; to: number; area: Area; problem: string; fix: string }[];
  before?: Partial<Record<Part, { good: boolean; now: string; fix: string }>>;
};
/** `from`, `to`: seconds. */
export type Finding = Said['findings'][number] & { /** What to fix first. */ biggest: boolean };
export type ReviewAnswer = {
  label: string; notice: string | null; seconds: number; published: boolean;
  /** Null when fewer than 3 areas can be judged. */
  score: number | null; headline: string; areas: { area: Area; /** Null: can't be judged. */ points: number | null; of: number; why: string }[];
  works: string[]; findings: Finding[]; openers: string[]; curve: Point[] | null;
  before: { parts: { part: Part; good: boolean; now: string; fix: string }[]; /** The outliers title and look were compared with. */ similar: { title: string; timesUsualViews: number | null }[] } | null;
  basedOn: string[];
};

const line = (maxLength: number): Schema => ({ type: 'string', minLength: 1, maxLength });
const list = (items: Schema, minItems: number, maxItems: number): Schema => ({ type: 'array', minItems, maxItems, items });
const object = (properties: Record<string, Schema>): Schema => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });

const time: Schema = { type: 'number', minimum: 0, maximum: 43_200 }, decibels: Schema = { type: 'number', minimum: -200, maximum: 20 };
/** What the browser may send of a file. */
export const MEASURED: Schema = {
  ...object({
    seconds: { type: 'number', minimum: 1, maximum: 43_200 }, thumbnail: { type: 'integer', minimum: 1 },
    sheets: list(object({ file: { type: 'integer', minimum: 1 }, times: list(time, 1, SHEET_FRAMES) }), 1, SHEETS), changes: object({ every: time, times: list(time, 0, 300) }),
    sound: { ...object({ startsAt: time, quiet: list(object({ from: time, to: time }), 0, 20), opening: decibels, usual: decibels }), required: ['quiet', 'opening', 'usual'] },
  }), required: ['seconds', 'sheets', 'changes'],
};

export function reviewSchema({ areas, compare, lines, words }: ReviewData): Schema {
  const rated = object({ points: { type: 'integer', minimum: 0, maximum: POINTS }, why: line(250) });
  return object({
    headline: line(200), areas: object(Object.fromEntries(areas.map((a) => [a, rated]))), works: list(line(200), 0, 3),
    findings: list(object({ from: { type: 'integer', minimum: 0 }, to: { type: 'integer', minimum: 0 }, area: { type: 'string', enum: [...AREAS] }, problem: line(300), fix: line(300) }), 1, 8),
    openers: list(line(200), 0, lines || words ? 3 : 0),
    ...(compare.length ? { before: object(Object.fromEntries(compare.map((p) => [p, object({ good: { type: 'boolean' }, now: line(300), fix: { type: 'string', maxLength: 300 } })]))) } : {}),
  });
}

const WHAT: Record<Exclude<Area, 'retention'>, string> = {
  hook: 'the opening (the first 3 seconds of a Short, the first 30 of a long video) says at once what the video is about and gives a reason to stay, and keeps what the title promises',
  pacing: 'something new comes often enough in what is said and shown: no slow stretch, no repeating, no long way to the point',
  editing: 'what is seen carries what is said: clear pictures, readable words on the screen, changes at the right moments, nothing that stands still for long',
  value: 'the viewer gets what the title promises, clearly and completely, and it was worth the time',
};
const PART = (others: boolean): Record<Part, string> => ({
  hook: others ? 'whether the opening gives a reason to stay as strong as what the titles in "similar" promise. You know only the titles of those videos, not how they open: say nothing about their openings' : 'whether the opening gives a clear reason to stay',
  sound: 'what "sound" and the times of the words show: when it starts, quiet stretches, whether the opening is weaker than the rest. You can\'t hear it: say nothing about music, voice or quality, and nothing about the sound of other videos',
  title: others ? '"title" next to the titles in "similar": how they are built, what they promise, how long they are' : 'whether "title" says what the viewer gets and makes curious, by itself: there is no other video to compare it with',
  look: `the thumbnail and the opening frames${others ? ' next to the pictures of "similar"' : ', by themselves'}: one clear subject, contrast, few and big words`,
});

/** What the AI is told. The data only says which parts there are: none of its text goes in here. */
export function reviewRules(data: ReviewData): string {
  const { video, published, areas, compare, retention, frames, similar } = data;
  return [
    `You review a YouTube video for its owner, who wants to know what to fix. "type" says if it is a long video or a Short, and "seconds" how long it is. ${video && !published ? 'It is on YouTube but not public yet: its title, thumbnail and description can still be changed, but another file means uploading it again before it goes out.' : published ? 'It is published, so its file can\'t be replaced any more: a fix is something to cut out or blur in YouTube Studio\'s editor, to change in its title, thumbnail or description, or to do in the next video. Say which. A cut there can\'t be undone, so advise one only for a part the video is clearly better without.' : 'It is not published yet, so everything can still be changed.'}`,
    'What you have:',
    data.lines && '- "lines" is what is said, "at" is the second when each line starts. A machine may have heard some words wrong: that is no mistake of the video.',
    data.words && '- "words" is what is said, without times. Give a time only for what you can place by the frames, or at the very start or end.',
    frames && '- "frames": these pictures are sheets of frames, to be read from left to right and from top to bottom. The time of each frame stands in its corner and in "times", in seconds. The first sheet is the opening. You see single moments, not the movement between them.',
    data.changes && '- "changes": our program looked at the picture "every" so many seconds; "times" are the seconds when much of it was different from the look before. In between, it stood still or only small things moved.',
    data.sound && '- "sound" is measured, not heard: "startsAt" is the first sound (none: the video is silent), "quiet" are stretches of a second or more with nearly no sound, "opening" and "usual" say how loud the first 3 seconds and the whole are, in decibels (closer to 0 is louder).',
    retention && '- "retention" is how many of 100 views are still there at each second. More than 100 means that people watch a part again. "comparedToOthers" compares with videos of the same length: 0.5 is as most, 1 the best. "drops" are the places where clearly more people left than elsewhere.',
    data.thumbnail && '- "thumbnail" says which picture is its thumbnail.',
    similar && '- "similar" are videos of others on this subject, or close to it, that got at least twice their channel\'s usual views; "picture" says which picture is its thumbnail. Learn from how they are built. Never copy one, and take no fact from them.',
    `Rate each of these from 0 to ${POINTS} with one short reason about this video. Use the whole scale: 20 = could not be better, 15 = good, 10 = average, 5 = weak, 0 = missing.\n${areas.map((a) => `- ${a}: ${WHAT[a as keyof typeof WHAT]}`).join('\n')}`,
    `"findings": 3 to 8 places in the video that should be better, the most important first, fewer when fewer are real. "from" and "to" are whole seconds of the video, "problem" says what is said or seen just there and why it costs viewers, "fix" is one concrete thing to do, with the new words when words must change. Never a place you know nothing of.${retention ? ' Begin with the "drops": look at what is said and shown there and in the seconds before. The numbers show that people left, not why: say "may" for the cause.' : ''}`,
    '"headline" is one sentence for the owner: how good the video is, and what holds it back. "works" is what to keep, up to 3 points.',
    (data.lines || data.words) && '"openers" are up to 3 other first sentences for this video, in the language that is spoken in it. Each must be true to what is said in it: no fact, number, result or feeling that it doesn\'t say.',
    compare.length > 0 && `"before" is a check before it goes out. For each part, "now" says how this video stands, "good" is true when nothing must change, and "fix" is what to change, empty when nothing.${similar ? ' Name another video by its title in quotation marks.' : ''}\n${compare.map((p) => `- ${p}: ${PART(Boolean(similar))[p]}`).join('\n')}`,
    'Numbers: write times as 0:07. Any other number only when it stands in the data, as it stands there: no calculating, no percentages of your own, no expected views, and no rules of thumb with numbers. Say nothing about what you can\'t see or read in the data. When the video is good, say so: never make up a fault.',
    'Be specific and honest, in plain words, in English. Speak to the owner as "you", who doesn\'t see this data: never write the names of its fields, such as "lines". No Markdown, no emoji.',
  ].filter(Boolean).join('\n');
}

export const REVIEW_LABEL = "youtubeIQ's own review: the AI's opinion, 20 points for each area; retention is counted from YouTube's own curve. Not a number from YouTube and not a forecast of views.";
const NOT_JUDGED: Record<Area, string> = {
  hook: 'Not judged: the review had neither its words nor its frames.', pacing: 'Not judged: the review had neither its words nor its frames.', value: 'Not judged: the review had neither its words nor its frames.',
  editing: "Not judged: choose the video's file, so the review can see its frames.", retention: 'Not judged: YouTube has no curve to compare yet.',
};
const RETENTION_WHY = (points: number) => `People stay ${points >= 13 ? 'longer than on' : points >= 8 ? 'about as long as on' : 'shorter than on'} most videos of this length. Counted from YouTube's own curve.`;

/** The AI's review without what the data doesn't show: places outside the video, and sentences with a number nobody gave. */
export function reviewFrom(said: Said, data: ReviewData): ReviewAnswer {
  const { seconds, retention, similar } = data;
  const own = [data.video?.title, data.video?.description, data.draft?.title, data.draft?.description, data.words, ...(data.lines ?? []).map((l) => l.text)].filter((x) => x !== undefined);
  const given = [own, seconds, data.views, retention && [100, retention.drops.map((d) => d.lost)], data.sound && [data.sound.opening, data.sound.usual], similar?.map(({ title, timesUsualViews, seconds: long }) => ({ title, timesUsualViews, long }))];
  // Times and lengths up to the video's own can be read off the data in many ways, so any of them counts.
  // The curve has nearly every percentage somewhere, so of it only what stands near a time that is named counts.
  function known(sentence: string, places: number[] = []): boolean {
    const near = [...places], inside = (all: string, at: number) => (at <= seconds ? (near.push(at), ' ') : all);
    const rest = sentence.replace(/\b(?:(\d{1,2}):)?(\d{1,2}):(\d\d(?:\.\d+)?)(?!\d)/g, (all, h = 0, m, s) => inside(all, h * 3600 + m * 60 + Number(s)))
      .replace(/\b(\d{1,5}(?:\.\d+)?)[\s-]?(?:s|secs?|seconds?)\b/gi, (all, s) => inside(all, Number(s)));
    return numbersIn([given, retention?.points.filter((p) => near.some((x) => Math.abs(p.at - x) <= NEAR)).map((p) => p.watching)])(rest);
  }
  const sentences = (text: string, good: (sentence: string) => boolean) => text.split(/(?<=[.!?]["”']?)\s+/).filter(good).join(' ').trim();
  const proven = (text: string, places?: number[]) => sentences(text, (s) => known(s, places));
  // A fix may name a number to aim for, but no result.
  const figure = madeUpFigure(own.join('\n')), advice = (text: string) => sentences(text, (s) => !figure(s) || known(s)), mine = numbersIn(own);

  const places = said.findings.filter((f) => f.from <= seconds && (f.area !== 'retention' || retention)).map((f) => ({ ...f, to: Math.min(Math.max(f.from, f.to), Math.ceil(seconds)), problem: proven(f.problem, [f.from, f.to]), fix: advice(f.fix) })).filter((f) => f.problem && f.fix);
  const areas = AREAS.map((area) => {
    const counted = area === 'retention' && retention ? retentionPoints(retention) : null, rated = area === 'retention' ? undefined : said.areas[area];
    if (counted !== null) return { area, points: counted, of: POINTS, why: RETENTION_WHY(counted) };
    return rated ? { area, points: rated.points, of: POINTS, why: proven(rated.why) } : { area, points: null, of: POINTS, why: area === 'retention' && !data.published ? 'Not known before the video is out.' : NOT_JUDGED[area] };
  });
  const judged = areas.filter((a) => a.points !== null);
  return {
    label: REVIEW_LABEL, seconds, published: data.published, headline: proven(said.headline), areas,
    score: judged.length < MIN_AREAS ? null : Math.round((judged.reduce((sum, a) => sum + a.points!, 0) / (judged.length * POINTS)) * 100),
    works: said.works.map((w) => proven(w)).filter(Boolean), openers: said.openers.filter(mine),
    findings: places.map((f, i) => ({ ...f, biggest: i === 0 })).sort((a, b) => a.from - b.from),
    curve: retention?.points ?? null,
    before: said.before ? {
      parts: data.compare.flatMap((part) => { const p = said.before![part], now = p && proven(p.now); return now ? [{ part, good: p.good, now, fix: p.good ? '' : advice(p.fix) }] : []; }),
      similar: (similar ?? []).map(({ title, timesUsualViews }) => ({ title, timesUsualViews })),
    } : null,
    basedOn: [retention && 'retention curve', data.lines ? (data.video ? 'captions' : 'what is said') : data.words && 'what is said', data.frames && 'frames', data.sound && 'sound'].filter((x) => typeof x === 'string'),
    notice: retention && (data.views ?? 0) < FEW_VIEWS ? `This video has few views (${data.views ?? 0}), so its curve can jump by chance.` : null,
  };
}

/** The lines or the text of what is said, as much of it as the AI gets. `cut`: not all of it. */
export function cutSaid<T extends { lines?: Line[]; words?: string }>({ lines, words }: T): { lines?: Line[]; words?: string; cut: boolean } {
  if (words !== undefined) return { words: words.slice(0, MAX_SAID), cut: words.length > MAX_SAID };
  let left = MAX_SAID;
  const kept = lines?.filter((l) => (left -= l.text.length) >= 0);
  return { lines: kept, cut: (kept?.length ?? 0) < (lines?.length ?? 0) };
}

/** 75.4 as 1:15. */
export const at = (seconds: number) => clock(Math.floor(seconds));
