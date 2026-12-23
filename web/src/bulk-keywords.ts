import type { KeywordScore } from '../../server/keywords.ts';
import { DEMAND_LABEL } from './keyword-filters.ts';

/** One keyword of a bulk search. `free`: scoring it costs no search; `error`: why it could not be scored just now. */
export type BulkRow = { keyword: string; words: number; score: KeywordScore | null; free: boolean; error: string | null };

/** Views per month as a number: 0 for a rarely searched keyword. */
export const demandOf = (score: KeywordScore) => (score.rare ? 0 : score.demand);

/** The best of each number among the scored keywords; null with fewer than two of them. */
export function bestOf(rows: BulkRow[]): { demand: number; competition: number; overall: number } | null {
  const scores = rows.flatMap((r) => r.score ?? []);
  if (scores.length < 2) return null;
  return {
    demand: Math.max(...scores.map(demandOf)),
    competition: Math.min(...scores.map((s) => s.competition)),
    overall: Math.max(...scores.map((s) => s.overall)),
  };
}

/** Every keyword for Export, header first; the note says why a number is missing. */
export const bulkCsv = (rows: BulkRow[]): string[][] => [
  ['Keyword', DEMAND_LABEL, 'Competition', 'Overall', 'Number of words', 'Note'],
  ...rows.map(({ keyword, words, score, error }) => [
    keyword, ...(score ? [demandOf(score), score.competition, score.overall].map(String) : ['', '', '']), String(words),
    score ? (score.rare ? 'Rarely searched' : '') : error ?? 'No score yet',
  ]),
];

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : what.endsWith('h') ? 'es' : 's'}`;

/** What scoring the list costs, said before the click that spends it. `left`: the day's searches left. */
export function costText(rows: BulkRow[], left: number): string {
  const cost = rows.filter((r) => !r.free).length;
  if (!cost) return 'All of these keywords were searched in the last 24 hours, so their scores are free.';
  const were = cost === 1 ? 'was' : 'were';
  const who = rows.length === 1 ? 'This keyword' : cost === rows.length ? `These ${cost} keywords` : `${cost} of these ${rows.length} keywords`;
  const without = cost - left;
  return `${who} ${were} not searched in the last 24 hours. ` + (without <= 0
    ? `Scoring ${cost === 1 ? 'it' : 'them'} uses ${without < 0 ? `${cost} of the ${left} searches` : cost === 1 ? 'the last search' : `all ${cost} searches`} left today.`
    : `${left ? `Only ${count(left, 'search')} ${left === 1 ? 'is' : 'are'}` : 'No searches are'} left today, so ${count(without, 'keyword')} ${without === 1 ? 'stays' : 'stay'} without a score.`);
}
