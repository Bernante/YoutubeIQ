import { connectedSql, me, myChannel, myId } from './accounts.ts';
import type { AiJobs, JobView, Question } from './ai-jobs.ts';
import { line, list, object, text as field } from './ai-tools.ts';
import {
  analysisFrom, ANALYSIS_RULES, ANALYTICS_DAYS, factsOf, MAX_LINE, MAX_LINES, MIN_ANALYTICS_VIEWS, MIN_VIDEOS, NEWEST, resultText, SECTIONS, SETTLED_DAYS, TRAFFIC, usualOf, VERDICTS, verdictOf,
  type AboutChannel, type AnalysedVideo, type AnalysisAnswer, type AnalysisData, type Basis, type Section,
} from './analysis-rules.ts';
import type { Analytics, ReportQuery } from './analytics.ts';
import { InputError, type Channels } from './channels.ts';
import { sameIdea } from './idea-rules.ts';
import { table, type MyChannel } from './my-channel.ts';
import { pacificDay } from './pacific.ts';
import type { Queries, Store } from './store.ts';
import { clock } from './transcript.ts';
import { NoAccessError, YouTubeError } from './youtube.ts';

const DAY = 86_400_000;
const TAGS = 8, DESCRIPTION = 150; // of each video, for the AI
const TOP = 3, TERMS = 5; // countries and sources, and searches, of a fact
const MAX_REMOVED = 30; // lines I took away that the AI gets

/** `basis`: null for a line I wrote, and once its numbers are 30 days old. */
export type AnalysisLine = { id: number; section: Section; text: string; mine: boolean; basis: Basis | null };
export type Analysis = {
  lines: AnalysisLine[]; /** Those I took away. */ removed: AnalysisLine[];
  /** Lines that rest on my Analytics, while the connection to Google doesn't work. */ hidden: number;
  /** The newest question, until its answer is there. */ job: JobView | null;
  /** What the newest answer was made from; null: there is none yet. */ madeFrom: { videos: number; at: string } | null;
  /** What it had too little data for. */ notes: string[]; /** How many lines it gave, and how many were left out. */ found: number; left: number;
};
type Row = { id: number; section: Section; text: string; ai_text: string | null; basis: string | null; private: number; mine: number; removed: number; hidden: boolean };
type Run = { id: number; job_id: number; videos: number; notes: string; settled: number; found: number | null; left_out: number | null; made_at: string };

