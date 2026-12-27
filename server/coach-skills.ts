import { myChannel, myId } from './accounts.ts';
import { text } from './ai-tools.ts';
import { InputError } from './channels.ts';
import { MAX_SKILLS_ON, SKILL } from './coach-rules.ts';
import type { Queries, Store } from './store.ts';

const MAX_SKILLS = 100;
export type SkillText = { name: string; description: string; instructions: string };
export type Skill = SkillText & { id: number; on: boolean; version: number; changedAt: string };
export type SkillVersion = SkillText & { version: number; changedAt: string };

const COLUMNS = 'id, name, description, instructions, is_on = 1 AS "on", version, changed_at AS "changedAt"';

/** My own skills: how I want the coach to do something. The ones that are on go along with every question. */
export function createCoachSkills({ store, now }: { store: Store; now: () => Date }) {
  const list = async () => ({ skills: await store.all<Skill>(`SELECT ${COLUMNS} FROM coach_skills WHERE channel_id = $1 ORDER BY lower(name), id`, [myId()]) });

  const active = () => store.all<SkillText>('SELECT name, description, instructions FROM coach_skills WHERE channel_id = $1 AND is_on = 1 ORDER BY id', [myId()]);

  function skillText(body: Record<string, unknown>): SkillText {
    const name = text(body, 'name', SKILL.name), description = text(body, 'description', SKILL.description), instructions = text(body, 'instructions', SKILL.instructions);
    if (!name || !description || !instructions) throw new InputError('A skill needs a name, a description of when to use it, and instructions.');
    return { name, description, instructions };
  }

  async function room(tx: Queries) {
    await tx.run("SELECT pg_advisory_xact_lock(hashtext('coach_skills' || $1))", [myId()]); // two windows can't both take the last place
    const { n } = (await tx.get<{ n: number }>('SELECT count(*)::int AS n FROM coach_skills WHERE channel_id = $1 AND is_on = 1', [myId()]))!;
    return n < MAX_SKILLS_ON;
  }

  /** A new skill; it is on, when there is room. */
  const add = (body: Record<string, unknown>): Promise<Skill> => store.transaction(async (tx) => {
    const { name, description, instructions } = skillText(body), on = await room(tx);
    if ((await tx.get<{ n: number }>('SELECT count(*)::int AS n FROM coach_skills WHERE channel_id = $1', [myId()]))!.n >= MAX_SKILLS) throw new InputError(`You have ${MAX_SKILLS} skills. Delete one first.`);
    return (await tx.get<Skill>(`INSERT INTO coach_skills (channel_id, name, description, instructions, is_on, version, changed_at) VALUES ($1, $2, $3, $4, $5, 1, $6) RETURNING ${COLUMNS}`,
      [myChannel().id, name, description, instructions, on ? 1 : 0, now().toISOString()]))!;
  });

  /** New words for a skill (`seen`: the version they were written over; the one before is kept), or only { on }. Null: no such skill. */
  const change = (id: number, body: Record<string, unknown>): Promise<Skill | null> => store.transaction(async (tx) => {
    const old = await tx.get<Skill>(`SELECT ${COLUMNS} FROM coach_skills WHERE id = $1 AND channel_id = $2 FOR UPDATE`, [id, myId()]);
    if (!old) return null;
    if (typeof body.on === 'boolean') {
      if (body.on && !old.on && !await room(tx)) throw new InputError(`At most ${MAX_SKILLS_ON} skills can be on, because all of them go along with every question. Turn one off first.`);
      return (await tx.get<Skill>(`UPDATE coach_skills SET is_on = $1 WHERE id = $2 RETURNING ${COLUMNS}`, [body.on ? 1 : 0, id]))!;
    }
    const to = skillText(body);
    if (body.seen !== old.version) throw new InputError('This skill was changed in another window. Copy your text, then open the skill again.');
    if (to.name === old.name && to.description === old.description && to.instructions === old.instructions) return old;
    await tx.run('INSERT INTO coach_skill_versions (skill_id, version, name, description, instructions, changed_at) VALUES ($1, $2, $3, $4, $5, $6)', [id, old.version, old.name, old.description, old.instructions, old.changedAt]);
    return (await tx.get<Skill>(`UPDATE coach_skills SET name = $1, description = $2, instructions = $3, version = version + 1, changed_at = $4 WHERE id = $5 RETURNING ${COLUMNS}`,
      [to.name, to.description, to.instructions, now().toISOString(), id]))!;
  });

  const remove = async (id: number) => await store.run('DELETE FROM coach_skills WHERE id = $1 AND channel_id = $2', [id, myId()]) > 0;

  /** What a skill said before, the newest first. */
  const versions = async (id: number) => ({ versions: await store.all<SkillVersion>(`SELECT v.version, v.name, v.description, v.instructions, v.changed_at AS "changedAt"
    FROM coach_skill_versions v JOIN coach_skills s ON s.id = v.skill_id WHERE s.id = $1 AND s.channel_id = $2 ORDER BY v.version DESC`, [id, myId()]) });

  return { list, active, add, change, remove, versions };
}

export type CoachSkills = ReturnType<typeof createCoachSkills>;
