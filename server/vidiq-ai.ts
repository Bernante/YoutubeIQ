import { InputError } from './channels.ts';
import { parseVideoInput } from './tags.ts';
import { COSTS, VidiqError, type Vidiq } from './vidiq.ts';

const ONLY_VIDIQ = { source: 'own' as const, notice: 'Connect vidIQ in Settings to see this.' };
const FREE_FIXES = 1; // vidIQ's Free plan shows one fix, its tip blurred (seen live 2026-12-20)

const FORMATS = ['long', 'short'] as const;
const ORIENTATIONS = ['landscape', 'portrait'] as const;

type Body = Record<string, unknown>;
type Note = { feature: string; message: string; tip?: string };
type Feedback = { summary: string | null; strengths: Note[]; improvements: Note[] };

/** A text field of the request, trimmed; undefined when it is missing or empty. The limits are those of vidIQ's tools (tools_list.json). */
function text(body: Body, key: string, max = 5000): string | undefined {
  const value = body[key] ?? '';
  if (typeof value !== 'string') throw new InputError(`${key} must be text`);
  if (value.length > max) throw new InputError(`${key} is too long (at most ${max} characters)`);
  return value.trim() || undefined;
}
function needed(body: Body, key: string, max?: number): string {
  const value = text(body, key, max);
  if (!value) throw new InputError(`${key} is missing`);
  return value;
}
function oneOf<T extends string>(body: Body, key: string, allowed: readonly T[], otherwise: T): T {
  const value = body[key] ?? otherwise;
  if (!allowed.includes(value as T)) throw new InputError(`${key} must be ${allowed.join(' or ')}`);
  return value as T;
}
/** A list of short texts; undefined when it is missing. */
function texts(body: Body, key: string, min: number, max: number, length = 200): string[] | undefined {
  const list = body[key];
  if (list === undefined) return undefined;
  if (!Array.isArray(list) || list.length < min || list.length > max || list.some((item) => typeof item !== 'string' || !item.trim() || item.length > length)) {
    throw new InputError(`${key} must be a list of ${min} to ${max} short texts`);
  }
  return list.map((item: string) => item.trim());
}
function whole(body: Body, key: string, min: number, max: number): number | undefined {
  const value = body[key];
  if (value === undefined) return undefined;
  if (!Number.isInteger(value) || (value as number) < min || (value as number) > max) throw new InputError(`${key} must be a whole number from ${min} to ${max}`);
  return value as number;
}
/** A language code like en or pt-BR; vidIQ's title tool takes only small letters. */
function language(body: Body): string | undefined {
  const value = text(body, 'language')?.toLowerCase();
  if (value && !/^[a-z]{2,3}(-[a-z]{2,4})?$/.test(value)) throw new InputError('language must be a code like en or pt-BR');
  return value;
}
const videoOf = (body: Body) => { const video = text(body, 'video'); return video ? parseVideoInput(video) : undefined; };
/** A picture's public address: vidIQ fetches it, youtubeIQ never does. */
function https(url: string, key: string): string {
  if (!URL.canParse(url) || new URL(url).protocol !== 'https:') throw new InputError(`${key} must be an https:// picture address`);
  return url;
}
function picture(body: Body, key: string): string | undefined {
  const value = text(body, key);
  return value && https(value, key);
}
/** Only the fields that have a value, as vidIQ's tools want them. */
const given = (fields: Body) => Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));

