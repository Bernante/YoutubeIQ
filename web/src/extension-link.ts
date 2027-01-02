import { EXTENSION_ID, type SiteAsks } from '../../extension/src/about.ts';
import { api } from './api.ts';
import { mayLeave } from './route.ts';

/** Chrome gives our page this only when an extension that lets our address talk to it was there as the page opened. */
type Runtime = { sendMessage?: (id: string, message: object, answer: (answer?: unknown) => void) => void; lastError?: unknown };
const runtime = () => (globalThis as { chrome?: { runtime?: Runtime } }).chrome?.runtime;

const PATIENCE = 45_000; // it may have to wake our server up

/** Asks the extension in this browser. `null`: there is none, or it doesn't answer us. */
function tell<T extends keyof SiteAsks>(type: T, more: object = {}): Promise<SiteAsks[T] | null> {
  const chrome = runtime();
  if (!chrome?.sendMessage) return Promise.resolve(null);
  return new Promise((done) => {
    setTimeout(done, PATIENCE, null);
    chrome.sendMessage!(EXTENSION_ID, { type, ...more }, (answer) => done(chrome.lastError ? null : (answer as SiteAsks[T] | undefined) ?? null));
  });
}

export const helloExtension = () => tell('hello');

/** Gives the extension a key of its own. The key itself never comes to this page: the extension fetches it (server/extension-keys.ts). */
export async function connectExtension(): Promise<void> {
  const challenge = await tell('begin');
  if (!challenge) throw new Error("The extension doesn't answer. Reload this page and try again.");
  const { code } = await api<{ code: string }>('POST', '/api/extension/connect', { challenge });
  if (!await tell('finish', { code })) throw new Error("The extension couldn't fetch its key. Check your internet and click Connect again.");
}

/** In the window the extension opened over YouTube, Escape closes it: not while something in it is open, or a text I type would be lost. */
export function closeWithEscape(): () => void {
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    const at = document.activeElement as HTMLInputElement | null, typing = Boolean(at?.matches('input, textarea') && at.value && !['checkbox', 'radio', 'button'].includes(at.type));
    if (typing || document.querySelector('dialog[open], details.row-menu[open]') || [...document.querySelectorAll('textarea')].some((t) => t.value.trim())) return;
    setTimeout(async () => { // what is open had its turn
      if (!e.defaultPrevented && await tell('over') && mayLeave()) await tell('close');
    });
  };
  addEventListener('keydown', onKey);
  return () => removeEventListener('keydown', onKey);
}
