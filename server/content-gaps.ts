import { mainWords } from './idea-rules.ts';
import { words } from './title-score.ts';

export const GAP_CHANNELS = 3, GAP_DAYS = 30;
const MAX_TAG_WORDS = 4, MIN_NAME = 3; // characters of a topic that is one word

type Video = { id: string; title: string; tags: string[]; channelId: string; channelTitle: string; publishedAt: string; outlierScore: number | null };
export type Gap = { topic: string; channels: string[]; videos: { id: string; title: string; score: number | null }[] };

/** Words that say what kind of video it is, not what it is about. */
const GENERIC = new Set('ai best better new newest full free easy easiest guide tutorial video vlog short tip trick explained explain beginner course complete ultimate step watch live update review way thing use using used make making made get getting got try tried trying need stop start starting first last top every day days week month year years time ever never really actually finally just learn learning know work works working want like good great big real right part episode official today now before after all any more most only one two three four five without into here there people everyone everything'.split(' '));

/** The words of a text in their order, without a plural s: the same way for titles and topics, so they can be compared. */
const plain = (text: string) => words(text).trim().split(' ').filter(Boolean).map((w) => w.replace(/(?<=\p{L}{3})s$/u, ''));
const spaced = (list: string[]) => ` ${list.join(' ')} `;
const isNumber = (word: string) => /^[\d.]+$/.test(word);
/** A word that can be part of a topic's name. */
const names = (word: string) => word.length > 1 && !GENERIC.has(word) && mainWords(word).size > 0;

/** What a title or a tag may be about: neighbouring words of the title, and the tags that aren't general. By how it is compared, with how it is written. */
function topicsIn({ title, tags }: Video): Map<string, string> {
  const raw = words(title).trim().split(' '), found = new Map<string, string>();
  for (let i = 1; i < raw.length; i++) {
    const [a, b] = [plain(raw[i - 1])[0] ?? '', plain(raw[i])[0] ?? ''];
    if (names(a) && (names(b) || isNumber(b))) found.set(spaced([a, b]), `${raw[i - 1]} ${raw[i]}`);
  }
  for (const tag of tags) {
    const list = plain(tag);
    if (list.length > MAX_TAG_WORDS || !list.some(names) || (list.length === 1 && list[0].length < MIN_NAME)) continue;
    found.set(spaced(list), words(tag).trim());
  }
  return found;
}

/**
 * Topics that stand in a title of at least 3 channels I follow within 30 days, and whose words
 * stand in no title or tag of a video of mine that we count. A tag alone is no proof for them: many tags have little to do with the video.
 * Fixed rules on stored data: the most channels first, then the video that did best.
 */
export function contentGaps(videos: Video[], mine: string, now: Date): Gap[] {
  const since = new Date(now.getTime() - GAP_DAYS * 86_400_000).toISOString();
  const theirs = videos.filter((v) => v.channelId !== mine && v.publishedAt >= since).map((v) => ({ ...v, text: spaced(plain(v.title)) }))
    .sort((a, b) => (b.outlierScore ?? 0) - (a.outlierScore ?? 0));
  const covered = videos.filter((v) => v.channelId === mine).flatMap((v) => [v.title, ...v.tags]).map((t) => spaced(plain(t)));
  const topics = new Map<string, string>();
  for (const v of theirs) for (const [key, topic] of topicsIn(v)) if (!topics.has(key)) topics.set(key, topic);

  const found = [...topics].flatMap(([key, topic]) => {
    const about = theirs.filter((v) => v.text.includes(key)), channels = new Map(about.map((v) => [v.channelId, v.channelTitle]));
    return channels.size < GAP_CHANNELS || covered.some((text) => key.trim().split(' ').every((w) => text.includes(` ${w} `))) ? [] : [{ key, topic, channels: [...channels.values()], videos: about.map((v) => ({ id: v.id, title: v.title, score: v.outlierScore })) }];
  }).sort((a, b) => b.channels.length - a.channels.length || (b.videos[0].score ?? 0) - (a.videos[0].score ?? 0) || b.key.length - a.key.length);
  // "claude code" and "claude code skills" are one topic: the first of them stays.
  const kept: typeof found = [];
  for (const gap of found) if (!kept.some((k) => k.key.includes(gap.key) || gap.key.includes(k.key))) kept.push(gap);
  return kept.map(({ key: _, ...gap }) => gap);
}
