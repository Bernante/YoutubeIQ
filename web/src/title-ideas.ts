import type { JobView } from '../../server/ai-jobs.ts';
import type { TitlesAnswer } from '../../server/ai-tools.ts';
import { scoreTitle, words } from '../../server/title-score.ts';

/**
 * What the drawer shows of a video's questions for title ideas (the newest first): every idea once and without the avoided
 * ones, those of the newest answer first and each answer's best first, scored for the search phrase typed now; the newest
 * review of a title; and the question still open.
 */
export function inDrawer(jobs: JobView[], avoided: string[], phrase: string) {
  const answers = jobs.filter((j) => j.state === 'done').map((j) => j.answer as TitlesAnswer);
  const seen = new Set(avoided.map(words));
  const ideas = answers.flatMap((a) => a.titles.map((idea) => ({ ...idea, ...scoreTitle(idea.title, phrase.trim()) })).sort((x, y) => y.score - x.score))
    .filter(({ title }) => !seen.has(words(title)) && seen.add(words(title)));
  return { ideas, review: answers.find((a) => a.works), open: jobs.find((j) => j.state === 'waiting' || j.state === 'working') };
}
