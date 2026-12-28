import { connectedSql, me, myChannel, myId } from './accounts.ts';
import type { AiJobs, JobView } from './ai-jobs.ts';
import { line, list, object, text } from './ai-tools.ts';
import type { Analytics } from './analytics.ts';
import { InputError, type Channels } from './channels.ts';
import type { ChannelAnalysis } from './channel-analysis.ts';
import type { ChatFile, CoachFiles } from './coach-files.ts';
import { day, type CoachLookups, type Wish } from './coach-lookups.ts';
import { PERSONAL, type CoachShelf } from './coach-shelf.ts';
import type { CoachProposals, Raw, RawScript } from './coach-proposals.ts';
import type { CoachSkills } from './coach-skills.ts';
import { checked, coachRules, LIMITS, MAX_ASK, MAX_PICKS, MODES, type Answer, type Mode, type Part } from './coach-rules.ts';
import { isVideo, KINDS, MAX_PROPOSALS, type Proposed } from './proposal-rules.ts';
import type { Optimize } from './optimize.ts';
import type { Searches } from './searches.ts';
import { FORGOTTEN, type Queries, type Store } from './store.ts';
import type { Tracker } from './tracker.ts';
import { NoAccessError } from './youtube.ts';

const TITLE = 80, EARLIER = 6; // characters of a chat's name; earlier questions the AI gets
const BUSY_MS = 2 * 60_000; // longer than a request may take on Vercel: whoever worked on it is gone
const FOUND = 8; // of each kind, in the list behind @

/** A video or channel picked with @. `title`: null after 30 days. */
export type Pick = { kind: 'video' | 'channel'; id: string; title: string | null };
/** Something to pick; `detail` tells two of the same name apart. */
export type PickOption = Pick & { title: string; detail: string };
export type TurnState = 'thinking' | 'asks' | 'done' | 'failed' | 'stopped' | 'gone';
/** `used`: what was looked up, in the order the answer numbers it. `wants`: searches it asks for. `job`: the question the AI has now, while it thinks. */
export type Turn = {
  id: number; question: string; mode: Mode; picks: Pick[]; files: ChatFile[]; state: TurnState; askedAt: string; answer: Answer | null; error: string | null;
  used: { n: number; title: string; /** Empty for a file. */ page: string; ok: boolean }[]; wants: string[]; searchesLeft: number | null; job: JobView | null;
  /** Changes it proposes. Nothing of them happens before I accept. */ proposed: Proposed;
};
export type ChatRow = { id: number; title: string; usedAt: string; /** null: in no project. */ projectId: number | null; shared: boolean };
/** `share`: its public link; `newer`: how many answers it could show but doesn't yet. `personal`: how many answers hold my Analytics, and how many may hold something from my files. */
export type Chat = Omit<ChatRow, 'shared'> & { turns: Turn[]; share: { token: string; at: string; private: boolean; newer: number } | null; personal: { analytics: number; files: number } };

/** What was looked up. A file has the name "file" and no data here: that stays in one place, and goes after 30 days. */
type Lookup = { wish: Wish; title: string; ok: boolean; data: unknown };
type Row = {
  id: number; chat_id: number; question: string; mode: Mode; picks: string; state: TurnState; job_id: number | null; round: number; lookups: string; wants: string;
  proposals: string; answer: string | null; error: string | null; private: number; busy_at: string | null; asked_by: string | null; asked_at: string; hidden: boolean; shown: number; personal: boolean;
};
const isOpen = (t: Row) => t.state === 'thinking' || t.state === 'asks';
const NO_PROPOSALS: Proposed = { list: [], leftOut: [] };
const NONE: Omit<Wish, 'name'> = { id: '', phrase: '', days: 0, type: 'any' };
const CONNECT = 'This answer holds your YouTube Analytics. Connect your channel in Channel Settings to see it.';
const SCRIPT = object({
  title: line(200), type: { type: 'string', enum: ['long', 'short'] }, parts: list(object({ name: line(60), text: line(6_000) }), 1, 12),
  facts: list(object({ n: { type: 'integer', minimum: 1 }, quote: { type: 'string', maxLength: 500 } }), 0, 100),
});
const PROPOSAL = object({
  kind: { type: 'string', enum: [...KINDS] }, id: { type: 'string', maxLength: 40 }, title: { type: 'string', maxLength: 300 }, text: { type: 'string', maxLength: 8_000 }, tags: list(line(200), 0, 80),
  date: { type: 'string', maxLength: 16 }, why: { type: 'string', maxLength: 500 }, from: list({ type: 'integer' }, 0, 20),
});
/** `proposals` and `scripts` are missing in a question from before ai-tools 10. */
type AiAnswer = { lookups?: Wish[]; parts: Part[]; proposals?: Raw[]; scripts?: RawScript[] };
const REFUSED = { notAvailable: 'The owner did not allow this YouTube search. Answer without it.' };