/** What my channel is about, who watches it and which videos do best: read by the AI, counted by our code, corrected by me. */
export function createChannelAnalysis(deps: { store: Store; ai: AiJobs; channels: Channels; myChannel: MyChannel; analytics: Analytics; now: () => Date }) {
  const { store, ai } = deps;
  const iso = () => deps.now().toISOString();

  /** All lines of my channel, also those I took away; `hidden`: they rest on my Analytics, and this account has no connection now. */
  async function rows(): Promise<Row[]> {
    const all = await store.all<Row>(`SELECT *, (private = 1 AND NOT ${connectedSql('$2', '$1')}) AS hidden FROM channel_lines WHERE channel_id = $1 ORDER BY id`, [myId(), me().key]);
    // A connection this server can't use counts as none: the questions of the other tools go by it.
    const works = !all.some((r) => r.private && !r.hidden) || (await deps.analytics.connection()).connected;
    return works ? all : all.map((r) => ({ ...r, hidden: r.private === 1 }));
  }
  const newest = () => store.get<Run>('SELECT * FROM channel_analyses WHERE channel_id = $1 ORDER BY id DESC LIMIT 1', [myId()]);
  const jobOf = async (run: Run | undefined) => (run && !run.settled ? ai.look(run.job_id) : null);

  /** Takes over what the AI has answered, for every channel. Its lines replace its old ones; mine, and those I took away, stay as they are. */
  async function settle() {
    const answered = await store.all<{ id: number; channel_id: string; made_at: string; private: number; input: string; answer: string }>(
      "SELECT r.id, r.channel_id, r.made_at, r.private, j.input, j.answer FROM channel_analyses r JOIN ai_jobs j ON j.id = r.job_id WHERE r.settled = 0 AND j.state = 'done' ORDER BY r.id");
    for (const { id, channel_id: channel, made_at: counted, private: lent, input, answer } of answered) {
      const { lines, left } = analysisFrom(JSON.parse(answer) as AnalysisAnswer, (JSON.parse(input) as Question).data as AnalysisData);
      await store.transaction(async (tx) => {
        if (!await tx.run('UPDATE channel_analyses SET settled = 1 WHERE id = $1 AND settled = 0', [id])) return; // another request was faster
        // A run without my Analytics has nothing to put in the place of the lines that rest on them, so they stay too.
        const kept = await tx.all<{ text: string; ai_text: string | null }>('SELECT text, ai_text FROM channel_lines WHERE channel_id = $1 AND (mine = 1 OR removed = 1 OR private > $2)', [channel, lent]);
        const fresh = lines.filter((l) => !kept.some((k) => sameIdea(k.text, l.text) || (k.ai_text !== null && sameIdea(k.ai_text, l.text))));
        await tx.run('UPDATE channel_analyses SET found = $1, left_out = $2 WHERE id = $3', [fresh.length, left, id]);
        if (!fresh.length) return; // an answer without anything takes nothing away
        await tx.run('DELETE FROM channel_lines WHERE channel_id = $1 AND mine = 0 AND removed = 0 AND private <= $2', [channel, lent]);
        for (const l of fresh) await tx.run('INSERT INTO channel_lines (channel_id, section, text, basis, private, made_at) VALUES ($1, $2, $3, $4, $5, $6)', [channel, l.section, l.text, JSON.stringify(l.basis), l.private ? 1 : 0, counted]); // the 30 days of its numbers began when they were read
      });
    }
  }

  async function read(): Promise<Analysis> {
    await settle();
    const all = await rows(), run = await newest(), done = run?.settled ? run : await store.get<Run>('SELECT * FROM channel_analyses WHERE channel_id = $1 AND settled = 1 ORDER BY id DESC LIMIT 1', [myId()]);
    // My own words are mine, also when what the AI's version rested on is not to be seen now.
    const shown = all.filter((r) => !r.hidden || r.mine).map((r) => ({ removed: r.removed === 1, line: { id: r.id, section: r.section, text: r.text, mine: r.mine === 1, basis: r.basis && !r.hidden ? JSON.parse(r.basis) as Basis : null } }));
    return {
      lines: SECTIONS.flatMap((s) => shown.filter((x) => !x.removed && x.line.section === s).map((x) => x.line)), removed: shown.filter((x) => x.removed).map((x) => x.line),
      hidden: all.filter((r) => r.hidden && !r.mine && !r.removed).length, job: await jobOf(run),
      madeFrom: done ? { videos: done.videos, at: done.made_at } : null, notes: done ? JSON.parse(done.notes) : [], found: done?.found ?? 0, left: done?.left_out ?? 0,
    };
  }

  /** Who watches, as sentences from YouTube Analytics. A report that fails doesn't take the others along; `notes` say what is missing. */
  async function viewers(): Promise<{ facts: string[]; notes: string[] }> {
    const now = deps.now(), notes: string[] = [], span = `in the last ${ANALYTICS_DAYS} days`;
    async function report(what: string, dimension: string, metric: string, more: Partial<ReportQuery> = {}): Promise<[string, number][]> {
      try {
        const answer = await deps.analytics.report({ startDate: pacificDay(new Date(now.getTime() - (ANALYTICS_DAYS - 1) * DAY)), endDate: pacificDay(now), dimensions: [dimension], metrics: [metric], ...more });
        if (!answer.connected) throw new NoAccessError();
        return table(answer.report).map((r): [string, number] => [String(r[dimension]), Number(r[metric] ?? 0)]).sort((a, b) => b[1] - a[1]);
      } catch (err) {
        if (!(err instanceof YouTubeError)) throw err;
        notes.push(`YouTube Analytics: ${what} could not be read just now.`);
        return [];
      }
    }
    const most = { sort: '-views', maxResults: 25 };
    const sources = await report('where the views come from', 'insightTrafficSourceType', 'views', most);
    if (notes.length) return { facts: [], notes };
    if (sources.reduce((sum, [, x]) => sum + x, 0) < MIN_ANALYTICS_VIEWS) return { facts: [], notes: [`YouTube counted fewer than ${MIN_ANALYTICS_VIEWS} views ${span}: too little data to say who watches.`] };
    const [ages, genders, countries, subscribed, terms] = await Promise.all([
      report('ages', 'ageGroup', 'viewerPercentage'), report('genders', 'gender', 'viewerPercentage'),
      report('countries', 'country', 'views', { ...most, maxResults: 200 }), report('views of subscribers', 'subscribedStatus', 'views'),
      report('search terms', 'insightTrafficSourceDetail', 'views', { ...most, filters: 'insightTrafficSourceType==YT_SEARCH' }),
    ]);
    /** The biggest parts of a whole, in percent. */
    const shares = (all: [string, number][], name: (x: string) => string, top = TOP) => {
      const whole = all.reduce((sum, [, x]) => sum + x, 0);
      return all.slice(0, top).map(([x, part]) => [name(x), Math.round((100 * part) / whole)] as const).filter(([, percent]) => percent > 0).map(([x, percent]) => `${x} (${percent}%)`).join(', ');
    };
    const country = new Intl.DisplayNames(['en'], { type: 'region' }), of = `share of the views ${span}`, signedIn = `Of viewers who are signed in, ${span}`;
    const nameOf = (code: string) => { try { return country.of(code) ?? code; } catch { return code; } };
    const said: [string, string][] = [
      [`Ages. ${signedIn}`, shares(ages, (x) => x.replace(/^age/, '').replace('-', ' to ').replace(/(\d+) to $/, '$1 or older'), 4)],
      [`Gender. ${signedIn}`, shares(genders, (x) => (x === 'male' ? 'men' : x === 'female' ? 'women' : 'other'))],
      [`Countries, ${of}`, shares(countries, nameOf)],
      [`Subscribers, ${of}`, shares(subscribed, (x) => (x === 'SUBSCRIBED' ? 'subscribers' : 'not subscribed'))],
      [`Where the views come from, ${of}`, shares(sources, (x) => TRAFFIC[x] ?? x)],
      [`Searches that led to the videos ${span}, the most views first`, terms.slice(0, TERMS).map(([x]) => `“${x}”`).join(', ')],
    ];
    if (!ages.length && !genders.length && !notes.length) notes.push('YouTube gives no ages or genders for this channel: it had too few signed-in viewers.');
    return { facts: said.filter(([, x]) => x).map(([what, x]) => `${what}: ${x}.`), notes };
  }

  /** Reads my newest public videos (2 or 3 units) and my Analytics, and asks the AI. While one question waits it isn't asked again. */
  async function start(askedBy: string | null): Promise<Analysis> {
    const channel = myChannel().id;
    await settle();
    const open = await jobOf(await newest());
    if (open?.state === 'waiting' || open?.state === 'working') return read();
    const newestVideos = (await deps.myChannel.publicVideos()).videos.filter((v) => v.visibility === 'public').slice(0, NEWEST);
    if (newestVideos.length < MIN_VIDEOS) throw new InputError(`Too little data for an analysis: it takes ${MIN_VIDEOS} public videos, and your channel has ${newestVideos.length}. You can write the lines yourself meanwhile.`);
    const watched = await viewers().catch((err) => { if (err instanceof NoAccessError) return null; throw err; });
    const counted = newestVideos.map((v) => ({ ...v, daysOld: Math.max(0, Math.floor((deps.now().getTime() - Date.parse(v.publishedAt)) / DAY)) }));
    const usual = { long: usualOf(counted, 'long'), short: usualOf(counted, 'short') };
    const videos = counted.map((v, i): AnalysedVideo => ({
      n: i + 1, id: v.id, title: v.title, type: v.type, length: clock(v.durationSec), views: v.views, daysOld: v.daysOld,
      timesUsual: usual[v.type] && v.daysOld >= SETTLED_DAYS ? Math.round((10 * v.views) / usual[v.type]!) / 10 : null, tags: v.tags.slice(0, TAGS), description: v.description.replace(/\s+/g, ' ').slice(0, DESCRIPTION),
    }));
    const title = (await deps.channels.mine()).title;
    // Looked at last: nothing only the connection gave is stored when it was removed meanwhile.
    const connected = watched !== null && (await deps.analytics.connection()).connected, own = await rows(), seen = own.filter((r) => !r.private || (connected && !r.hidden));
    const facts = [...factsOf(counted).map((text) => ({ text, private: false })), ...(connected ? watched.facts : []).map((text) => ({ text, private: true }))].map((f, i) => ({ n: i + 1, ...f }));
    const data: AnalysisData = { channel: title, videos, usual, facts, owner: own.filter((r) => r.mine && !r.removed).map(({ section, text }) => ({ section, text })), removed: seen.flatMap((r) => (r.mine && r.ai_text ? r.ai_text : r.removed ? r.text : [])).slice(-MAX_REMOVED) };
    const isPrivate = facts.some((f) => f.private) || seen.some((r) => r.private && (r.removed || r.mine));
    const notes = connected ? watched.notes : ['Your channel is not connected to Google, so nothing here says who really watches: connect it in Channel Settings and run the analysis again.'];
    const named = list({ type: 'integer' }, 0, NEWEST), said = list(object({ text: line(MAX_LINE), videos: named, facts: named }), 0, 4);
    await ai.add('channel-analysis', {
      instructions: ANALYSIS_RULES, data, ...(isPrivate ? { private: true as const } : {}),
      schema: object({ positioning: said, audience: said, formats: list(object({ text: line(MAX_LINE), type: { type: 'string', enum: ['long', 'short'] }, videos: named }), 0, 6) }),
    }, askedBy, (id) => store.run('INSERT INTO channel_analyses (channel_id, job_id, videos, notes, private, made_at) VALUES ($1, $2, $3, $4, $5, $6)', [channel, id, videos.length, JSON.stringify(notes), isPrivate ? 1 : 0, iso()]));
    return read();
  }

  /** The analysis of a channel somebody just connected, when it never had one and somebody can answer. The AI is the owner's own plan. */
  async function first() {
    if (!me().owner || !await ai.isSetUp()) return;
    await settle();
    const run = await newest(), job = await jobOf(run);
    if (run && (run.settled || (job && job.state !== 'failed'))) return;
    await start(null).catch((err) => { if (!(err instanceof InputError)) throw err; }); // too few videos: the page says it
  }

  const words = (body: Record<string, unknown>) => {
    const text = field(body, 'text', MAX_LINE)?.replace(/\s+/g, ' ');
    if (!text) throw new InputError('Type a line, or take it away.');
    return text;
  };

  /** A line I write myself. */
  async function add(body: Record<string, unknown>): Promise<Analysis> {
    const section = SECTIONS.find((s) => s === body.section), text = words(body), channel = myChannel().id;
    if (!section) throw new InputError(`section must be one of ${SECTIONS.join(', ')}`);
    if ((await rows()).filter((r) => !r.removed).length >= MAX_LINES) throw new InputError(`${MAX_LINES} lines at most: take one away first.`);
    await store.run('INSERT INTO channel_lines (channel_id, section, text, mine, made_at) VALUES ($1, $2, $3, 1, $4)', [channel, section, text, iso()]);
    return read();
  }

  /** Changes a line into my own words (`was`: the text the page has), takes it away (`removed`) or puts it back. Null: I have no such line. */
  async function change(id: number, body: Record<string, unknown>): Promise<Analysis | null> {
    const row = (await rows()).find((r) => r.id === id && (!r.hidden || r.mine));
    if (body.removed !== undefined && typeof body.removed !== 'boolean') throw new InputError('removed must be true or false');
    if (typeof body.removed === 'boolean') return row && await store.run('UPDATE channel_lines SET removed = $1 WHERE id = $2 AND channel_id = $3', [body.removed ? 1 : 0, id, myId()]) ? read() : null;
    const text = words(body);
    if (typeof body.was !== 'string') throw new InputError('Send "was": the text the page has.');
    if (!row) return null;
    if (text !== row.text && !await store.run('UPDATE channel_lines SET text = $1, ai_text = CASE WHEN mine = 0 THEN text ELSE ai_text END, mine = 1 WHERE id = $2 AND channel_id = $3 AND text = $4', [text, id, myId(), body.was])) throw new InputError('This line was changed in another window. Copy your text, then load the page again.');
    return read();
  }

  /** My version for the other AI tools, in words. `private`: it holds what only my connection gives; `publicOnly` leaves that out. */
  async function about({ publicOnly = false } = {}): Promise<{ about: AboutChannel | null; private: boolean }> {
    await settle();
    const lent = (r: Row) => r.private === 1 && !r.mine, lines = (await rows()).filter((r) => !r.removed && (r.mine || !r.hidden) && !(publicOnly && lent(r)));
    if (!lines.length) return { about: null, private: false };
    const of = (section: Section) => lines.filter((r) => r.section === section);
    return {
      private: lines.some(lent), about: {
        positioning: of('positioning').map((r) => r.text), audience: of('audience').map((r) => r.text),
        // What was counted for the AI's kind of video may not be true of the one I made of it.
        formats: of('formats').map((r) => ({ what: r.text, ...(r.basis && !r.mine ? { result: VERDICTS[verdictOf((JSON.parse(r.basis) as Basis).result)] } : {}) })),
      },
    };
  }

  /** All of it with what each line rests on, for the coach. */
  async function forCoach() {
    const { lines, notes, madeFrom } = await read();
    if (!lines.length) throw new InputError('There is no channel analysis yet. The owner can start it on the page Channel Analysis.');
    const of = (section: Section) => lines.filter((l) => l.section === section).map(({ text, mine, basis }) => ({
      says: text, ...(mine ? { by: 'the owner' } : {}),
      restsOn: mine ? [] : basis ? [...(basis.count ? [`${basis.count} of the ${basis.of} newest videos`] : []), ...basis.facts, ...(basis.result ? [resultText(basis.result)] : [])] : ['numbers older than 30 days, which are gone'],
    }));
    return { madeOn: madeFrom?.at.slice(0, 10) ?? null, positioning: of('positioning'), audience: of('audience'), formats: of('formats'), notes };
  }

  /** What only a channel's connection gave goes with it (`settle` first); my own words stay. */
  async function forgetPrivate(tx: Queries, channelId: string) {
    await tx.run('DELETE FROM channel_lines WHERE channel_id = $1 AND private = 1 AND mine = 0', [channelId]);
    await tx.run('UPDATE channel_lines SET basis = NULL, ai_text = NULL, private = 0 WHERE channel_id = $1 AND private = 1', [channelId]);
    await tx.run('DELETE FROM channel_analyses WHERE channel_id = $1 AND private = 1 AND settled = 0', [channelId]);
    await tx.run("UPDATE channel_analyses SET notes = '[]' WHERE channel_id = $1", [channelId]);
  }

  return { read, start, first, add, change, about, forCoach, settle, forgetPrivate };
}

export type ChannelAnalysis = ReturnType<typeof createChannelAnalysis>;