/** vidIQ's AI scores and texts (vidiq-data ticket 08). Every call is a click of the user and spends the credits in `costs`. */
export function createVidiqAi(deps: { vidiq: Vidiq; myChannelId: (wanted: string | null) => Promise<string> }) {
  const { vidiq } = deps;

  /** What a tool answers, checked by `read`; undefined from `read` means the reply has another shape. */
  async function ask<T>(tool: string, args: Body, read: (reply: any) => T | undefined) {
    const reply = await vidiq.callTool(tool, args);
    const got = read(reply.structuredContent ?? {});
    if (got === undefined) throw new VidiqError('vidIQ sent an AI answer youtubeIQ cannot read.');
    return { got, from: { source: 'vidiq' as const, ...(reply.notice ? { notice: reply.notice } : {}) } };
  }

  /** How clickable a title is, 0-100, for my channel. */
  async function titleScore(body: Body) {
    const args = given({ title: needed(body, 'title', 200), type: oneOf(body, 'type', FORMATS, 'long'), videoId: videoOf(body) });
    const channel = text(body, 'channel');
    if (!(await vidiq.connected())) return { ...ONLY_VIDIQ, score: null };
    const { got, from } = await ask('vidiq_score_title', { ...args, channelId: await deps.myChannelId(channel ?? null) }, (r) => (typeof r.score === 'number' ? r.score as number : undefined));
    return { ...from, score: got };
  }

  /** A thumbnail's score, 0-100, and what to fix: the video's own one, or the picture at `image`. */
  async function thumbnailScore(body: Body) {
    const args = given({ videoId: parseVideoInput(needed(body, 'video')), title: text(body, 'title', 200), image: picture(body, 'image') });
    if (!(await vidiq.connected())) return { ...ONLY_VIDIQ, score: null, feedback: null, more: null };
    const { got: { score, feedback }, from } = await ask('vidiq_score_thumbnail', args, (r) => (typeof r.score === 'number' && Array.isArray(r.feedback?.improvements)
      ? r as { score: number; feedback: Feedback } : undefined));
    if (!(await vidiq.isFree())) return { ...from, score, feedback, more: null };
    const shown = feedback.improvements.slice(0, FREE_FIXES).map(({ feature, message }) => ({ feature, message }));
    const locked = feedback.improvements.length - shown.length;
    return {
      ...from, score, feedback: { summary: null, strengths: [], improvements: shown },
      more: locked ? `${locked} more ${locked === 1 ? 'fix' : 'fixes'} for this thumbnail` : null,
    };
  }

  /** New titles with their scores, best first, from a working title or idea, a description, or a video. */
  async function titles(body: Body) {
    const args = given({
      title: text(body, 'title', 500), description: text(body, 'description'), videoId: videoOf(body), type: body.type === undefined ? undefined : oneOf(body, 'type', FORMATS, 'long'),
      numTitles: whole(body, 'count', 1, 10) ?? 5, language: language(body), previousTitles: texts(body, 'previousTitles', 1, 20),
    });
    if (!args.title && !args.description && !args.videoId) throw new InputError('Type an idea, a title or a video');
    if (!(await vidiq.connected())) return { ...ONLY_VIDIQ, titles: [] };
    const { got, from } = await ask('vidiq_generate_titles', args, (r) => (Array.isArray(r.titles) ? r.titles as { title: string; score: number }[] : undefined));
    return { ...from, titles: got.map(({ title, score }) => ({ title, score })).sort((a, b) => b.score - a.score) };
  }

  /** Draft answers to one viewer comment, one per tone. Nothing is posted. */
  async function commentReplies(body: Body) {
    const args = given({ title: needed(body, 'title', 200), comment: needed(body, 'comment'), tones: texts(body, 'tones', 3, 10, 50) });
    if (!(await vidiq.connected())) return { ...ONLY_VIDIQ, replies: [] };
    const { got, from } = await ask('vidiq_generate_comment_replies', args, (r) => (Array.isArray(r.replies) ? r.replies as { tone: string; reply: string }[] : undefined));
    return { ...from, replies: got };
  }

  /** Starts a vidIQ job; the page then asks `job()` for its result. */
  async function start(tool: string, args: Body) {
    if (!(await vidiq.connected())) return { ...ONLY_VIDIQ, job: null };
    return { source: 'vidiq' as const, job: await vidiq.startJob(tool, args) };
  }

  /** Chapters for a video with captions: three titles for each. */
  const chapters = async (body: Body) => start('vidiq_generate_video_chapters', given({
    videoId: parseVideoInput(needed(body, 'video')), chapterCount: whole(body, 'count', 4, 12), language: language(body),
  }));

  /** A new thumbnail from a description, a title or a video. */
  async function thumbnails(body: Body) {
    const about = given({ videoId: videoOf(body), title: text(body, 'title', 500), description: text(body, 'description'), userQuery: text(body, 'prompt', 2000) });
    if (!Object.keys(about).length) throw new InputError('Describe the thumbnail, or give a title or a video');
    return start('vidiq_generate_thumbnail', given({
      purpose: 'thumbnail', ...about, orientation: oneOf(body, 'orientation', ORIENTATIONS, 'landscape'),
      subjectImage: picture(body, 'subject'), referenceImages: texts(body, 'references', 1, 10, 2000)?.map((url) => https(url, 'references')),
    }));
  }

  /** The thumbnail at `image`, changed as the instructions say. */
  const thumbnailEdit = async (body: Body) => start('vidiq_refine_thumbnail', given({
    sourceThumbnail: https(needed(body, 'image'), 'image'), instructions: needed(body, 'instructions', 2000), videoId: videoOf(body),
    title: text(body, 'title', 500), orientation: oneOf(body, 'orientation', ORIENTATIONS, 'landscape'),
  }));

  /** Each AI button: its vidIQ tool (whose price it shows) and what it does. */
  const tools: Record<string, { tool: string; run: (body: Body) => Promise<object> }> = {
    'title-score': { tool: 'vidiq_score_title', run: titleScore },
    'thumbnail-score': { tool: 'vidiq_score_thumbnail', run: thumbnailScore },
    titles: { tool: 'vidiq_generate_titles', run: titles },
    'comment-replies': { tool: 'vidiq_generate_comment_replies', run: commentReplies },
    chapters: { tool: 'vidiq_generate_video_chapters', run: chapters },
    thumbnails: { tool: 'vidiq_generate_thumbnail', run: thumbnails },
    'thumbnail-edit': { tool: 'vidiq_refine_thumbnail', run: thumbnailEdit },
  };
  /** The credits each button costs, shown on it before the click. */
  const costs = Object.fromEntries(Object.entries(tools).map(([name, { tool }]) => [name, COSTS[tool]]));
  return { tools, costs };
}
