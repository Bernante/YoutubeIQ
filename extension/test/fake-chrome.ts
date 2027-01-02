import type { createLink } from '../src/link.ts';

type Changes = Record<string, { oldValue?: unknown; newValue?: unknown }>;

/** For tests that are not about the panel next to a video or the one next to search results. */
export const NO_PANEL = {
  panel: async () => undefined, isClosed: async () => false, saveClosed: async () => {}, copy: async () => {}, save: () => {},
  look: async () => undefined, scoreTerm: async () => undefined, results: async () => undefined, isCompanionClosed: async () => false, saveCompanionClosed: async () => {},
  aiMode: async () => 'show' as const, saveAi: async () => {}, hideShorts: async () => {}, labelled: async () => [], saw: async () => {},
  channel: async () => undefined, similar: async () => undefined, channelVideos: async () => undefined, rpm: async () => ({ low: 1, high: 5 }), saveRpm: async () => {}, toolbar: async () => undefined, open: async () => {},
};

/** A stand-in for one of Chrome's storage areas, and for the event that tells of its changes. */
export function fakeStorage(name = 'local') {
  const kept = new Map<string, unknown>(), listeners = new Set<(changes: Changes, area: string) => void>();
  let level = 'TRUSTED_AND_UNTRUSTED_CONTEXTS';
  const tell = (changes: Changes) => { for (const listen of listeners) listen(changes, name); };
  const area = {
    get: async (names: string | string[]) => Object.fromEntries([names].flat().filter((n) => kept.has(n)).map((n) => [n, structuredClone(kept.get(n))])),
    set: async (items: Record<string, unknown>) => { for (const [n, value] of Object.entries(items)) kept.set(n, structuredClone(value)); tell(Object.fromEntries(Object.entries(items).map(([n, newValue]) => [n, { newValue }]))); },
    remove: async (names: string | string[]) => { for (const n of [names].flat()) kept.delete(n); },
    setAccessLevel: async ({ accessLevel }: { accessLevel: string }) => { level = accessLevel; },
  };
  return {
    area: area as unknown as Parameters<typeof createLink>[0]['local'],
    changed: { addListener: (l: never) => void listeners.add(l), removeListener: (l: never) => void listeners.delete(l) } as never,
    kept, level: () => level, listeners,
  };
}
