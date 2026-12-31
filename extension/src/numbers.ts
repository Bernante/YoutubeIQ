import type { Badge, Badges } from '../../server/extension-badges.ts';

const MINUTE = 60_000, FRESH = 30 * MINUTE, RETRY = 5 * MINUTE;
/** YouTube shows its cards in waves. Each question costs units of its own, so the waves are gathered: this long at first, then a question at most every 1.5 seconds. */
const GATHER = 300, BETWEEN = 1_500, AT_ONCE = 50, MAX_KNOWN = 3_000;

/** `badge` null: no numbers for it. `failed`: because no answer came, or the day's units are used. `asked`: I clicked for this video's score. */
export type Known = { badge: Badge | null; at: number; failed?: boolean; asked?: 'done' | 'failed' | 'paused' };

type Deps = {
  /** Both ask our server through the background worker; `undefined`: no answer. */
  ask: (ids: string[]) => Promise<Badges | undefined>;
  askScore: (id: string) => Promise<Badges | undefined>;
  /** The day's units are used. */
  onPaused: (paused: NonNullable<Badges['paused']>) => void;
};

/** What our server says about the videos on YouTube's pages, asked once for everything that shows it. */
export function createNumbers({ ask, askScore, onPaused }: Deps) {
  const known = new Map<string, Known>(), waiting = new Set<string>(), busy = new Set<string>(), scoring = new Set<string>(), told = new Set<(id?: string) => void>();
  let timer: ReturnType<typeof setTimeout> | undefined, askedAt = 0;
  const tell = (id?: string) => { for (const then of told) then(id); };

  function keep(id: string, now: Known) {
    known.delete(id); // the newest stand last
    known.set(id, now);
    if (known.size > MAX_KNOWN) known.delete(known.keys().next().value!);
  }

  function want(id: string) {
    if (busy.has(id)) return;
    waiting.add(id);
    timer ??= setTimeout(() => {
      timer = undefined;
      askedAt = Date.now();
      const ids = [...waiting];
      waiting.clear();
      for (let i = 0; i < ids.length; i += AT_ONCE) void fetchThese(ids.slice(i, i + AT_ONCE));
    }, Math.max(GATHER, askedAt + BETWEEN - Date.now()));
  }

  async function fetchThese(ids: string[]) {
    for (const id of ids) busy.add(id);
    const answer = await ask(ids).catch(() => undefined), found = new Map(answer?.videos.map((v) => [v.id, v])), at = Date.now();
    for (const id of ids) {
      busy.delete(id);
      const before = known.get(id), complete = answer && !answer.paused;
      // Without an answer for it, what we knew stays.
      keep(id, { badge: found.get(id) ?? (complete ? null : before?.badge ?? null), at, failed: !complete && !found.has(id), asked: before?.asked === 'done' ? 'done' : undefined });
    }
    if (answer?.paused) onPaused(answer.paused);
    tell();
  }

  return {
    /** What is known about a video now; asks when that is nothing, or old. `onChange` tells when the answer is there. */
    of(id: string): Known | undefined {
      const now = known.get(id);
      if (!now || Date.now() - now.at > (now.badge ? FRESH : RETRY)) want(id);
      return now;
    },
    /** The same without asking. */
    known: (id: string) => known.get(id),
    /** Works out one video's outlier score, for a click: it can cost units. */
    async score(id: string): Promise<void> {
      if (scoring.has(id)) return; // the same video can stand on two cards
      scoring.add(id);
      const answer = await askScore(id).catch(() => undefined), badge = answer?.videos[0], before = known.get(id);
      scoring.delete(id);
      if (answer?.paused) onPaused(answer.paused);
      if (badge) keep(id, { badge, at: Date.now(), asked: badge.outlier !== 'ask' ? 'done' : answer.paused ? 'paused' : 'failed' });
      else if (before) keep(id, { ...before, asked: 'failed' });
      tell(id);
    },
    isScoring: (id: string) => scoring.has(id),
    /** Calls `then` after each answer; with an ID when it was a score. Returns how to stop. */
    onChange(then: (id?: string) => void): () => void {
      told.add(then);
      return () => void told.delete(then);
    },
    /** Forgets the questions that wait. Who still needs one asks `of` again. */
    drop() {
      clearTimeout(timer);
      timer = undefined;
      waiting.clear();
    },
  };
}
export type Numbers = ReturnType<typeof createNumbers>;
