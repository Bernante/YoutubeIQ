/** vidIQ's keyword filters (REA report, Keywords tab). Its search-growth filter is left out: that number is vidIQ's own. 0 = off. */
export type KeywordFilters = { gems: boolean; minDemand: number; maxCompetition: number; maxWords: number };
export const NO_FILTERS: KeywordFilters = { gems: false, minDemand: 0, maxCompetition: 0, maxWords: 0 };

type Row = { words: number; score: { demand: number; competition: number; rare: boolean } | null };

/** vidIQ's Gems: 100,000+ searches (our demand) and competition Low or Very low. */
const isGem = (demand: number, competition: number) => demand >= 100_000 && competition <= 39.99;

/** A keyword without a score passes only while no score filter is on. */
export function filterKeywords<T extends Row>(rows: T[], f: KeywordFilters): T[] {
  return rows.filter(({ words, score }) => {
    if (f.maxWords && words > f.maxWords) return false;
    if (!f.gems && !f.minDemand && !f.maxCompetition) return true;
    if (!score) return false;
    const demand = score.rare ? 0 : score.demand; // shown as "Rarely searched"
    return (!f.gems || isGem(demand, score.competition)) && demand >= f.minDemand && (!f.maxCompetition || score.competition <= f.maxCompetition);
  });
}
