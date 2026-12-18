/** vidIQ's keyword filters (REA report, Keywords tab). Growth: on Rising only, our own growth number. 0 = off. */
export type KeywordFilters = { gems: boolean; minDemand: number; maxCompetition: number; maxWords: number; minGrowth: number };
export const NO_FILTERS: KeywordFilters = { gems: false, minDemand: 0, maxCompetition: 0, maxWords: 0, minGrowth: 0 };

type Row = { words: number; score: { demand: number; competition: number; rare: boolean } | null; growth?: number | null };

/** vidIQ's Gems: 100,000+ searches (our demand) and competition Low or Very low. */
const isGem = (demand: number, competition: number) => demand >= 100_000 && competition <= 39.99;

/** A keyword without a score passes only while no score filter is on. */
export function filterKeywords<T extends Row>(rows: T[], f: KeywordFilters): T[] {
  return rows.filter(({ words, score, growth }) => {
    if (f.maxWords && words > f.maxWords) return false;
    if (f.minGrowth && (growth ?? -Infinity) < f.minGrowth) return false;
    if (!f.gems && !f.minDemand && !f.maxCompetition) return true;
    if (!score) return false;
    const demand = score.rare ? 0 : score.demand; // shown as "Rarely searched"
    return (!f.gems || isGem(demand, score.competition)) && demand >= f.minDemand && (!f.maxCompetition || score.competition <= f.maxCompetition);
  });
}

/** vidIQ's rounding steps for Rising (chunk q4J2DFr1): exact under 500, then to 10, 100, 1,000, 10,000 and 100,000. */
const STEPS: [number, number][] = [[500, 1], [1_000, 10], [10_000, 100], [100_000, 1_000], [1_000_000, 10_000], [Infinity, 100_000]];

/** A growth as vidIQ's page shows it: `fraction` x 100 as a percent. Volume growth passes the percent itself (so a
 * real 805 % shows as 81,000 %, vidIQ's display, DECISIONS #25); VPH growth passes percent / 100. */
export function shownPercent(fraction: number): string {
  const x = fraction * 100;
  const step = STEPS.find(([below]) => Math.abs(x) < below)![1];
  const shown = Math.sign(x) * Math.round(Math.abs(x) / step) * step; // half steps away from zero, both signs
  return (shown || 0).toLocaleString('en-US') + '%';
}
