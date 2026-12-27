import { plainTags, type VideoType } from './ai-tools.ts';
import { MANILA } from './best-time.ts';
import { CHANNEL_ID, InputError, type Channels } from './channels.ts';
import { DESCRIPTION, isPlain, type Wish } from './coach-lookups.ts';
import { checked, DONT_HAVE } from './coach-rules.ts';
import type { createDrafts } from './drafts.ts';
import { madeUpFigure } from './idea-rules.ts';
import type { MyChannel } from './my-channel.ts';
import { isVideo, type Change, type Proposal, type Proposed } from './proposal-rules.ts';
import { MAX_SCRIPT, writeScript, type Fact } from './script-text.ts';
import type { Scripts } from './scripts.ts';
import type { Store } from './store.ts';
import { copying } from './title-score.ts';
import { asTime, type Published } from './video-editor.ts';
import { changedFields, problems, sameField, toPublish, type Details, type Field } from './video-text.ts';

/** What the AI proposes, before our code has looked at it. */
export type Raw = { kind: Exclude<Change['kind'], 'script'>; id: string; title: string; text: string; tags: string[]; date: string; why: string; from: number[] };
export type RawScript = { title: string; type: VideoType; parts: { name: string; text: string }[]; facts: Fact[] };
type Found = { wish: Wish; ok: boolean; data: unknown };
/**
 * `material`: the lookups as the answer numbers them. `said`: all that was said in this chat. `own`: only my own words. `earlier`: the
 * lookups of the whole chat, whose titles of others may not be copied.
 */
type Context = { lookups: Found[]; earlier: Found[]; material: unknown[]; said: unknown; own: unknown; isMine: (w: Wish) => boolean };

const NAMES: Record<Change['kind'], string> = { title: 'A new title', description: 'A new description', tags: 'New tags', calendar: 'A calendar entry', competitor: 'A channel to track', script: 'A script' };
const BUSY_MS = 2 * 60_000; // longer than a request may take on Vercel: whoever worked on it is gone
const INTERRUPTED = 'This was interrupted. Look whether it is done already before you accept it again.';
const EARLIER = 300; // characters of a proposal from further back that the AI gets again

/** All titles in the data of a lookup. */
function titlesIn(data: unknown): string[] {
  if (!data || typeof data !== 'object') return [];
  return Object.entries(data).flatMap(([key, x]) => (/title$/i.test(key) && typeof x === 'string' ? [x] : titlesIn(x)));
}

/** What I may read of an error; the rest goes to the server's log. */
function reason(err: unknown): string {
  if (isPlain(err)) return err.message || 'The Google connection of your channel is needed: see Channel Settings.';
  console.error(err);
  return 'This did not work just now. Try again.';
}

