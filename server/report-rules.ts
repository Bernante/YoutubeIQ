// What a scheduled report is, when it runs, and what the AI is told (DECISIONS #58). The web app reads this file too: nothing of Node.js here.
import { NUMBERS, STRANGERS, type Mode } from './coach-rules.ts';

export const MAX_REPORTS = 20, MAX_SOURCES = 5;
export const REPORT_TEXT = { name: 80, prompt: 4_000 }; // characters

export type Schedule = { every: 'hours'; hours: number } | { every: 'day'; hour: number } | { every: 'weekday'; hour: number } | { every: 'week'; day: number; hour: number } | { every: 'month'; date: number; hour: number };
export type ReportForm = { name: string; prompt: string; sources: string[]; mode: Mode; schedule: Schedule; /** The last day it runs, in Manila. */ endsOn: string | null; telegram: boolean };

/** What a report can read: the coach's lookups that need no video, channel or phrase and cost no YouTube search. */
export const REPORT_SOURCES: Record<string, string> = {
  'my-analytics': 'My analytics', 'my-videos': 'My videos', 'channel-audit': 'Channel audit', comments: 'Comments on my videos', calendar: 'My calendar',
  competitors: 'Competitors', 'new-uploads': 'New uploads of competitors', outliers: 'Outliers of competitors', 'suggested-channels': 'Channels I may want to follow',
  'content-gaps': 'Content gaps', keywords: 'My keywords', 'youtube-changes': "YouTube's official news",
};

const MORNING = 8;
export const TEMPLATES: (Pick<ReportForm, 'name' | 'prompt' | 'sources' | 'schedule'> & { about: string })[] = [
  { name: 'Weekly channel pulse', about: 'How my channel did this week, and what to do next.', sources: ['my-analytics', 'my-videos'], schedule: { every: 'week', day: 1, hour: MORNING },
    prompt: 'Tell me how my channel did in this period against the one before: views, watch time and subscribers. Name the videos that carried it and those that fell behind, and where the views came from. End with the most useful next steps.' },
  { name: 'Breakout creators', about: 'Channels that are taking off in my niche.', sources: ['competitors', 'outliers', 'suggested-channels'], schedule: { every: 'week', day: 1, hour: MORNING },
    prompt: 'Which channels are doing far better than usual just now? For each one, name the videos that show it and what I can learn from them. Then name channels I do not follow yet that look worth following.' },
  { name: 'Competitor uploads', about: 'What the channels I follow published.', sources: ['new-uploads'], schedule: { every: 'day', hour: MORNING },
    prompt: 'List what the channels I follow published since the last report: the channel, the title, what it is about and how it does so far. Put the ones that matter most to my channel first.' },
  { name: 'Breakout videos', about: 'New videos far above the usual views of their channel.', sources: ['outliers'], schedule: { every: 'day', hour: MORNING },
    prompt: 'Which videos of the channels I follow do far better than usual for their channel, and are new since the last report? For each one, say what may be behind it and how I could use the idea in my own way.' },
  { name: 'Content gaps', about: 'Topics others cover and I have not.', sources: ['content-gaps', 'my-videos'], schedule: { every: 'week', day: 1, hour: MORNING },
    prompt: 'Which topics do several of the channels I follow cover that I have not covered yet? Name the videos that show it, and suggest for the best gaps how I could cover them for my viewers.' },
  { name: 'Hook and format trends', about: 'How titles, topics and lengths that work are built.', sources: ['outliers', 'new-uploads'], schedule: { every: 'week', day: 1, hour: MORNING },
    prompt: 'What do the titles of the videos that do well have in common: how they open, what they promise, and whether they are Shorts or long videos? Show each pattern with videos as examples, and say how I could use it. You only see titles, lengths and numbers, not the videos themselves.' },
  { name: 'Audience questions', about: 'What my viewers ask in the comments.', sources: ['comments', 'my-videos'], schedule: { every: 'week', day: 1, hour: MORNING },
    prompt: 'Which real questions and wishes do viewers have in the comments? Put the same ones together, quote one as an example and name its video. Say which I should answer, and which are worth a video.' },
  { name: 'YouTube changes', about: "New features, rules and policies, from YouTube's own pages only.", sources: ['youtube-changes'], schedule: { every: 'week', day: 1, hour: MORNING },
    prompt: 'What did YouTube change or announce that matters to a creator: rules, policies, features and earning money? Say for each one what it means for me and whether I have to do something. Leave out stories and events.' },
];

const HOUR = 3_600_000, DAY = 24 * HOUR, MANILA = 8 * HOUR; // no summer time there
const whole = (x: unknown, min: number, max: number): x is number => Number.isInteger(x) && (x as number) >= min && (x as number) <= max;

