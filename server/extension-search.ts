import { InputError } from './channels.ts';
import { videoIds, type Badge, type ExtensionBadges } from './extension-badges.ts';
import type { ExtensionUnits, Paused } from './extension-units.ts';
import { normalize, type Idea, type Keywords, type KeywordScore } from './keywords.ts';
import { SearchLimitError, type Searches } from './searches.ts';

const MAX_TERM = 100, MAX_RELATED = 10;
/** Kept for a day, like the badges (searches.ts, pruneYouTubeData). */
const FOUND = 'badge-found:';

type Texts = { id: string; channelTitle: string; tags: string[]; /** Every word of the search stands in it. */ inTitle: boolean; inDescription: boolean; captions: boolean };
/** One result of a search on YouTube's page. */
export type Found = Texts & Pick<Badge, 'channelId' | 'views' | 'subscribers' | 'publishedAt'>;
/** Results YouTube doesn't show us, or that must wait for tomorrow's units (`paused`), are left out. */
export type Results = { videos: Found[]; paused: Paused | null };

/**
 * What we know about a search term. `score` is null until somebody searched it here in the last 24 hours; `free`: a score would cost no
 * search; `left`: searches the extension may still spend today; `related` is null when YouTube's autocomplete didn't answer.
 * `trouble`: why a score I clicked for didn't come.
 */
export type Searched = { term: string; score: KeywordScore | null; free: boolean; left: number; related: Pick<Idea, 'keyword' | 'score'>[] | null; trouble: 'limit' | 'failed' | null; paused: Paused | null };

const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;
/** Whether every word of a search stands in a text, as a word of its own: "ai" isn't in "said". Some scripts put no spaces between words. */
function hasWords(term: string): (text: string) => boolean {
  const words = term.split(' ').map((w) => (UNSPACED.test(w) ? new RegExp(RegExp.escape(w), 'u') : new RegExp(`(?<![\\p{L}\\p{N}])${RegExp.escape(w)}(?![\\p{L}\\p{N}])`, 'u')));
  return (text) => words.every((w) => w.test(text.toLowerCase()));
}

function termOf({ term }: Record<string, unknown>): string {
  const tidied = typeof term === 'string' && term.length <= MAX_TERM ? normalize(term) : '';
  if (!tidied) throw new InputError(`Send { "term": "<1 to ${MAX_TERM} characters>" }`);
  return tidied;
}

/** YouTube's search page for the Chrome extension: the results on the page, and the search term (DECISIONS #68). */
export function createExtensionSearch(deps: { searches: Searches; keywords: Keywords; badges: ExtensionBadges; units: ExtensionUnits; now: () => Date }) {
  const { searches, keywords, badges, units } = deps;

  async function look(term: string): Promise<Searched> {
    const [scores, free, { rows, incomplete }, mine, { left }] = await Promise.all([keywords.cachedScores([term]), keywords.isSearched(term), keywords.list(term, 'related'), units.searchesLeft(), searches.limit()]);
    const score = scores.get(term) ?? null;
    return { term, score, free: free || score !== null, left: Math.min(mine, left), related: incomplete ? null : rows.slice(1, 1 + MAX_RELATED).map(({ keyword, score: its }) => ({ keyword, score: its })), trouble: null, paused: null };
  }

  return {
    /** 1 unit for up to 50 results we don't know yet, and 1 for their channels. */
    async results(sent: Record<string, unknown>): Promise<Results> {
      const term = termOf(sent), ids = videoIds(sent.ids), has = hasWords(term), key = (id: string) => `${FOUND}${term}:${id}`;
      const kept = await searches.cachedAll<Texts & { updatedAt: string }>(ids.map(key)), texts = new Map<string, Texts>([...kept.values()].map((v) => [v.id, v]));
      const missing = ids.filter((id) => !texts.has(id));
      const waits = !missing.length ? null : await units.ifPossible(async () => {
        const videos = await units.youtube.getVideos(missing), updatedAt = deps.now().toISOString();
        await badges.learnVideos(missing, videos); // the same answer, so their badges cost nothing more
        const read = videos.map((v): Texts => ({ id: v.id, channelTitle: v.channelTitle, tags: v.tags, inTitle: has(v.title), inDescription: has(v.description), captions: v.captions }));
        for (const v of read) texts.set(v.id, v);
        await searches.keepAll(new Map(read.map((v) => [key(v.id), { ...v, updatedAt }])));
      });
      const known = ids.filter((id) => texts.has(id)), numbers = known.length ? await badges.badges(known) : { videos: [], paused: null };
      return {
        videos: numbers.videos.map(({ id, channelId, views, subscribers, publishedAt }) => {
          const { channelTitle, tags, inTitle, inDescription, captions } = texts.get(id)!;
          return { id, channelId, channelTitle, tags, inTitle, inDescription, captions, views, subscribers, publishedAt };
        }),
        paused: waits ?? numbers.paused,
      };
    },

    /** Costs nothing. */
    look: (sent: Record<string, unknown>) => look(termOf(sent)),

    /** Scores the term: one of the extension's searches and 2 units, unless the last 24 hours know it. */
    async score(sent: Record<string, unknown>): Promise<Searched> {
      const term = termOf(sent), before = await look(term);
      if (before.score) return before;
      let trouble: Searched['trouble'] = 'failed';
      const paused = await units.ifPossible(async () => {
        try {
          const ask = () => keywords.score(term);
          if (before.free ? await ask() : await units.search(ask, () => keywords.isSearched(term))) trouble = null;
          else trouble = 'limit';
        } catch (err) {
          if (!(err instanceof SearchLimitError)) throw err;
          trouble = 'limit';
        }
      });
      return { ...await look(term), trouble: paused ? null : trouble, paused };
    },
  };
}
