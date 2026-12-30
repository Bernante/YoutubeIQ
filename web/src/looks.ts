import type { Looks } from '../../server/video-looks.ts';
import type { Tone } from './score.ts';

type Change = Looks['changes'][number];

export const timeOf = (iso: string) => new Date(iso).toLocaleString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export const ABOUT_CHANGES = "Found by youtubeIQ's own view checks, 30 days and 20 changes of each kind back at most. Views per hour: up to 3 days after a change against up to 3 days before. Anything else that happened in those days counts too.";

export const changeName = ({ kind }: Pick<Change, 'kind'>) => (kind === 'title' ? 'New title' : 'New thumbnail');

/** What a change did to views per hour. */
export function effect({ vphChange }: Pick<Change, 'vphChange'>): { text: string; tone: Tone } {
  if (vphChange === null) return { text: 'Too few view checks or views to say what it did', tone: 'grey' };
  if (vphChange === 0) return { text: 'Views per hour the same after this change', tone: 'grey' };
  return { text: `Views per hour ${vphChange > 0 ? 'up' : 'down'} ${Math.abs(vphChange).toLocaleString('en-US')}% after this change`, tone: vphChange > 0 ? 'mint' : 'red' };
}

/** What to say when there is no change to show; null when there is one. */
export function noChanges({ changes, since }: Looks): string | null {
  if (changes.length) return null;
  if (!since.title) return "youtubeIQ hasn't looked at this video's title and thumbnail yet.";
  if (!since.thumbnail) return `No title change seen since ${timeOf(since.title)}. The thumbnail could not be read yet.`;
  return `No changes seen since ${timeOf(since.title > since.thumbnail ? since.title : since.thumbnail)}.`;
}

/** A video's thumbnails, newest first, with the name to save it under. `until`: when the next one replaced it; null: the one now. */
export function thumbnails(id: string, { changes, thumbnail }: Looks): { picture: string; until: string | null; file: string }[] {
  if (!thumbnail) return [];
  const all = [{ picture: thumbnail, until: null as string | null }, ...changes.filter((c) => c.kind === 'thumbnail').map((c) => ({ picture: c.before, until: c.changedAt }))];
  return all.map((it, i) => {
    const type = /^data:image\/(\w+)/.exec(it.picture)?.[1] ?? 'jpeg';
    return { ...it, file: `${id}-thumbnail-${all.length - i}.${type === 'jpeg' ? 'jpg' : type}` };
  });
}

/** "2 of 3: until Dec 28". */
export const placeText = (all: { until: string | null }[], at: number) => `${at + 1} of ${all.length}: ${all[at].until === null ? 'the thumbnail now' : `until ${timeOf(all[at].until)}`}`;
