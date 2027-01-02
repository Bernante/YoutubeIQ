import { me, myChannel, myId } from './accounts.ts';
import { CHANNEL_ID, ChannelNotFoundError, InputError, type Channels } from './channels.ts';
import { compare, comparePair } from './compare.ts';
import type { ForYou } from './for-you.ts';
import { normalize } from './keyword-list.ts';
import { mineKey, readMine, writeMine } from './settings.ts';
import type { Store } from './store.ts';

export const MAX_COMPARED = 50;
const SUGGESTED = 10;
/** Name in the settings table: the channel IDs I don't want suggested. */
const DISMISSED = 'suggestions_dismissed';
/** What the cache key of a search on Videos or Shorts begins with. */
const OUTLIERS = /^outliers:(video|short):/;
/** Set once I skipped the first steps. */
const SKIPPED = 'setup_skipped';

/** The Competitors page: compared channels from our own daily counts, and channels worth tracking next; the first steps of a new user. */
export function createCompetitors(deps: { store: Store; channels: Channels; topics: ForYou['topics'] }) {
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

  /** My channel against one competitor, per period. */
  async function pair(id: string) {
    const all = (await channels.list()).channels;
    const you = all.find((c) => c.isMine), other = all.find((c) => c.id === id && !c.isMine);
    if (!you) throw new ChannelNotFoundError(`Your own channel has no daily counts yet. Track ${myChannel().handle} first.`);
    if (!other) throw new ChannelNotFoundError('This channel is not one of your competitors. Track it first: its daily counts begin then.');
    const totals = await channels.dailyTotals();
    const named = (c: typeof you) => ({ id: c.id, title: c.title });
    return { you: named(you), other: named(other), periods: comparePair(totals.get(you.id) ?? [], totals.get(other.id) ?? [], other.title) };
  }

  /** The channels I don't want suggested. */
  const dismissedIds = async () => new Set((await readMine<string[]>(store, DISMISSED)) ?? []);

  /** What a new user still has to set up, unless they skipped it. */
  async function setup() {
    return {
      competitors: (await channels.list()).channels.filter((c) => !c.isMine).length, topics: (await deps.topics()).topics.length,
      skipped: (await readMine<boolean>(store, SKIPPED)) ?? false, /** The channel analysis is there for me: it uses the owner's Claude plan. */ analysis: me().owner,
    };
  }

  async function skipSetup(skipped: unknown) {
    if (typeof skipped !== 'boolean') throw new InputError('Send { "skipped": true or false }');
    await writeMine(store, SKIPPED, skipped);
    return setup();
  }

  /** The phrases I searched in the last 30 days (Keywords, Videos and Shorts), each with the videos found and their channels. */
  async function pastSearches() {
    const rows = await store.all<{ cache_key: string; payload: string }>(
      `SELECT k.cache_key, k.payload FROM keyword_cache k JOIN channel_searches s ON s.channel_id = $1 AND s.cache_key = k.cache_key
        WHERE k.cache_key LIKE 'search:%' OR k.cache_key LIKE 'outliers:video:%' OR k.cache_key LIKE 'outliers:short:%' ORDER BY k.cache_key`, [myId()]);
    // "Similar" searches the words of one video, which is nothing I typed.
    const similar = new Set((await store.all<{ payload: string }>("SELECT payload FROM keyword_cache WHERE cache_key LIKE 'similar:%'")).map((r) => JSON.parse(r.payload).phrase));
    return rows.filter((r) => !r.cache_key.startsWith('outliers:') || !similar.has(r.cache_key.replace(OUTLIERS, ''))).map(({ cache_key, payload }) => {
      const { ids = [], channelIds = [] }: { ids?: string[]; channelIds?: string[] } = JSON.parse(payload); // searches from before the channels were kept have none
      return { phrase: cache_key.replace(OUTLIERS, '').replace(/^search:/, ''), found: channelIds.map((channelId, i) => ({ channelId, video: ids[i] })) };
    });
  }

  /**
   * Channels seen at least twice in the kept results of my searches, neither tracked nor dismissed: those that share my
   * topics first, then those of the most searches. `why` holds the facts behind each. No search: 1 unit for their
   * numbers, free again for 24 hours. `except`: channels to leave out as well.
   */
  async function suggested(except: Iterable<string> = []) {
    const topics = (await deps.topics()).topics;
    const ideas = await store.all<{ keyword: string; topic: string }>('SELECT keyword, topic FROM for_you_ideas WHERE channel_id = $1', [myId()]);
    /** My topics that a phrase is about: it holds the topic's words, or For you made it from that topic. */
    const topicsOf = (phrase: string) => topics.filter((topic) => normalize(topic).split(' ').every((w) => phrase.split(' ').includes(w)) || ideas.some((i) => i.keyword === phrase && i.topic === topic));
    const dismissed = await dismissedIds();
    const without = new Set([...(await channels.list()).channels.map((c) => c.id), ...dismissed, ...except]);
    const seen = new Map<string, { videos: Set<string>; searches: Set<string> }>();
    for (const { phrase, found } of await pastSearches()) {
      for (const { channelId, video } of found) {
        if (without.has(channelId)) continue;
        const s = seen.get(channelId) ?? { videos: new Set(), searches: new Set() };
        s.videos.add(video);
        s.searches.add(phrase);
        seen.set(channelId, s);
      }
    }
    const why = new Map([...seen].filter(([, s]) => s.videos.size > 1 || s.searches.size > 1).map(([id, s]) =>
      [id, { videos: s.videos.size, searches: [...s.searches].sort(), topics: topics.filter((t) => [...s.searches].some((phrase) => topicsOf(phrase).includes(t))) }]));
    const best = [...why].sort(([, a], [, b]) => b.topics.length - a.topics.length || b.searches.length - a.searches.length || b.videos - a.videos)
      .slice(0, SUGGESTED + 1).map(([id]) => id); // one more: my own channel may be in it
    const found = await channels.numbers(best);
    return { channels: found.filter((c) => !c.isMine).slice(0, SUGGESTED).map(({ isMine, ...c }) => ({ ...c, why: why.get(c.id)! })), dismissed: dismissed.size };
  }

  /** Keeps a channel out of the suggestions. Added in the database, so two dismissed at once both count. */
  async function dismiss(id: unknown) {
    if (typeof id !== 'string' || !CHANNEL_ID.test(id)) throw new InputError('Send { "id": "<channel ID>" }');
    await restore(id);
    await store.run(`INSERT INTO settings (key, value) VALUES ($1, $2)
      ON CONFLICT (key) DO UPDATE SET value = (settings.value::jsonb || excluded.value::jsonb)::text`, [mineKey(DISMISSED), JSON.stringify([id])]);
  }

  /** Lets a dismissed channel be suggested again; without `id` all of them. */
  const restore = async (id: string | null) => (id === null ? store.run('DELETE FROM settings WHERE key = $1', [mineKey(DISMISSED)])
    : store.run('UPDATE settings SET value = (value::jsonb - $2::text)::text WHERE key = $1', [mineKey(DISMISSED), id]));

  return { compared, pair, pastSearches, suggested, dismissedIds, dismiss, restore, setup, skipSetup };
}

export type Competitors = ReturnType<typeof createCompetitors>;