/** Chats about my channel. Claude has no access to anything: it names lookups, our server makes them and asks again, a limited number of times. */
export function createCoach(deps: { store: Store; ai: AiJobs; lookups: CoachLookups; analytics: Analytics; channels: Channels; optimize: Optimize; tracker: Tracker; searches: Searches; files: CoachFiles; skills: CoachSkills; shelf: CoachShelf; analysis: { about: ChannelAnalysis['about'] }; proposals: CoachProposals; now: () => Date }) {
  const { store, ai, lookups, files, shelf } = deps;
  const iso = () => deps.now().toISOString();

  /** Turns of my chats; `hidden`: they hold my Analytics, and this account has no connection now. */
  const TURNS = `SELECT t.*, (t.private = 1 AND NOT ${connectedSql('$2', '$1')}) AS hidden, ${PERSONAL} AS personal FROM chat_turns t JOIN chats c ON c.id = t.chat_id WHERE c.channel_id = $1`;
  const turnsOf = (chat: number) => store.all<Row>(`${TURNS} AND t.chat_id = $3 ORDER BY t.id`, [myId(), me().key, chat]);

  const rowOf = (id: number) => store.get<Row>('SELECT *, false AS hidden, false AS personal FROM chat_turns WHERE id = $1', [id]);

  /** Takes a turn to work on it: only one request at a time does. Gives the stamp that proves it is still ours. */
  async function claim(id: number, from: TurnState): Promise<string | null> {
    // Two requests in the same millisecond must not get the same stamp.
    const stamp = `${iso()}#${crypto.randomUUID()}`, stale = new Date(deps.now().getTime() - BUSY_MS).toISOString();
    return await store.run(`UPDATE chat_turns SET busy_at = $1, state = 'thinking' WHERE id = $2 AND state = $3 AND (busy_at IS NULL OR busy_at < $4)`, [stamp, id, from, stale]) ? stamp : null;
  }

  /** Changes a turn and lets go of it. False: it was stopped or deleted meanwhile. */
  async function put(id: number, stamp: string, to: Partial<Omit<Row, 'id' | 'chat_id' | 'hidden' | 'personal' | 'busy_at'>>, keep = false): Promise<boolean> {
    const fields = Object.entries(to);
    return await store.run(`UPDATE chat_turns SET ${[...fields.map(([name], i) => `${name} = $${i + 3}`), ...(keep ? [] : ['busy_at = NULL'])].join(', ')} WHERE id = $1 AND busy_at = $2 AND state = 'thinking'`,
      [id, stamp, ...fields.map(([, value]) => value)]) > 0;
  }

  const lookUp = (wishes: Wish[]): Promise<Lookup[]> => Promise.all(wishes.map(async (wish) => ({ wish, ...await lookups.run(wish) })));

  const isFile = (w: Wish) => w.name === 'file';
  const isMine = (w: Wish) => !isFile(w) && lookups.isMine(w);
  /** Everything that was looked up, with what is in my files now. */
  async function withFiles(had: Lookup[]) {
    const { files: found, pictures } = await files.read(had.flatMap((l) => (isFile(l.wish) ? Number(l.wish.id) : [])));
    return { full: had.map((l) => (isFile(l.wish) ? { ...l, ...found.get(Number(l.wish.id))! } : l)), pictures };
  }

  /** Asks the AI with all that was looked up so far. In the last round it must answer. */
  async function ask(turn: Row, stamp: string, had: Lookup[], round: number) {
    const all = await turnsOf(turn.chat_id), { rounds, lookups: most, model } = LIMITS[turn.mode], may = round < rounds;
    const earlier = all.filter((t) => t.id < turn.id && t.state === 'done' && !t.hidden).slice(-EARLIER);
    const isPrivate = turn.private === 1 || (had.some((l) => isMine(l.wish)) || earlier.some((t) => t.private === 1)) && (await deps.analytics.connection()).connected;
    if (!await put(turn.id, stamp, { lookups: JSON.stringify(had), wants: '[]', round, private: isPrivate ? 1 : 0, job_id: null }, true)) return;
    await forgetJob(turn.job_id);
    const shown = await deps.channels.shown(), parts = list(object({ kind: { type: 'string', enum: ['heading', 'text', 'point'] }, text: line(1_500), from: list({ type: 'integer' }, 0, 20) }), 0, 40);
    const { full, pictures } = await withFiles(had), skills = await deps.skills.active(), { about } = await deps.analysis.about({ publicOnly: true });
    let ours = true;
    const final = { parts, proposals: list(PROPOSAL, 0, MAX_PROPOSALS), scripts: list(SCRIPT, 0, 1) };
    const job = await ai.add('coach', {
      instructions: coachRules({ lookups: may ? lookups.forAi : [], most }), model,
      data: {
        question: turn.question, today: day(iso()), channel: shown && { id: shown.id, title: shown.title }, ...(about ? { about } : {}), picked: JSON.parse(turn.picks), ...(may ? { roundsLeft: rounds - round } : {}),
        earlier: earlier.map((t, i) => ({ question: t.question, answer: plain(t), ...deps.proposals.forAi(t.proposals, i === earlier.length - 1) })), lookups: full.map((l, i) => ({ n: i + 1, what: l.title, data: l.data })), ...(skills.length ? { skills } : {}),
      },
      schema: object(may ? {
        lookups: list(object({ name: { type: 'string', enum: lookups.names }, id: { type: 'string', maxLength: 40 }, phrase: { type: 'string', maxLength: 100 }, days: { type: 'integer' }, type: { type: 'string', enum: ['long', 'short', 'any'] } }), 0, most),
        ...final,
      } : final),
      ...(isPrivate ? { private: true as const } : {}), ...(had.some((l) => isFile(l.wish)) ? { files: pictures } : {}),
    }, turn.asked_by, async (id) => { ours = await put(turn.id, stamp, { job_id: id }); });
    if (!ours) await ai.cancel(job.id);
  }

  /** A turn keeps only its newest question to the AI: that one has everything in it, and goes with the chat. */
  const forgetJob = async (id: number | null) => { if (id !== null) await store.run('DELETE FROM ai_jobs WHERE id = $1', [id]); };

  const plain = (t: Row) => (JSON.parse(t.answer!) as Answer).parts.map((p) => p.text).join('\n');

  /** The AI has answered: looks up what it wants and asks again, asks me about searches, or keeps the answer our code has checked. */
  async function use(turn: Row, stamp: string, answer: AiAnswer) {
    const had: Lookup[] = JSON.parse(turn.lookups), key = (w: Wish) => JSON.stringify([w.name, w.id, w.phrase.trim().toLowerCase(), w.days, w.type]);
    const known = new Set(had.map((l) => key(l.wish))), wishes = [...new Map((answer.lookups ?? []).map((w) => [key(w), { ...w, phrase: w.phrase.trim() }])).entries()].filter(([k]) => !known.has(k)).map(([, w]) => w);
    const { rounds } = LIMITS[turn.mode];
    if (wishes.length && turn.round < rounds) {
      const costs = await Promise.all(wishes.map(lookups.costs)), found = [...had, ...await lookUp(wishes.filter((_, i) => !costs[i]))], paid = wishes.filter((_, i) => costs[i]);
      if (!paid.length) return ask(turn, stamp, found, turn.round + 1);
      return void await put(turn.id, stamp, { state: 'asks', lookups: JSON.stringify(found), wants: JSON.stringify(paid), private: turn.private || (found.some((l) => isMine(l.wish)) && (await deps.analytics.connection()).connected) ? 1 : 0 });
    }
    if (answer.lookups?.length && !answer.parts.length && turn.round < rounds) return ask(turn, stamp, had, rounds); // it only wants what it has: now it must answer
    const all = await turnsOf(turn.chat_id), before = all.filter((t) => t.id <= turn.id && !t.hidden);
    const skills = (await deps.skills.active()).map((s) => s.instructions), own = [before.map((t) => t.question), skills];
    const said = [before.map((t) => [t.question, (JSON.parse(t.picks) as Pick[]).map((p) => p.title), t.id < turn.id && t.answer ? plain(t) : '']), day(iso()), skills, (await deps.analysis.about({ publicOnly: true })).about];
    const { full } = await withFiles(had), seen = full.flatMap((l, i) => (isFile(l.wish) && l.ok && 'picture' in (l.data as object) ? i + 1 : []));
    const material = full.map((l) => [l.title, l.data]), proposed = await deps.proposals.make(answer.proposals ?? [], answer.scripts ?? [], { lookups: full, earlier: before.flatMap((t) => JSON.parse(t.lookups) as Lookup[]), material, said, own, isMine });
    const parts: Part[] = answer.parts.length || !proposed.list.length ? answer.parts : [{ kind: 'text', text: 'This is what I propose.', from: [] }];
    await finish(turn, stamp, {
      state: 'done', answer: JSON.stringify(checked(parts, material, said, seen)), proposals: JSON.stringify(proposed),
      // What a video of mine has now may be private too.
      private: turn.private || (proposed.list.some(isVideo) && (await deps.analytics.connection()).connected) ? 1 : 0,
    });
  }

  const hasFiles = (t: Row) => (JSON.parse(t.lookups) as Lookup[]).some((l) => isFile(l.wish));
  /** The end of a turn. A question with the text of my files in it goes now: they are kept in one place only. */
  async function finish(turn: Row, stamp: string, to: Partial<Row>) {
    const drop = hasFiles(turn);
    if (await put(turn.id, stamp, { ...to, ...(drop ? { job_id: null } : {}) }) && drop) await forgetJob(turn.job_id);
  }

  /** The next step of a turn that thinks, when there is one: the page asks for it every few seconds. */
  async function advance(turn: Row) {
    if (turn.state !== 'thinking' || turn.hidden) return;
    const job = turn.job_id === null ? null : await ai.read(turn.job_id);
    if (job?.state === 'waiting' || job?.state === 'working') return;
    const stamp = await claim(turn.id, 'thinking');
    if (!stamp) return;
    const now = (await rowOf(turn.id))!;
    if (now.job_id !== turn.job_id) return void await put(turn.id, stamp, {}); // another request was faster
    try {
      if (turn.job_id === null) return await begin(now, stamp);
      if (!job) return void await put(turn.id, stamp, { state: 'failed', error: 'The question to the AI is gone. Ask again.' });
      if (job.state === 'failed') return void await finish(now, stamp, { state: 'failed', error: job.error ?? 'The AI could not do this.' });
      await use(now, stamp, job.answer as AiAnswer);
    } catch (err) {
      await put(turn.id, stamp, {}); // the next look tries again
      throw err;
    }
  }

  /** The first question to the AI, or the one that could not be put last time. The files of the chat and what I picked with @ are there at once: they will be needed. */
  async function begin(turn: Row, stamp: string) {
    const picks: Pick[] = JSON.parse(turn.picks), had: Lookup[] = JSON.parse(turn.lookups); // had: a try that got no further
    const wishes = picks.filter((p) => p.id !== myId()).map((p): Wish => ({ ...NONE, name: p.kind === 'video' ? 'video' : 'channel-videos', id: p.id }));
    if (had.length) return ask(turn, stamp, had, turn.round);
    const attached = [...await files.ofChat(turn.chat_id)].filter(([id, all]) => id === turn.id || (id < turn.id && all.some((f) => f.kept))).flatMap(([, all]) => all);
    await ask(turn, stamp, [...attached.map((f) => ({ wish: { ...NONE, name: 'file', id: String(f.id) }, title: `File: ${f.name}`, ok: f.kept, data: null })), ...await lookUp(wishes)], turn.round);
  }

  /** Starts a turn from nothing. When a step fails now, the page's next look tries it again. */
  async function start(id: number) {
    const stamp = await claim(id, 'thinking'), turn = stamp && await rowOf(id);
    if (turn) await begin(turn, stamp).catch(async (err) => { await put(id, stamp, {}); throw err; });
  }

  /** Everything that can be picked with @: my videos, channels, then videos of competitors. */
  async function options(): Promise<PickOption[][]> {
    const [{ videos }, { channels }, counted, me] = await Promise.all([deps.optimize.list(), deps.channels.list(), deps.tracker.videos(), deps.channels.shown()]), mine = new Set(videos.map((v) => v.id));
    const n = (x: number | null) => (x === null ? 'hidden' : x.toLocaleString('en-US'));
    return [
      videos.map((v) => ({ kind: 'video' as const, id: v.id, title: v.title, detail: `My video, ${v.visibility === 'public' ? `${n(v.views)} views` : v.visibility}` })),
      [...(me ? [{ kind: 'channel' as const, id: me.id, title: me.title, detail: 'My channel' }] : []),
      ...channels.filter((c) => !c.isMine).map((c) => ({ kind: 'channel' as const, id: c.id, title: c.title, detail: `Competitor, ${n(c.subscribers)} subscribers` }))],
      counted.filter((v) => !mine.has(v.id) && v.channelId !== myId()).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).map((v) => ({ kind: 'video' as const, id: v.id, title: v.title, detail: `${v.channelTitle}, ${n(v.views)} views` })),
    ];
  }

  /** What I can pick with @, going by what I typed after it. */
  async function find(q: URLSearchParams): Promise<{ options: PickOption[] }> {
    const words = (q.get('q') ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    return { options: (await options()).flatMap((group) => group.filter((o) => words.every((w) => `${o.title} ${o.detail}`.toLowerCase().includes(w))).slice(0, FOUND)) };
  }

  async function picked(raw: unknown): Promise<Pick[]> {
    const given = (raw ?? []) as { kind: string; id: string }[];
    if (!Array.isArray(given) || given.length > MAX_PICKS || !given.every((p) => typeof p?.id === 'string')) throw new InputError(`picks must be a list of at most ${MAX_PICKS} videos or channels`);
    if (!given.length) return [];
    const all = (await options()).flat();
    return given.map(({ kind, id }) => {
      const found = all.find((o) => o.kind === kind && o.id === id);
      if (!found) throw new InputError('A video or channel you picked is gone. Pick it again.');
      return { kind: found.kind, id, title: found.title };
    });
  }

  /** My question, in a new chat or as the next one of `chat`. Null: I have no such chat. */
  async function say(chat: number | null, body: Record<string, unknown>, askedBy: string | null): Promise<Chat | null> {
    const question = text(body, 'text', MAX_ASK), mode = MODES.find((m) => m === (body.mode ?? 'regular'));
    if (!question) throw new InputError('Type a question.');
    if (!mode) throw new InputError(`mode must be ${MODES.join(' or ')}`);
    const channel = myChannel().id, picks = JSON.stringify(await picked(body.picks)), attached = files.given(body.files), project = chat === null ? await shelf.projectOf(body.project) : null, at = iso();
    if (chat !== null && (await turnsOf(chat)).at(-1)?.hidden) await stop(chat); // the connection ended while it worked: nobody can read that answer
    const made = await store.transaction(async (tx) => {
      const id = chat ?? (await tx.get<{ id: number }>('INSERT INTO chats (channel_id, title, project_id, made_at, used_at) VALUES ($1, $2, $3, $4, $4) RETURNING id', [channel, question.length > TITLE ? question.slice(0, TITLE - 1).trimEnd() + '…' : question, project, at]))!.id;
      // The update holds the chat's row, so two windows can't both ask.
      if (!await tx.run('UPDATE chats SET used_at = $1 WHERE id = $2 AND channel_id = $3', [at, id, channel])) return null;
      if (await tx.get("SELECT 1 FROM chat_turns WHERE chat_id = $1 AND state IN ('thinking', 'asks')", [id])) throw new InputError('The coach still works on your last question. Wait for the answer, or stop it first.');
      const turn = await tx.get<{ id: number }>("INSERT INTO chat_turns (chat_id, question, mode, picks, state, asked_by, asked_at) VALUES ($1, $2, $3, $4, 'thinking', $5, $6) RETURNING id", [id, question, mode, picks, askedBy, at]);
      await files.attach(tx, turn!.id, attached);
      return { chat: id, turn: turn!.id };
    });
    if (!made) return null;
    await start(made.turn).catch((err) => console.error(err)); // the question is kept, and the page's next look tries again
    return view(made.chat);
  }

  async function view(id: number): Promise<Chat | null> {
    const found = await store.get<Omit<ChatRow, 'shared'> & { share_token: string | null; shared_at: string; share_private: number }>(
      'SELECT id, title, used_at AS "usedAt", project_id AS "projectId", share_token, shared_at, share_private FROM chats WHERE id = $1 AND channel_id = $2', [id, myId()]);
    if (!found) return null;
    const { share_token: token, shared_at: at, share_private, ...chat } = found, attached = await files.ofChat(id);
    const rows = await turnsOf(id), jobs = await ai.several(rows.flatMap((t) => (t.state === 'thinking' && t.job_id !== null ? t.job_id : [])));
    const done = rows.filter((t) => t.state === 'done');
    const left = rows.some((t) => t.state === 'asks') ? (await deps.searches.limit()).left : null;
    return {
      ...chat, personal: { analytics: done.filter((t) => t.private === 1).length, files: done.filter((t) => t.personal && t.private === 0).length },
      share: token === null ? null : { token, at, private: share_private === 1, newer: done.filter((t) => !t.shown && (share_private === 1 || !t.personal)).length },
      turns: rows.map((t) => {
        const shut = t.hidden, wants: Wish[] = JSON.parse(t.wants), had: Lookup[] = shut ? [] : JSON.parse(t.lookups);
        return {
          id: t.id, question: t.question, mode: t.mode, picks: (JSON.parse(t.picks) as Pick[]).map((p) => (shut ? { ...p, title: null } : p)), files: attached.get(t.id) ?? [], state: shut && isOpen(t) ? 'done' : t.state, askedAt: t.asked_at,
          answer: shut || !t.answer ? null : JSON.parse(t.answer), error: shut && t.state !== 'gone' ? CONNECT : t.error,
          used: had.map((l, i) => ({ n: i + 1, title: l.title, page: isFile(l.wish) ? '' : lookups.page(l.wish), ok: l.ok })), wants: shut ? [] : wants.map(lookups.title), searchesLeft: t.state === 'asks' ? left : null,
          job: jobs.find((j) => j.id === t.job_id) ?? null, proposed: shut ? NO_PROPOSALS : deps.proposals.read(t.proposals),
        };
      }),
    };
  }

  /** One of my chats, with the next step of its last question done if there is one; null when I have none with this ID. */
  async function read(id: number): Promise<Chat | null> {
    const last = (await turnsOf(id)).at(-1);
    if (last) await advance(last);
    return view(id);
  }

  /** Stops the question the coach works on. */
  async function stop(id: number): Promise<Chat | null> {
    const last = (await turnsOf(id)).at(-1);
    if (last && await store.run("UPDATE chat_turns SET state = 'stopped', busy_at = NULL, wants = '[]' WHERE id = $1 AND state IN ('thinking', 'asks')", [last.id]) && last.job_id !== null) {
      await ai.cancel(last.job_id);
      if (hasFiles(last)) await forgetJob(last.job_id);
    }
    return view(id);
  }

  /** Asks the last question once more, from the start: the old answer goes. */
  async function again(id: number): Promise<Chat | null> {
    const last = (await turnsOf(id)).at(-1);
    if (!last) return null;
    if (deps.proposals.isBusy(last.proposals)) throw new InputError('A change you accepted is being made just now. Wait until it is done.');
    const fresh = await store.run(`UPDATE chat_turns SET state = 'thinking', job_id = NULL, round = 0, lookups = '[]', wants = '[]', proposals = $3, answer = NULL, error = NULL, private = 0, shown = 0, busy_at = NULL, asked_at = $1
      WHERE id = $2 AND state NOT IN ('thinking', 'asks') AND proposals = $4`, [iso(), last.id, JSON.stringify(NO_PROPOSALS), last.proposals]);
    if (fresh) {
      await forgetJob(last.job_id);
      await store.run('UPDATE chats SET used_at = $1 WHERE id = $2', [iso(), id]);
      await start(last.id).catch((err) => console.error(err));
    }
    return view(id);
  }

  /** My yes or no to the searches the coach asked for. */
  async function allow(id: number, { allowed }: Record<string, unknown>): Promise<Chat | null> {
    if (typeof allowed !== 'boolean') throw new InputError('allowed must be true or false');
    const last = (await turnsOf(id)).at(-1);
    if (last?.hidden) throw new NoAccessError(CONNECT);
    const stamp = last?.state === 'asks' ? await claim(last.id, 'asks') : null;
    if (last && stamp) {
      const wants: Wish[] = JSON.parse(last.wants), had: Lookup[] = JSON.parse(last.lookups);
      try {
        const found = allowed ? await lookUp(wants) : wants.map((wish) => ({ wish, title: lookups.title(wish), ok: false, data: REFUSED }));
        await ask(last, stamp, [...had, ...found], last.round + 1);
      } catch (err) {
        await put(last.id, stamp, {}); // it asks again; what was searched is free by then
        throw err;
      }
    }
    return view(id);
  }

  /** My yes or no to proposals of one answer. */
  async function decide(id: number, body: Record<string, unknown>): Promise<Chat | null> {
    const all = await turnsOf(id), turn = all.find((t) => t.id === body.turn);
    if (!all.length) return null;
    if (turn?.state !== 'done') throw new InputError('This answer is gone. Load the page again.');
    if (turn.hidden) throw new NoAccessError(CONNECT);
    await deps.proposals.decide(turn.id, body);
    return view(id);
  }

  /** Deletes a chat with its questions to the AI. */
  const remove = (id: number) => store.transaction(async (tx) => {
    const jobs = await tx.all<{ job_id: number }>('SELECT t.job_id FROM chat_turns t JOIN chats c ON c.id = t.chat_id WHERE c.id = $1 AND c.channel_id = $2 AND t.job_id IS NOT NULL', [id, myId()]);
    if (!await tx.run('DELETE FROM chats WHERE id = $1 AND channel_id = $2', [id, myId()])) return false;
    for (const { job_id } of jobs) await tx.run('DELETE FROM ai_jobs WHERE id = $1', [job_id]);
    return true;
  });

  /** Answers with my Analytics in them go with the connection; my questions stay. */
  const forgetPrivate = (tx: Queries, channelId: string) => tx.run(`UPDATE chat_turns SET ${FORGOTTEN} WHERE private = 1 AND chat_id IN (SELECT id FROM chats WHERE channel_id = $1)`, [channelId]);

  return { say, read, stop, again, allow, decide, remove, find, forgetPrivate };
}

export type Coach = ReturnType<typeof createCoach>;
