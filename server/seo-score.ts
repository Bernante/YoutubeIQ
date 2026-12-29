import { words } from './title-score.ts';
import { isShort } from './tracker.ts';
import { checks, used, type Details } from './video-text.ts';

/** One check: `of` points when it is passed, else none. */
export type SeoCheck = { ok: boolean; of: number; text: string };
export type SeoScore = { score: number; checks: SeoCheck[] };

/**
 * How well a video's texts help it to be found, 0 to 100, for anybody's video: the checklist of Optimize, each check with its points. It
 * counts what is there and is no forecast of views (docs/DECISIONS.md #66). Shorts and videos of unknown length are not judged by chapters.
 */
export function seoScore(details: Details, durationSec: number): SeoScore {
  const all = checks(details, durationSec), has = (part: string) => details.tags.find((t) => words(t).trim() && words(part).includes(words(t)));
  const inTitle = has(details.title), inStart = has([...details.description].slice(0, 200).join(''));
  const n = (field: keyof Details) => used(details, field).toLocaleString('en-US'), quoted = (tag?: string) => (tag ? `: "${tag}"` : '');
  const list: SeoCheck[] = [
    { ok: all.title[0].ok, of: 15, text: `Title of 20 to 60 characters: it has ${n('title')}` },
    { ok: Boolean(inTitle), of: 20, text: 'One of its tags in the title' + quoted(inTitle) },
    { ok: all.description[0].ok, of: 15, text: `Description of more than 300 characters: it has ${n('description')}` },
    { ok: Boolean(inStart), of: 15, text: 'One of its tags in the first 200 characters of the description' + quoted(inStart) },
    { ok: all.tags[0].ok, of: 10, text: `10 tags or more: it has ${details.tags.length}` },
    { ok: all.tags[1].ok, of: 10, text: `More than 200 characters of tags: it has ${n('tags')}` },
    ...(durationSec && !isShort(durationSec) ? [{ ok: all.chapters.every((c) => c.ok), of: 15, text: 'Chapters that YouTube accepts' }] : []),
  ];
  const sum = (some: SeoCheck[]) => some.reduce((points, c) => points + c.of, 0);
  return { score: Math.round((100 * sum(list.filter((c) => c.ok))) / sum(list)), checks: list };
}