/** The changes the coach proposes. The AI only names them; our code checks them, and only my click makes them (DECISIONS #57). */
export function createCoachProposals(deps: {
  store: Store; myChannel: MyChannel; channels: Channels; drafts: ReturnType<typeof createDrafts>; scripts: Scripts; publish: (id: string, body: Record<string, unknown>) => Promise<Published>; now: () => Date;
}) {
  const { store } = deps;
  const iso = () => deps.now().toISOString();

  /** What the AI proposed as I see it: with what is there now, and without what could not be done or should not. */
  async function make(raw: Raw[], scripts: RawScript[], { lookups, earlier, material, said, own, isMine }: Context): Promise<Proposed> {
    const list: Proposal[] = [], leftOut: string[] = [], opened = new Map<string, Promise<{ before: Details; noLanguage: boolean }>>();
    const mine = JSON.stringify([own, lookups.filter((l) => l.wish.name === 'file').map((l) => l.data)]).replace(/\\[nrt]/g, ' ').replaceAll('\\"', '"');
    // A video lookup names the channel only when it is somebody else's.
    const others = earlier.filter((l) => l.ok && l.wish.name !== 'file' && (!isMine(l.wish) || (l.wish.name === 'video' && 'channel' in (l.data as object)))).flatMap((l) => titlesIn(l.data));
    /** What the video has now (1 unit, once for all its proposals). */
    const open = (id: string) => {
      const now = opened.get(id) ?? deps.myChannel.forEdit(id).then(({ snippet: { title, description, tags, defaultAudioLanguage } }) => ({ before: { title, description, tags }, noLanguage: !defaultAudioLanguage }));
      opened.set(id, now);
      return now;
    };
    const add = (change: Change, why = '') => list.push({ ...change, id: crypto.randomUUID(), why, state: 'open', at: null, note: null, made: null });

    /** Throws an InputError with the reason when a text says something it can't. */
    function check(text: string, now: string) {
      if (copying(others, [mine, now])(text)) throw new InputError("it had somebody else's title in it.");
      if (madeUpFigure(mine + '\n' + now)(text)) throw new InputError('it had a result, an amount or a percentage you never told the coach.');
    }

    /** One proposal as our code allows it; an InputError says why not. */
    async function allowed(p: Raw): Promise<Change> {
      if (p.kind === 'calendar') {
        const to = { title: p.title.trim(), description: p.text.trim() }, [problem] = problems({ ...to, tags: [] });
        if (problem) throw new InputError(problem.text);
        check(`${to.title}\n${to.description}`, '');
        const time = p.date.trim().replace(' ', 'T'), plannedAt = asTime(time + '+08:00', 'Its date'); // days and times are those of Manila (#38)
        if (new Date(Date.parse(plannedAt) + MANILA).toISOString().slice(0, 16) !== time.slice(0, 16)) throw new InputError('its date does not exist.');
        if (plannedAt <= iso()) throw new InputError('its time is over already.');
        return { kind: 'calendar', to: { ...to, plannedAt } };
      }
      if (p.kind === 'competitor') {
        if (!CHANNEL_ID.test(p.id)) throw new InputError('the coach did not say which channel.');
        if (list.some((x) => x.kind === 'competitor' && x.channel.id === p.id)) throw new InputError('it was there twice.');
        const { channel: { id, title, subscribers, isMine }, tracked } = await deps.channels.lookUp(p.id);
        if (isMine || tracked) throw new InputError(isMine ? 'it is your own channel.' : `you track ${title} already.`);
        return { kind: 'competitor', channel: { id, title, subscribers } };
      }
      const field: Field = p.kind;
      if (!/^[\w-]{11}$/.test(p.id)) throw new InputError('the coach did not say for which video.');
      if (list.some((x) => x.kind === field && x.video === p.id)) throw new InputError('there was one for this video already.');
      const had = lookups.find((l) => l.ok && l.wish.name === 'video' && l.wish.id === p.id)?.data as Details | undefined;
      if (field !== 'title' && !had) throw new InputError('the coach had not read what the video has now. Ask it to look at the video first.');
      const { before, noLanguage } = await open(p.id);
      // The AI wrote from what it had read, which can be hours ago: what somebody added since would go without a word.
      if (had && !sameField({ ...before, description: before.description.slice(0, DESCRIPTION) }, had, field)) throw new InputError('the video was changed on YouTube while the coach worked. Ask again.');
      const value = { title: p.title, description: p.text.trimEnd(), tags: plainTags(p.tags) }[field];
      const wanted = toPublish(before, { ...before, [field]: value }), [problem] = problems(wanted);
      if (problem) throw new InputError(problem.text);
      if (!changedFields(before, wanted).length) throw new InputError('the video has exactly that already.');
      if (field !== 'title' && !wanted[field].length) throw new InputError('it was empty.');
      if (field !== 'tags') check(wanted[field], `${before.title}\n${before.description}`);
      return { kind: field, video: p.id, before, noLanguage, to: { [field]: wanted[field] } };
    }

    for (const p of raw) {
      try {
        const [why] = checked([{ kind: 'text', text: p.why, from: p.from }], material, said).parts;
        add(await allowed(p), why.text === DONT_HAVE ? '' : why.text);
      } catch (err) { leftOut.push(`${NAMES[p.kind]} was left out: ${reason(err)}`); }
    }
    for (const { title, type, parts, facts } of scripts) {
      const text = writeScript(parts, facts, { sources: mine, reference: '' });
      if (!text || text.length > MAX_SCRIPT) leftOut.push(`A script was left out: it was ${text ? 'too long' : 'empty'}.`);
      else add({ kind: 'script', to: { title: title.trim(), type, text } });
    }
    return { list, leftOut };
  }

  const stale = () => new Date(deps.now().getTime() - BUSY_MS).toISOString();
  const isOpen = (p: Proposal) => p.state === 'open' || (p.state === 'busy' && p.at! < stale());
  const read = (json: string): Proposed => {
    const { list, leftOut } = JSON.parse(json) as Proposed;
    return { list: list.map((p) => (p.state === 'busy' && isOpen(p) ? { ...p, state: 'open', at: null, note: INTERRUPTED } : p)), leftOut };
  };

  /** Changes proposals of an answer; two windows at once can't undo each other's. An answer that is gone changes nothing. */
  async function change(turn: number, to: (p: Proposal) => Proposal): Promise<Proposal[]> {
    for (;;) {
      const row = await store.get<{ proposals: string }>("SELECT proposals FROM chat_turns WHERE id = $1 AND state = 'done'", [turn]);
      if (!row) return [];
      const { list, leftOut } = JSON.parse(row.proposals) as Proposed, next = list.map(to);
      if (await store.run("UPDATE chat_turns SET proposals = $1 WHERE id = $2 AND state = 'done' AND proposals = $3", [JSON.stringify({ list: next, leftOut }), turn, row.proposals])) return next;
    }
  }

  /** Publishes these changes of one video together, unless one of the fields was changed on YouTube since the coach read it. */
  async function publish(video: string, before: Details, to: Partial<Details>) {
    const fields = Object.keys(to) as Field[];
    let opened = before;
    for (let i = 0; i < 3; i++) {
      const wanted = { ...opened, ...to };
      if (!changedFields(opened, wanted).length) return; // an earlier try did arrive, only its answer got lost
      const { published, now } = await deps.publish(video, { opened, wanted });
      if (published) return;
      const theirs = fields.filter((f) => !sameField(now, before, f) && !sameField(now, { ...now, ...to }, f));
      if (theirs.length) throw new InputError(`Nothing was changed: the ${theirs.join(' and the ')} of this video changed on YouTube after the coach read it. Ask the coach again.`);
      opened = now; // another field changed there: it stays as it is now
    }
    throw new InputError('Nothing was changed: this video keeps changing on YouTube. Try again later.');
  }

  /** Does one accepted thing. Gives the ID of the draft or script that came of it. */
  async function run(p: Proposal): Promise<number | null> {
    if (p.kind === 'calendar') {
      const { plannedAt, ...texts } = p.to;
      if (plannedAt <= iso()) throw new InputError('Its time is over. Ask the coach for another one.');
      return (await deps.drafts.save(null, { draft: { ...texts, tags: [] }, idea: true, plannedAt })).id;
    }
    if (p.kind === 'competitor') await deps.channels.add(p.channel.id);
    return p.kind === 'script' ? deps.scripts.add({ idea: p.to.title, type: p.to.type, text: p.to.text }) : null;
  }

  /** My decision on the proposals `ids` of an answer, after a page that showed them: `accept`, `reject`, or `reopen` rejected ones. One that fails stays open and says why. */
  async function decide(turn: number, { ids, what }: Record<string, unknown>) {
    if (!Array.isArray(ids) || !ids.length || !ids.every((x) => typeof x === 'string')) throw new InputError('ids must be a list of proposals');
    if (what !== 'accept' && what !== 'reject' && what !== 'reopen') throw new InputError('what must be accept, reject or reopen');
    const chosen = new Set(ids);
    if (what !== 'accept') {
      const [from, to] = what === 'reject' ? [isOpen, 'rejected' as const] : [(p: Proposal) => p.state === 'rejected', 'open' as const];
      return void await change(turn, (p) => (chosen.has(p.id) && from(p) ? { ...p, state: to, at: to === 'open' ? null : iso(), note: null } : p));
    }
    // Taken first, so two windows never do the same one twice.
    const stamp = `${iso()}#${crypto.randomUUID()}`;
    const taken = (await change(turn, (p) => (chosen.has(p.id) && isOpen(p) ? { ...p, state: 'busy', at: stamp, note: null } : p))).filter((p) => p.at === stamp);
    const groups = Map.groupBy(taken, (p) => (isVideo(p) ? p.video : p.id));
    for (const group of groups.values()) {
      let done: Pick<Proposal, 'state' | 'at' | 'note' | 'made'>;
      try {
        const [first] = group;
        const made = isVideo(first) ? (await publish(first.video, first.before, Object.assign({}, ...group.map((p) => (isVideo(p) ? p.to : {})))), null) : await run(first);
        done = { state: 'accepted', at: iso(), note: null, made };
      } catch (err) { done = { state: 'open', at: null, note: reason(err), made: null }; }
      await change(turn, (p) => (p.at === stamp && group.some((g) => g.id === p.id) ? { ...p, ...done } : p));
    }
  }

  /** Whether something I accepted is being done just now. */
  const isBusy = (json: string) => read(json).list.some((p) => p.state === 'busy');

  /** Earlier proposals for the AI, so I can ask for another try: whole from the last answer, else their beginning. */
  function forAi(json: string, whole: boolean) {
    const { list } = read(json), cut = (text: string) => (whole ? text : text.slice(0, EARLIER));
    if (!list.length) return {};
    return { proposals: list.map((p) => {
      const about = { kind: p.kind, owner: p.state === 'open' ? 'has not decided' : p.state };
      if (isVideo(p)) return { ...about, video: { id: p.video, title: p.before.title }, new: cut(String(Object.values(p.to)[0])) };
      if (p.kind === 'competitor') return { ...about, channel: p.channel.title };
      return { ...about, title: p.to.title, new: cut(p.kind === 'script' ? p.to.text : p.to.description) };
    }) };
  }

  return { make, read, isBusy, decide, forAi };
}

export type CoachProposals = ReturnType<typeof createCoachProposals>;
