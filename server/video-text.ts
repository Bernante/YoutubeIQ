import { clock } from './transcript.ts';
import { words } from './title-score.ts';

/** What can be changed of a video, its thumbnail aside. Shared by the server and the page. */
export type Details = { title: string; description: string; tags: string[] };
export type Field = keyof Details;
export const FIELDS: readonly Field[] = ['title', 'description', 'tags'];
export type Check = { ok: boolean; text: string };
export type Chapter = { at: number; title: string };

/** YouTube's own limits, in characters. */
export const LIMITS: Record<Field, number> = { title: 100, description: 5000, tags: 500 };
/** YouTube units of one change of a video's texts: 1 to read the video first, 50 to change it. */
export const PUBLISH_UNITS = 51;
/** Longer titles are cut off in most places. */
export const LONG_TITLE = 70;
const LONG_TAG = 100;
export const MIN_CHAPTERS = 3, CHAPTER_SECONDS = 10; // YouTube's own rules for chapters

/** Whole numbers with commas, as on the pages. */
const n = (x: number) => x.toLocaleString('en-US');
const characters = (text: string) => [...text].length;

/** How much of its limit a field uses. YouTube counts the gaps between tags, and quotes around a tag with a space. */
export function used(details: Details, field: Field): number {
  if (field !== 'tags') return characters(details[field]);
  return details.tags.reduce((all, tag) => all + characters(tag) + (/\s/.test(tag) ? 2 : 0), Math.max(0, details.tags.length - 1));
}

export const sameField = (a: Details, b: Details, field: Field) => (field === 'tags' ? JSON.stringify(a.tags) === JSON.stringify(b.tags) : a[field] === b[field]);
export const changedFields = (from: Details, to: Details): Field[] => FIELDS.filter((field) => !sameField(from, to, field));

/** Tags without empty ones and repeats, which YouTube drops without a word. */
export function tidyTags(tags: string[]): string[] {
  const seen = new Set<string>();
  return tags.map((t) => t.replace(/\s+/g, ' ').trim()).filter((t) => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()));
}

/** `draft` as it is published: the changed fields without stray spaces and repeats, the others exactly as `opened`. */
export function toPublish(opened: Details, draft: Details): Details {
  const tidy: Details = { title: draft.title.trim(), description: draft.description, tags: tidyTags(draft.tags) };
  return Object.fromEntries(FIELDS.map((f) => [f, sameField(opened, draft, f) ? opened[f] : tidy[f]])) as Details;
}

/** What YouTube would refuse, or drop without a word, field by field. Empty: it can be published. */
export function problems(details: Details): { field: Field; text: string }[] {
  const found: { field: Field; text: string }[] = [];
  const NAMES: Record<Field, string> = { title: 'The title', description: 'The description', tags: 'The tags' };
  if (!details.title.trim()) found.push({ field: 'title', text: 'The title is empty.' });
  for (const field of FIELDS) {
    const over = used(details, field) - LIMITS[field];
    const verb = field === 'tags' ? 'are' : 'is';
    if (over > 0) found.push({ field, text: `${NAMES[field]} ${verb} ${n(over)} character${over === 1 ? '' : 's'} over YouTube's limit of ${n(LIMITS[field])}.` });
    if (/[<>]/.test(String(details[field]))) found.push({ field, text: `${NAMES[field]} can't have < or > in ${field === 'tags' ? 'them' : 'it'}.` });
  }
  const long = details.tags.find((t) => characters(t) > LONG_TAG);
  if (long) found.push({ field: 'tags', text: `YouTube drops tags of more than ${LONG_TAG} characters: "${[...long].slice(0, 30).join('')}…".` });
  return found;
}

/** The chapters in a description: the lines that start with a time. */
export function chaptersIn(description: string): Chapter[] {
  return description.split('\n').flatMap((line) => {
    const [, time, title] = /^[^\p{L}\p{N}]*((?:\d{1,2}:)?\d{1,3}:\d{2})(?!\d)[^\p{L}\p{N}]*(.*)$/u.exec(line.trim()) ?? [];
    return time && title ? [{ at: time.split(':').reduce((all, part) => all * 60 + Number(part), 0), title: title.trim() }] : [];
  });
}

/** Where the chapters stand among `lines`: from the one at 0:00 on, as long as chapters follow. Any other line with a time is the owner's own text. */
function chapterLines(lines: string[]): { from: number; to: number } | null {
  const from = lines.findIndex((line) => chaptersIn(line)[0]?.at === 0);
  if (from < 0) return null;
  let to = from + 1;
  for (let i = to; i < lines.length && (!lines[i].trim() || chaptersIn(lines[i]).length); i++) if (lines[i].trim()) to = i + 1;
  return { from, to };
}

