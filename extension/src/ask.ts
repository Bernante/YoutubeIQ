import type { Asks, Brings } from './messages.ts';

/** Asks the background worker. `undefined`: refused, or the worker is gone. */
export const ask = <T extends keyof Asks>(type: T, ...[brings]: T extends keyof Brings ? [Brings[T]] : []): Promise<Asks[T] | undefined> => chrome.runtime.sendMessage({ ...brings, type });
