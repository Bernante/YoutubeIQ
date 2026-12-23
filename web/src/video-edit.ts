import { changedFields, FIELDS, sameField, toPublish, type Details, type Field } from '../../server/video-text.ts';

/** A picture chosen as the new thumbnail; `url` shows it. */
export type NewPicture = { type: string; base64: string; url: string };
export type Draft = Details & { picture: NewPicture | null };
/** What is typed in the video's drawer, with the steps Undo goes back. */
export type Editing = { draft: Draft; past: Draft[]; typing: { field: string; at: number } | null };

const PAUSE_MS = 1000;

/** Editing from `draft` on: Undo never goes back past what YouTube has by now. */
export const restart = (draft: Draft): Editing => ({ draft, past: [], typing: null });
export const startEditing = (details: Details): Editing => restart({ ...pick(details), picture: null });

const pick = ({ title, description, tags }: Details): Details => ({ title, description, tags });

/** `change` as one step. Typing on in the same field within a second (`typedAt`) belongs to the step before. */
export function edit(now: Editing, change: Partial<Draft>, typedAt?: number): Editing {
  const field = Object.keys(change).join();
  const typing = typedAt === undefined ? null : { field, at: typedAt };
  const goesOn = typing && now.typing?.field === field && typing.at - now.typing.at < PAUSE_MS;
  return { draft: { ...now.draft, ...change }, past: goesOn ? now.past : [...now.past, now.draft], typing };
}

export const undo = (now: Editing): Editing => (now.past.length ? { draft: now.past.at(-1)!, past: now.past.slice(0, -1), typing: null } : now);

/** What Publish would change against `opened`, what YouTube has. */
export const changes = (opened: Details, draft: Draft): (Field | 'thumbnail')[] => [...changedFields(opened, toPublish(opened, draft)), ...(draft.picture ? ['thumbnail' as const] : [])];

/** The draft on top of what YouTube has by now: fields I changed stay mine, the others follow YouTube. */
export function rebase(opened: Details, draft: Draft, now: Details): Draft {
  const mine = Object.fromEntries(FIELDS.filter((f) => !sameField(opened, draft, f)).map((f) => [f, draft[f]]));
  return { ...pick(now), ...mine, picture: draft.picture };
}