const LAST_HASHTAGS = /(?:^|\n)\s*(?:#[\p{L}\p{M}\p{N}_]+\s*)+$/u;
const A_HASHTAG = /(^|\s)#[\p{L}\p{M}\p{N}_]+/gu;
/** A web address, also without https, or an email address. */
const HAS_LINK = /https?:\/\/|www\.|\S@\S+\.\p{L}|[\p{L}\p{N}-]\.\p{L}{2,}\/\S|[\p{L}\p{N}-]\.(?:com|net|org|io|app|dev|ai|co|me|ph|gg|tv|shop)(?![\p{L}\p{N}])/iu;

/** The lines of a text that have a web or email address in them. */
export const linesWithLink = (text: string) => text.split('\n').map((l) => l.trim()).filter((l) => HAS_LINK.test(l));

/** `description` with these chapters (one "0:00 Intro" a line) in place of its own; without its own, before the hashtags at the end. */
export function putChapters(description: string, chapters: string): string {
  const lines = description.split('\n'), old = chapterLines(lines);
  if (old) return lines.toSpliced(old.from, old.to - old.from, chapters).join('\n');
  const hashtags = LAST_HASHTAGS.exec(description);
  return [description.slice(0, hashtags?.index).trimEnd(), chapters, hashtags?.[0].trim()].filter(Boolean).join('\n\n');
}

/** The parts of a description, in the owner's order. `hashtags` are 3, without #. */
export type DescriptionParts = { hook: string; about: string; heading: string; moments: string[]; closing: string; ask: string; hashtags: string[] };

/** The parts as one text, with the chapters and the lines with a link that `current` has: nobody but the owner knows those. */
export function writeDescription(parts: DescriptionParts, current: string): string {
  const lines = current.split('\n').map((l) => l.trim()), old = chapterLines(lines);
  const chapters = old ? lines.splice(old.from, old.to - old.from).filter(Boolean) : [];
  const links = lines.filter((l) => HAS_LINK.test(l)).map((l) => l.replace(A_HASHTAG, '').trim());
  return [
    parts.hook, parts.about, parts.moments.length ? [parts.heading, ...parts.moments.map((m) => '• ' + m)].join('\n') : '',
    chapters.join('\n'), parts.closing, parts.ask, links.join('\n'), parts.hashtags.map((h) => '#' + h).join(' '),
  ].filter(Boolean).join('\n\n');
}

/** `tags` and after them those of `more` that still fit in YouTube's limit, in their order. */
export function addTags(tags: string[], more: string[]): string[] {
  return more.reduce((all, tag) => {
    const next = tidyTags([...all, tag]);
    return used({ title: '', description: '', tags: next }, 'tags') <= LIMITS.tags ? next : all;
  }, tags);
}

/** The checklist of each tab: what helps a video to be found, as far as it can be counted. */
export function checks(details: Details, durationSec: number): Record<Field | 'chapters', Check[]> {
  const { description, tags } = details;
  const start = words([...description].slice(0, 200).join(''));
  const inStart = tags.find((t) => words(t).trim() && start.includes(words(t)));
  const chapters = chaptersIn(description);
  const short = chapters.find((c, i) => (chapters[i + 1]?.at ?? (durationSec || Infinity)) - c.at < CHAPTER_SECONDS);
  const length = used(details, 'title');
  return {
    title: [{ ok: length >= 20 && length <= 60, text: '20 to 60 characters (the score gives full points from 30)' }],
    description: [
      { ok: used(details, 'description') > 300, text: 'More than 300 characters' },
      { ok: Boolean(inStart), text: inStart ? `A keyword in the first 200 characters: "${inStart}"` : tags.length ? 'One of your tags in the first 200 characters' : 'A keyword in the first 200 characters (add tags first: they are your keywords)' },
    ],
    tags: [{ ok: tags.length >= 10, text: `10 tags or more (now ${tags.length})` }, { ok: used(details, 'tags') > 200, text: 'More than 200 characters together' }],
    chapters: [
      { ok: chapters[0]?.at === 0, text: 'The first chapter starts at 0:00' },
      { ok: chapters.length >= MIN_CHAPTERS, text: `${MIN_CHAPTERS} chapters or more (now ${chapters.length})` },
      { ok: chapters.length > 0 && !short, text: `In order, each at least ${CHAPTER_SECONDS} seconds long${short ? ` (look at ${clock(short.at)} ${short.title})` : ''}` },
    ],
  };
}