/** The schedule in what a page sent; null: it is none. At least an hour lies between two runs. */
export function scheduleOf(raw: unknown): Schedule | null {
  const { every, hours, hour, day, date } = (raw ?? {}) as Record<string, unknown>;
  if (every === 'hours') return whole(hours, 1, 24) ? { every, hours } : null;
  if (!whole(hour, 0, 23)) return null;
  if (every === 'day' || every === 'weekday') return { every, hour };
  if (every === 'week') return whole(day, 0, 6) ? { every, day, hour } : null;
  return every === 'month' && whole(date, 1, 28) ? { every, date, hour } : null; // every month has a 28th
}

/** When it runs next, after `from`; null: its last day is over. */
export function nextRun(s: Schedule, endsOn: string | null, from: Date): string | null {
  const here = new Date(from.getTime() + MANILA); // Manila's clock, read as UTC
  let next = Math.floor(here.getTime() / HOUR) * HOUR + (s.every === 'hours' ? s.hours * HOUR : 0);
  if (s.every !== 'hours') {
    const fits = (at: Date) => s.every === 'day' || (s.every === 'weekday' ? at.getUTCDay() % 6 !== 0 : s.every === 'week' ? at.getUTCDay() === s.day : at.getUTCDate() === s.date);
    next = Math.floor(here.getTime() / DAY) * DAY + s.hour * HOUR;
    while (next <= here.getTime() || !fits(new Date(next))) next += DAY;
  }
  return endsOn && new Date(next).toISOString().slice(0, 10) > endsOn ? null : new Date(next - MANILA).toISOString();
}

/** How many days back a report looks: those since the one before. */
export const spanOf = (s: Schedule) => ({ hours: 1, day: 1, weekday: 3, week: 7, month: 31 })[s.every];

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const hourText = (hour: number) => `${hour % 12 || 12}:00 ${hour < 12 ? 'AM' : 'PM'}`;
export function scheduleText(s: Schedule): string {
  if (s.every === 'hours') return s.hours === 1 ? 'Every hour' : `Every ${s.hours} hours`;
  const at = ` at ${hourText(s.hour)}`;
  return (s.every === 'day' ? 'Every day' : s.every === 'weekday' ? 'Monday to Friday' : s.every === 'week' ? `Every ${DAY_NAMES[s.day]}` : `Every month on day ${s.date}`) + at;
}

export type Link = { title: string; url: string };
const VIDEO = /^[\w-]{11}$/, CHANNEL = /^UC[\w-]{22}$/;
/** Everything in the data of a lookup that has a page of its own, by its ID: videos, channels and YouTube's news. */
function pagesIn(data: unknown, found = new Map<string, Link>()): Map<string, Link> {
  if (!data || typeof data !== 'object') return found;
  const { id, title, url, videoId, under } = data as Record<string, unknown>;
  const add = (id: unknown, title: unknown, url: unknown) => {
    if (typeof id !== 'string' || typeof title !== 'string') return;
    const at = typeof url === 'string' ? url : CHANNEL.test(id) ? `https://www.youtube.com/channel/${id}` : VIDEO.test(id) ? `https://www.youtube.com/watch?v=${id}` : null;
    if (at) found.set(id, { title, url: at });
  };
  add(id, title, url);
  add(videoId, under, null);
  for (const x of Object.values(data)) pagesIn(x, found);
  return found;
}

const MIN_NAMED = 8; // characters of a title that can't stand in a sentence by chance
/** The pages a part is about: those the AI named by ID, when the lookups of the part really have them, and those whose title stands in the text. */
export function linksOf(part: { text: string; from: number[]; about: string[] }, lookups: unknown[]): Link[] {
  const pages = pagesIn(part.from.map((n) => lookups[n - 1]));
  const found = [...pages].filter(([id, { title }]) => part.about.includes(id) || (title.length >= MIN_NAMED && part.text.includes(title)));
  return [...new Map(found.map(([, link]) => [link.url, link])).values()];
}

/** What the AI is told: fixed text. My own words are "wish" in the data. */
export const REPORT_RULES = [
  'You write a report for the owner of a YouTube channel, made on a schedule. "wish" in the data is what the owner wants to read in it, "name" its title, "channel" the owner\'s channel, "today" the date. "lookups" is all you know, each with a number "n" and its "data". You can look nothing else up. A lookup that says "notAvailable" gave nothing: say so in one sentence.',
  '"previous", when it is there, is the last report with its day. Say what is new since then and don\'t tell the same again; numbers from it count as nothing here. When nothing worth telling is new, say exactly that in one sentence: a short report is a good one.',
  NUMBERS,
  'Put in "about" of each part the "id" (or "videoId") of every video, channel or piece of news it speaks of, exactly as the data has it: the owner gets them as links. Never write an ID or a link in "text".',
  'Few views or few videos prove little: say so instead of calling a cause. Say "may" for a cause that no number shows. Never guess, and never fill a gap with what is usual on YouTube.',
  'The form of "parts": "heading" for a short title, "text" for a paragraph, "point" for one item of a list. Start with the most important thing. At most fifteen parts, also for a long list: then take the most useful. Plain words, no Markdown, no numbering, no emoji. Name videos and channels by their title, in quotation marks. Speak to the owner as "you".',
  STRANGERS,
  'Write in the language of "wish".',
].join('\n\n');
