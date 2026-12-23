/** The demand column, named so that nobody reads it as a number of searches. */
export const DEMAND_LABEL = 'Views per month';

/** Views per month as a number: 0 for a rarely searched keyword. */
export const demandOf = (score: { demand: number; rare: boolean }) => (score.rare ? 0 : score.demand);

/** The keyword filters. Growth: on Rising only. 0 = off. */
export type KeywordFilters = { gems: boolean; minDemand: number; maxCompetition: number; maxWords: number; minGrowth: number };
export const NO_FILTERS: KeywordFilters = { gems: false, minDemand: 0, maxCompetition: 0, maxWords: 0, minGrowth: 0 };

type Row = { words: number; score: { demand: number; competition: number; rare: boolean } | null; growth?: number | null };

/** Gems: a demand of 100,000+ and competition Low or Very low. */
const isGem = (demand: number, competition: number) => demand >= 100_000 && competition <= 39.99;

/** A keyword without a score passes only while no score filter is on. */
export function filterKeywords<T extends Row>(rows: T[], f: KeywordFilters): T[] {
  return rows.filter(({ words, score, growth }) => {
    if (f.maxWords && words > f.maxWords) return false;
    if (f.minGrowth && (growth ?? -Infinity) < f.minGrowth) return false;
    if (!f.gems && !f.minDemand && !f.maxCompetition) return true;
    if (!score) return false;
    const demand = demandOf(score);
    return (!f.gems || isGem(demand, score.competition)) && demand >= f.minDemand && (!f.maxCompetition || score.competition <= f.maxCompetition);
  });
}

/** Rounding steps for a growth: exact under 500, then to 10, 100, 1,000, 10,000 and 100,000. */
const STEPS: [number, number][] = [[500, 1], [1_000, 10], [10_000, 100], [100_000, 1_000], [1_000_000, 10_000], [Infinity, 100_000]];

/** A growth in percent, as the Rising list shows it. */
export function shownPercent(percent: number): string {
  const step = STEPS.find(([below]) => Math.abs(percent) < below)![1];
  const shown = Math.sign(percent) * Math.round(Math.abs(percent) / step) * step; // half steps away from zero, both signs
  return (shown || 0).toLocaleString('en-US') + '%';
}
