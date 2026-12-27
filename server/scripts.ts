import { myChannel, myId } from './accounts.ts';
import type { AiJobs, JobView, Question } from './ai-jobs.ts';
import { SHAPES, text as given, type ScriptAnswer, type VideoType } from './ai-tools.ts';
import { InputError } from './channels.ts';
import { CHANGES, LENGTHS, MAX_EXAMPLES, MAX_SCRIPT, MAX_STYLE, voiceVersion } from './script-text.ts';
import type { Store } from './store.ts';

const SHOWN = 50, MAX_SHOWN = 10_000;
const MAX_NAME = 60, MAX_DETAIL = 100;
const HOWS = ['edited', 'restored', ...CHANGES] as const;

/** What a script was asked with. `reference`: its title is null 30 days later (DECISIONS #7). */
export type ScriptInput = { idea: string; sources: string; type: VideoType; seconds: number; tone: string; profileId: number | null; reference: { id: string; title: string | null } | null };
/** `detail`: the tone or keyword of a change, or the number of the version that was put back. */
export type Version = { number: number; how: 'written' | (typeof HOWS)[number]; detail: string; madeAt: string };
/** `text`: the newest version; null until the AI has written one, and `job` then tells how it is going. `change`: the one asked for a part, until it is used or dropped. */
export type Script = ScriptInput & { id: number; madeAt: string; versions: Version[]; text: string | null; job: JobView | null; change: JobView | null };
export type ScriptRow = Pick<Script, 'id' | 'idea' | 'type' | 'seconds' | 'madeAt'> & { versions: number };
export type StyleProfile = { id: number; name: string; tone: string; examples: string };

type Row = {
  id: number; /** null: the coach wrote it. */ job_id: number | null; idea: string; sources: string; type: VideoType; seconds: number; tone: string; profile_id: number | null;
  reference_id: string | null; reference_title: string | null; change_job_id: number | null; made_at: string;
};

const nearest = (lengths: readonly number[], seconds: number) => lengths.reduce((best, x) => (Math.abs(x - seconds) < Math.abs(best - seconds) ? x : best));

/** A text field of the request, trimmed; empty when it is missing. */
const field = (body: Record<string, unknown>, key: string, max: number) => given(body, key, max) ?? '';

