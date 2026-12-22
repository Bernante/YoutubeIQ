import { InputError, type Channels } from './channels.ts';
import { compare } from './compare.ts';
import type { Store } from './store.ts';

const MAX_COMPARED = 50;
const SUGGESTED = 10;

/** The Competitors page: compared channels from our own daily counts, and channels worth tracking next. */
export function createCompetitors(deps: { store: Store; channels: Channels }) {
  const { store, channels } = deps;

  /** My channel, then `ids` in the order asked for; `since`: the first day we have a count of. */
  async function compared(ids: string[]) {
    if (ids.length > MAX_COMPARED) throw new InputError(`Compare at most ${MAX_COMPARED} channels at once.`);
    const all = (await channels.list()).channels;
    const shown = [...all.filter((c) => c.isMine), ...ids.flatMap((id) => all.find((c) => c.id === id && !c.isMine) ?? [])];
    const totals = await channels.dailyTotals();
    const until = shown.map((c) => totals.get(c.id)?.at(-1)?.day ?? '').sort().at(-1) || null;
    return {
      until,
      channels: shown.map((c) => {
        const days = totals.get(c.id) ?? [];
        return { ...c, since: days[0]?.day ?? null, periods: compare(days, until ?? '') };
      }),
    };
  }

  /**
   * Channels that come up in the kept search results of the most of my keywords (Saved and For you), then with the most
   * videos, and aren't tracked. No search: 1 unit for their numbers, free again for 24 hours.
   */
  async function suggested() {
    const searches = await store.all<{ payload: string }>(`SELECT payload FROM keyword_cache WHERE cache_key LIKE 'search:%'
      AND substr(cache_key, 8) IN (SELECT keyword FROM saved_keywords UNION SELECT keyword FROM for_you_ideas)`);
    const tracked = new Set((await channels.list()).channels.map((c) => c.id));
    const seen = new Map<string, { keywords: number; videos: number }>();
    for (const { payload } of searches) {
      const found: string[] = JSON.parse(payload).channelIds ?? []; // searches from before this list was kept have none
      for (const [id, videos] of Map.groupBy(found.filter((c) => !tracked.has(c)), (c) => c)) {
        const s = seen.get(id) ?? { keywords: 0, videos: 0 };
        seen.set(id, { keywords: s.keywords + 1, videos: s.videos + videos.length });
      }
    }
    const best = [...seen].sort(([, a], [, b]) => b.keywords - a.keywords || b.videos - a.videos).slice(0, SUGGESTED + 1).map(([id]) => id); // one more: my own channel may be in it
    const found = await channels.numbers(best);
    return { channels: found.filter((c) => !c.isMine).slice(0, SUGGESTED).map(({ isMine, ...c }) => ({ ...c, keywords: seen.get(c.id)!.keywords })) };
  }

  return { compared, suggested };
}

export type Competitors = ReturnType<typeof createCompetitors>;
