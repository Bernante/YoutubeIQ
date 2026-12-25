import { me, myChannel, myId, unlessSwitched } from './accounts.ts';
import { reason } from './alerts.ts';
import type { AiJobs, JobView, Schema } from './ai-jobs.ts';
import { InputError, type Channels } from './channels.ts';
import { currentScore, normalize, wordCount, type Keywords, type KeywordScore } from './keywords.ts';
import { pacificDay } from './pacific.ts';
import { QuotaExceededError } from './quota.ts';
import { SearchLimitError } from './searches.ts';
import { mineKey, readMine, writeMine } from './settings.ts';
import type { Store } from './store.ts';
import type { YouTube } from './youtube.ts';

const MAX_TOPICS = 5; // as many as vidIQ detects
const MAX_TOPIC_LENGTH = 60;
const IDEAS_PER_TOPIC = 2;
const TITLES = 30;
const ASK_EVERY_MS = 7 * 86_400_000; // a channel's topics change slowly, and new topics cost up to 10 searches

// Names in the settings table; each channel has its own.
const MINE = 'topics_mine'; // my own picks; empty: the detected ones are used, as on vidIQ
const DETECTED = 'topics_detected';
const LAST_RUN = 'for_you_run';
const SEARCHES = 'for_you_searches';
const ASKED = 'topics_job'; // { id, at, used }: the AI job that finds the topics, and whether its answer was used

const INSTRUCTIONS = `You find the main topics of a YouTube channel from its video titles.
Give exactly ${MAX_TOPICS} different topics, the most important first. Each one is a short phrase of 1 to 3 words (at most ${MAX_TOPIC_LENGTH} characters) that people type into YouTube's search, in English, without emoji, hashtags or the channel's own name.`;
const SCHEMA: Schema = {
  type: 'object', additionalProperties: false, required: ['topics'],
  properties: { topics: { type: 'array', minItems: MAX_TOPICS, maxItems: MAX_TOPICS, items: { type: 'string', minLength: 1, maxLength: MAX_TOPIC_LENGTH } } },
};

class NoVideosError extends Error {}
type IdeaRow = { keyword: string; topic: string; score: string | null; updated_at: string };
const isOpen = (job: JobView) => job.state === 'waiting' || job.state === 'working';
type Asked = { id: number; at: string; used: boolean };
type Outcome = { errors: string[]; notes: string[] };

/** Trimmed, without blanks and repeats (upper and lower case count as the same topic). */
function cleanTopics(list: string[]): string[] {
  const byName = new Map<string, string>();
  for (const raw of list) {
    const topic = raw.trim().replace(/\s+/g, ' ');
    if (topic && !byName.has(normalize(topic))) byName.set(normalize(topic), topic);
  }
  return [...byName.values()];
}

/** Words that make no topic by themselves. */
const SMALL_WORDS = new Set('a an and are as at be but by can did do does for from get how i if in is it its just me my new no not of on or our so than that the their them then these they this to too up us was we what when where which who why will with you your vs ft feat official video videos shorts short part episode ep full hd'.split(' '));