/** My scripts with all their versions, and my style profiles. */
export function createScripts(deps: { store: Store; ai: AiJobs; now: () => Date }) {
  const { store, ai } = deps;
  const iso = () => deps.now().toISOString();

  /** A script the AI was just asked for. Gives its ID. */
  const keep = async (jobId: number, s: ScriptInput) => (await store.get<{ id: number }>(
    `INSERT INTO scripts (channel_id, job_id, idea, sources, type, seconds, tone, profile_id, reference_id, reference_title, made_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
    [myChannel().id, jobId, s.idea, s.sources, s.type, s.seconds, s.tone, s.profileId, s.reference?.id ?? null, s.reference?.title ?? null, iso()]))!.id;

  /** A script the coach wrote in a chat, as one of the lengths the Script Writer knows. Gives its ID. */
  const add = (s: { idea: string; type: VideoType; text: string }) => store.transaction(async (tx) => {
    const { id } = (await tx.get<{ id: number }>("INSERT INTO scripts (channel_id, idea, sources, type, seconds, tone, made_at) VALUES ($1, $2, '', $3, $4, '', $5) RETURNING id",
      [myChannel().id, s.idea, s.type, nearest(LENGTHS[s.type], voiceVersion(s.text).seconds), iso()]))!;
    await tx.run("INSERT INTO script_versions (script_id, number, how, detail, text, made_at) VALUES ($1, 1, 'written', '', $2, $3)", [id, s.text, iso()]);
    return id;
  });

  /** Copies what the AI wrote into its scripts, everybody's: the questions are deleted after 30 days. */
  async function settle() {
    const written = await store.all<{ id: number; input: string; answer: string }>(`SELECT s.id, j.input, j.answer FROM scripts s JOIN ai_jobs j ON j.id = s.job_id
      WHERE j.state = 'done' AND NOT EXISTS (SELECT 1 FROM script_versions v WHERE v.script_id = s.id)`);
    for (const { id, input, answer } of written) {
      const { text } = SHAPES.script(JSON.parse(answer), (JSON.parse(input) as Question).data) as ScriptAnswer;
      // The script may have been deleted since.
      await store.run(`INSERT INTO script_versions (script_id, number, how, detail, text, made_at)
        SELECT id, 1, 'written', '', $2, $3 FROM scripts WHERE id = $1 ON CONFLICT DO NOTHING`, [id, text, iso()]);
    }
  }

  /** My channel's scripts, the newest first. `more`: there are older ones. */
  async function list(params: URLSearchParams): Promise<{ scripts: ScriptRow[]; more: boolean }> {
    const show = Number(params.get('show') ?? SHOWN);
    if (!Number.isInteger(show) || show < 1 || show > MAX_SHOWN) throw new InputError(`show must be a whole number from 1 to ${MAX_SHOWN}`);
    await settle();
    const rows = await store.all<Row & { versions: number }>(`SELECT s.*, (SELECT count(*)::int FROM script_versions v WHERE v.script_id = s.id) AS versions
      FROM scripts s WHERE channel_id = $1 ORDER BY id DESC LIMIT $2`, [myId(), show + 1]);
    return { scripts: rows.slice(0, show).map((r) => ({ id: r.id, idea: r.idea, type: r.type, seconds: r.seconds, madeAt: r.made_at, versions: r.versions })), more: rows.length > show };
  }

  const find = (id: number) => store.get<Row>('SELECT * FROM scripts WHERE id = $1 AND channel_id = $2', [id, myId()]);

  /** One of my scripts; null when I have none with this ID. */
  async function read(id: number): Promise<Script | null> {
    await settle();
    const r = await find(id);
    if (!r) return null;
    const versions = await store.all<Version>('SELECT number, how, detail, made_at AS "madeAt" FROM script_versions WHERE script_id = $1 ORDER BY number DESC', [id]);
    const jobs = await ai.several([...(versions.length || r.job_id === null ? [] : [r.job_id]), ...(r.change_job_id === null ? [] : [r.change_job_id])]);
    const job = (jobId: number | null) => jobs.find((j) => j.id === jobId) ?? null;
    return {
      id, madeAt: r.made_at, idea: r.idea, sources: r.sources, type: r.type, seconds: r.seconds, tone: r.tone, profileId: r.profile_id,
      reference: r.reference_id ? { id: r.reference_id, title: r.reference_title } : null,
      versions, text: versions.length ? await textOf(id, versions[0].number) : null, job: versions.length ? null : job(r.job_id), change: job(r.change_job_id),
    };
  }

  /** The text of one version of my script; null when there is none. */
  const textOf = async (id: number, number: number) => (await store.get<{ text: string }>(
    'SELECT v.text FROM script_versions v JOIN scripts s ON s.id = v.script_id WHERE s.id = $1 AND s.channel_id = $2 AND v.number = $3', [id, myId(), number]))?.text ?? null;

  /** Saves a new version on top of the one the page has (`seen`); null when the script is gone. The same text again makes none. */
  async function save(id: number, body: Record<string, unknown>): Promise<Script | null> {
    const how = HOWS.find((h) => h === body.how), { text, seen } = body, detail = field(body, 'detail', MAX_DETAIL);
    if (!how) throw new InputError(`how must be one of ${HOWS.join(', ')}`);
    if (typeof text !== 'string' || !text.trim()) throw new InputError('A script needs some text.');
    if (text.length > MAX_SCRIPT) throw new InputError(`This script is too long: at most ${MAX_SCRIPT.toLocaleString('en-US')} characters.`);
    if (!Number.isSafeInteger(seen)) throw new InputError('Send "seen": the number of the version the page has.');
    const now = await read(id);
    if (!now) return null;
    if (now.versions[0]?.number !== seen) throw new InputError('This script was changed in another window. Copy your text, then load the page again.');
    const change = (CHANGES as readonly string[]).includes(how);
    if (now.text !== text) {
      const added = await store.run('INSERT INTO script_versions (script_id, number, how, detail, text, made_at) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING',
        [id, (seen as number) + 1, how, detail, text, iso()]);
      if (!added) throw new InputError('This script was changed in another window just now. Copy your text, then load the page again.');
    }
    if (change) await store.run('UPDATE scripts SET change_job_id = NULL WHERE id = $1', [id]); // it is in the text now
    return read(id);
  }

  /** Deletes the question of a change nobody wants any more, so it doesn't use the AI either. False: I have no such script. */
  async function dropChange(id: number): Promise<boolean> {
    const r = await find(id);
    if (!r) return false;
    await store.transaction(async (tx) => {
      await tx.run('UPDATE scripts SET change_job_id = NULL WHERE id = $1 AND change_job_id = $2', [id, r.change_job_id]);
      await tx.run('DELETE FROM ai_jobs WHERE id = $1', [r.change_job_id]);
    });
    return true;
  }

  /** Notes the change just asked for, in the place of `before`, a failed one. Of two windows that ask at once only the first gets it. */
  async function noteChange(id: number, jobId: number, before: number | null) {
    if (await store.run(`UPDATE scripts s SET change_job_id = $1 WHERE id = $2 AND channel_id = $3
      AND (change_job_id = $4 OR change_job_id IS NULL OR NOT EXISTS (SELECT 1 FROM ai_jobs j WHERE j.id = s.change_job_id))`, [jobId, id, myId(), before])) return;
    await store.run('DELETE FROM ai_jobs WHERE id = $1', [jobId]);
    throw new InputError('Another change of this script is still open. Use it or drop it first.');
  }

  /** Deletes a script with its versions and questions. False: I have no such script. */
  async function remove(id: number): Promise<boolean> {
    const r = await find(id);
    if (!r) return false;
    await store.transaction(async (tx) => {
      await tx.run('DELETE FROM scripts WHERE id = $1', [id]);
      await tx.run('DELETE FROM ai_jobs WHERE id = $1 OR id = $2', [r.job_id, r.change_job_id]);
    });
    return true;
  }

  const PROFILE = 'id, name, tone, examples';
  const profiles = () => store.all<StyleProfile>(`SELECT ${PROFILE} FROM style_profiles WHERE channel_id = $1 ORDER BY lower(name), id`, [myId()]);
  const profile = (id: number) => store.get<StyleProfile>(`SELECT ${PROFILE} FROM style_profiles WHERE channel_id = $1 AND id = $2`, [myId(), id]);

  /** Makes a style profile, or changes the one with this ID; undefined when I have none with it. */
  async function setProfile(id: number | null, body: Record<string, unknown>): Promise<StyleProfile | undefined> {
    const name = field(body, 'name', MAX_NAME), tone = field(body, 'tone', MAX_STYLE), examples = field(body, 'examples', MAX_EXAMPLES);
    if (!name) throw new InputError('Give the style a name.');
    if (!tone && !examples) throw new InputError('Describe the tone, or paste an example.');
    return id === null
      ? store.get<StyleProfile>(`INSERT INTO style_profiles (channel_id, name, tone, examples, updated_at) VALUES ($1, $2, $3, $4, $5) RETURNING ${PROFILE}`, [myChannel().id, name, tone, examples, iso()])
      : store.get<StyleProfile>(`UPDATE style_profiles SET name = $1, tone = $2, examples = $3, updated_at = $4 WHERE id = $5 AND channel_id = $6 RETURNING ${PROFILE}`, [name, tone, examples, iso(), id, myId()]);
  }
  const removeProfile = async (id: number) => await store.run('DELETE FROM style_profiles WHERE id = $1 AND channel_id = $2', [id, myId()]) > 0;

  return { keep, add, settle, list, read, textOf, save, dropChange, noteChange, remove, profiles, profile, setProfile, removeProfile };
}

export type Scripts = ReturnType<typeof createScripts>;
