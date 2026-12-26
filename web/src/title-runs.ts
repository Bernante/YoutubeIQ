import type { VideoType } from '../../server/ai-tools.ts';
import type { TitleRun } from '../../server/title-runs.ts';

/** What is in the form. `video`: the link typed, only used with `from: 'video'`. */
export type RunForm = { from: 'idea' | 'video'; idea: string; video: string; type: VideoType; phrase: string; channels: string[] };

export const MAX_IDEA = 15_000, MAX_CHANNELS = 5; // what the server takes
const MAX_FAVOURITES = 20, MAX_PREVIOUS = 50;

/** The ID in a YouTube link or a bare ID, to show the video before anything is asked; the server checks it. */
export const videoIn = (link: string) => /^(?:.*(?:[?&]v=|youtu\.be\/|\/shorts\/|\/live\/|\/embed\/))?([\w-]{11})(?:[?&#/].*)?$/.exec(link.trim())?.[1] ?? null;

/** The form a run was asked with; `followed`: the channels that can still be a reference. */
export const formOf = (run: TitleRun, followed: string[]): RunForm => ({
  from: run.remix ? 'video' : 'idea', idea: run.idea ?? '', video: run.remix ? 'https://www.youtube.com/watch?v=' + run.remix.id : '', type: run.type, phrase: run.phrase ?? '',
  channels: run.channels.filter((id) => followed.includes(id)),
});

/** What the next run takes along from earlier ones about the same idea or video. `open`: one of them still waits for its answer. */
export function earlier(runs: TitleRun[], form: RunForm) {
  const id = form.from === 'video' ? videoIn(form.video) : null;
  const same = runs.filter((r) => (r.idea ?? '') === form.idea.trim() && (r.remix?.id ?? null) === id);
  return {
    favourites: [...new Set(same.flatMap((r) => r.favourites))].slice(0, MAX_FAVOURITES),
    previousTitles: same.flatMap((r) => r.titles ?? []).map((t) => t.title).slice(0, MAX_PREVIOUS),
    open: same.some((r) => r.job?.state === 'waiting' || r.job?.state === 'working'),
  };
}