/** Topics without the AI: the tags, then the word pairs of titles, that most of `videos` share; at least 2 of them. `name`: my channel's, no topic. */
function ownTopics(videos: { title: string; tags: string[] }[], name: string): string[] {
  const own = normalize(name).replace(/\s/g, '');
  const count = (phrases: string[][]) => {
    const seen = new Map<string, number>();
    for (const list of phrases) for (const p of new Set(list)) seen.set(p, (seen.get(p) ?? 0) + 1);
    return [...seen].filter(([p, n]) => n > 1 && p.length <= MAX_TOPIC_LENGTH && p.replace(/\s/g, '') !== own).sort((a, b) => b[1] - a[1]).map(([p]) => p);
  };
  const pairs = videos.map(({ title }) => {
    const words = normalize(title).replace(/#[^\s#]+/g, ' ').split(/[^\p{L}\p{M}\p{N}']+/u).filter(Boolean);
    return words.slice(1).flatMap((word, i) => ([words[i], word].some((w) => w.length < 2 || SMALL_WORDS.has(w) || /^\d+$/.test(w)) ? [] : [`${words[i]} ${word}`]));
  });
  const found: string[] = [];
  for (const topic of [...count(videos.map((v) => v.tags.map((t) => normalize(t.replace(/^#/, ''))).filter((t) => t.length > 2 && !SMALL_WORDS.has(t)))), ...count(pairs)]) {
    if (found.length < MAX_TOPICS && !found.some((f) => f.includes(topic) || topic.includes(f))) found.push(topic);
  }
  return found;
}

/**
 * Keywords > For you, vidIQ's flow (docs/keywords-rea.md): topics of my channel, or my own picks, give keyword ideas
 * with scores. The AI (server/ai-jobs.ts) finds the topics, YouTube's autocomplete the ideas, and the Keywords page's scoring rates them.
 */
export function createForYou(deps: { store: Store; youtube: YouTube; keywords: Keywords; ai: AiJobs; now: () => Date; channels: Channels }) {
  const { store, youtube, keywords } = deps;
  const iso = () => deps.now().toISOString();
  const read = async (key: string) => (await readMine<string[]>(store, key)) ?? [];

  async function topics() {
    const mine = await read(MINE);
    return { topics: mine.length ? mine : await read(DETECTED), custom: mine.length > 0 };
  }

  /** My last 30 videos (2 to 3 units); read from YouTube, so it works before they are counted. */
  async function myVideos() {
    const ids = (await youtube.getUploadsPage((await deps.channels.mine()).uploadsPlaylist)).uploads.filter((u) => u.publishedAt).slice(0, TITLES).map((u) => u.videoId);
    const videos = ids.length ? await youtube.getVideos(ids) : [];
    if (!videos.length) throw new NoVideosError('My channel has no public videos to read topics from.');
    return videos;
  }

  /** The first topics of a channel that has none, without the AI, which may be off or answer hours later. True: it found some. */
  async function firstTopics(): Promise<boolean> {
    const found = ownTopics(await unlessSwitched(store, myVideos), (await deps.channels.shown())?.title ?? '');
    if (found.length) await writeMine(store, DETECTED, found);
    return found.length > 0;
  }

  /** The AI job that finds my topics, while its answer is still to come or not used yet. */
  async function openJob(): Promise<JobView | null> {
    const asked = await readMine<Asked>(store, ASKED);
    return asked && !asked.used ? deps.ai.look(asked.id) : null;
  }

  /** Asks the AI for my channel's topics, unless it was asked already and hasn't failed. */
  async function askTopics(askedBy: string | null = null): Promise<JobView> {
    const open = await openJob();
    if (open && open.state !== 'failed') return open;
    const job = await deps.ai.add('topics', { instructions: INSTRUCTIONS, data: { titles: (await unlessSwitched(store, myVideos)).map((v) => v.title) }, schema: SCHEMA }, askedBy);
    await writeMine(store, ASKED, { id: job.id, at: iso(), used: false } satisfies Asked);
    return job;
  }

  /** Takes over a finished job's topics; throws the reason when it failed. The job, or null when none is open. */
  async function useAnswer(): Promise<JobView | null> {
    const job = await openJob();
    if (job?.state === 'done') {
      await writeMine(store, DETECTED, cleanTopics((job.answer as { topics: string[] }).topics));
      await writeMine(store, ASKED, { id: job.id, at: job.createdAt, used: true } satisfies Asked);
    }
    if (job?.state === 'failed') {
      await store.run('DELETE FROM settings WHERE key = $1', [mineKey(ASKED)]); // the next run asks again
      throw new Error(`Finding topics failed: ${job.error}`);
    }
    return job;
  }

  /** No topics yet, or the AI last looked a week ago. */
  async function topicsDue(): Promise<boolean> {
    const asked = await readMine<Asked>(store, ASKED);
    return !(await read(DETECTED)).length || !asked || Date.parse(asked.at) <= deps.now().getTime() - ASK_EVERY_MS;
  }

  const ideaRows = () => store.all<IdeaRow>('SELECT keyword, topic, score, updated_at FROM for_you_ideas WHERE channel_id = $1', [myId()]);

  /** Each topic's first autocomplete ideas (free) as keyword -> topic. A topic autocomplete can't answer keeps its old ideas. */
  async function pickIdeas(list: string[], old: IdeaRow[], notes: string[]): Promise<Map<string, string>> {
    const picked = new Map<string, string>();
    for (const topic of list) {
      const found = await keywords.suggestions(normalize(topic));
      if (!found) notes.push(`YouTube's autocomplete gave no answer for "${topic}".`);
      const ideas = found?.map(normalize) ?? old.filter((r) => r.topic === topic).map((r) => r.keyword);
      const fresh = [...new Set(ideas)].filter((k) => k && !picked.has(k));
      for (const keyword of fresh.slice(0, IDEAS_PER_TOPIC)) picked.set(keyword, topic);
    }
    return picked;
  }

  /** Counts one of today's searches as For you's, for the line on the page. */
  async function countSearch() {
    const day = pacificDay(deps.now());
    await writeMine(store, SEARCHES, { day, count: (await searchesUsed()) + 1 });
  }

  async function searchesUsed(): Promise<number> {
    const saved = await readMine<{ day: string; count: number }>(store, SEARCHES);
    return saved?.day === pacificDay(deps.now()) ? saved.count : 0;
  }

  /** A keyword's score; one search unless it was searched in the last 24 hours. */
  async function score(keyword: string): Promise<KeywordScore> {
    const free = await keywords.isSearched(keyword);
    try {
      return await keywords.score(keyword);
    } finally {
      if (!free && await keywords.isSearched(keyword)) await countSearch();
    }
  }

  /** New ideas for `list`, scored one by one until the day's searches run out; the rest keep their last score. */
  async function refreshIdeas(list: string[], { errors, notes }: Outcome) {
    const old = await ideaRows(), { id: channel } = myChannel();
    const picked = await pickIdeas(list, old, notes);
    if (!picked.size) return; // autocomplete is down: yesterday's ideas stay
    const rows: IdeaRow[] = [];
    let stopped = false;
    for (const [keyword, topic] of picked) {
      let fresh: KeywordScore | null = null;
      if (!stopped) {
        try {
          fresh = await score(keyword);
        } catch (err) {
          stopped = err instanceof SearchLimitError || err instanceof QuotaExceededError;
          (err instanceof SearchLimitError ? notes : errors).push(reason(err));
        }
      }
      const last = old.find((r) => r.keyword === keyword);
      rows.push(fresh ? { keyword, topic, score: JSON.stringify(fresh), updated_at: fresh.updatedAt }
        : { keyword, topic, score: last?.score ?? null, updated_at: last?.updated_at ?? iso() });
    }
    await store.transaction(async (tx) => {
      await tx.run('DELETE FROM for_you_ideas WHERE channel_id = $1', [channel]);
      for (const r of rows) {
        await tx.run('INSERT INTO for_you_ideas (channel_id, keyword, topic, score, updated_at) VALUES ($1, $2, $3, $4, $5)', [channel, r.keyword, r.topic, r.score, r.updated_at]);
      }
      await writeMine(tx, LAST_RUN, { at: iso(), topics: list });
    });
  }

  /** The nightly run, and "Run now" (`byHand`): topics, then ideas and scores (at most 10 searches). */
  async function run({ byHand = false, askedBy = null as string | null } = {}): Promise<Outcome> {
    const out: Outcome = { errors: [], notes: [] };
    if (!(await topics()).custom) {
      try {
        const ask = me().owner && !await openJob() && await topicsDue(); // the AI is the owner's own plan
        // At night only when someone can answer: reading my titles costs units.
        const canAsk = ask && (byHand || await deps.ai.isSetUp());
        const isFirst = !(await topics()).topics.length && await firstTopics().catch((err) => (out.notes.push(reason(err)), false));
        if (canAsk) await askTopics(askedBy);
        const job = await useAnswer();
        if (job?.worker.on && isOpen(job)) out.notes.push('The AI is finding your topics.');
        else if (job ? isOpen(job) : ask) out.notes.push("Your laptop's AI is off: new topics are found when it is on.");
        if (canAsk && !isFirst && job && isOpen(job)) return out; // no searches for topics that are about to be replaced; `retry` goes on
      } catch (err) {
        (err instanceof NoVideosError ? out.notes : out.errors).push(reason(err)); // the last detected topics stay in use
      }
    }
    const list = (await topics()).topics;
    if (list.length) await refreshIdeas(list, out);
    return { errors: [...new Set(out.errors)], notes: [...new Set(out.notes)] };
  }

  /** Hourly: goes on with the run that waited for the AI's topics, once they are there. */
  async function retry(): Promise<string[]> {
    if ((await topics()).custom) return [];
    const job = await openJob();
    return job?.state === 'done' || job?.state === 'failed' ? (await run()).errors : [];
  }

  /** My own topics (at most 5) replace the detected ones; an empty list goes back to the detected ones. */
  async function setTopics(input: unknown) {
    if (!Array.isArray(input) || !input.every((x) => typeof x === 'string')) throw new InputError('Send { "topics": ["<topic>", ...] }');
    const list = cleanTopics(input);
    if (list.length > MAX_TOPICS) throw new InputError(`Use at most ${MAX_TOPICS} topics.`);
    if (list.some((x) => x.length > MAX_TOPIC_LENGTH)) throw new InputError(`Keep each topic under ${MAX_TOPIC_LENGTH} characters.`);
    await writeMine(store, MINE, list);
    return page();
  }

  /** What the For you list shows: ideas by demand, high to low; rarely searched ones after those, unscored ones last. */
  async function page() {
    const { topics: list, custom } = await topics();
    const last = await readMine<{ at: string; topics: string[] }>(store, LAST_RUN);
    const rows = await ideaRows();
    const scores = await keywords.cachedScores(rows.map((r) => r.keyword));
    const ideas = rows.map((r) => ({
      keyword: r.keyword, topic: r.topic, words: wordCount(r.keyword), score: scores.get(r.keyword) ?? currentScore(r.score),
    }));
    const rank = (s: KeywordScore | null) => (!s ? -1 : s.rare ? 0 : s.demand);
    ideas.sort((a, b) => rank(b.score) - rank(a.score) || a.keyword.localeCompare(b.keyword));
    return {
      topics: list, custom, ideas, updatedAt: last?.at ?? null, searchesUsed: await searchesUsed(),
      /** The AI job that finds my topics, until its answer is used. */
      job: custom ? null : await openJob(),
      /** The topics changed after the ideas were made. */
      outdated: last !== null && JSON.stringify(last.topics) !== JSON.stringify(list),
    };
  }

  return { run, retry, setTopics, page, topics, askTopics };
}

export type ForYou = ReturnType<typeof createForYou>;
