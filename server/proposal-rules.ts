// What the coach can propose, for the server and the page (DECISIONS #57). The web app reads this file too: nothing of Node.js here.
import type { VideoType } from './ai-tools.ts';
import { chaptersIn, linesWithLink, PUBLISH_UNITS, type Details, type Field } from './video-text.ts';

export const KINDS = ['title', 'description', 'tags', 'calendar', 'competitor'] as const;
export const MAX_PROPOSALS = 10;
/** YouTube units to look a channel up before it is tracked. */
const TRACK_UNITS = 1;

/** A change of one field of my video. `before`: all its texts when it was proposed. `noLanguage`: it has no spoken language set, so YouTube will set English. */
type VideoChange = { kind: Field; video: string; before: Details; noLanguage: boolean; to: Partial<Details> };
type Entry = { kind: 'calendar'; to: { title: string; description: string; plannedAt: string } };
type Rival = { kind: 'competitor'; channel: { id: string; title: string; subscribers: number | null } };
type Written = { kind: 'script'; to: { title: string; type: VideoType; text: string } };
export type Change = VideoChange | Entry | Rival | Written;
/**
 * `busy`: it is being done since `at`. `note`: why it could not be done. `made`: the draft or script that came of it.
 */
export type Proposal = Change & { id: string; why: string; state: 'open' | 'busy' | 'accepted' | 'rejected'; at: string | null; note: string | null; made: number | null };
/** `leftOut`: why our code dropped something the AI proposed. */
export type Proposed = { list: Proposal[]; leftOut: string[] };

export const isVideo = (p: Proposal): p is Proposal & VideoChange => 'video' in p;

/** YouTube units it costs to accept these: changes of one video are published together. */
export const unitsOf = (list: Proposal[]) => new Set(list.filter(isVideo).map((p) => p.video)).size * PUBLISH_UNITS
  + list.filter((p) => p.kind === 'competitor').length * TRACK_UNITS;

/** What a new description no longer has of the old one, which nobody but the owner can bring back. Null: nothing. */
export function lost(before: string, after: string): string | null {
  const links = linesWithLink(before).filter((l) => !after.includes(l)).length, chapters = chaptersIn(before).length > 0 && !chaptersIn(after).length;
  const what = [links && (links === 1 ? 'a line with a link' : `${links} lines with links`), chapters && 'the chapters'].filter(Boolean);
  return what.length ? `The new description no longer has ${what.join(' and ')} of the old one.` : null;
}
