import type { Asks } from './messages.ts';

/** Asks the background worker. `undefined`: refused, or the worker is gone. */
export const ask = <T extends keyof Asks>(type: T): Promise<Asks[T] | undefined> => chrome.runtime.sendMessage({ type });
