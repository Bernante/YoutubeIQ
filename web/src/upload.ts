import type { DraftList, UploadCheck, VideoDraft } from '../../server/drafts.ts';

const TRIES = 6; // in a row without a new byte: about half a minute

type Sending = {
  file: Blob;
  /** Asks our server how much of the file YouTube has. */
  check: () => Promise<UploadCheck>;
  /** Sends `part`, which starts at byte `from`. */
  put: (session: string, part: Blob, from: number) => Promise<void>;
  wait: (ms: number) => Promise<unknown>;
  /** The bytes YouTube has for certain. */
  onProgress: (received: number) => void;
  signal: AbortSignal;
};

/** Sends `file` to YouTube until all of it is there, going on after every break from what arrived. Throws when it gets no further. */
export async function sendFile({ file, check, put, wait, onProgress, signal }: Sending): Promise<UploadCheck> {
  for (let had = -1, tries = 0; ;) {
    let reason = new Error('YouTube takes no more of this file just now.');
    try {
      const at = await check();
      signal.throwIfAborted();
      if (at.state !== 'sending') return at;
      onProgress(at.received);
      if (at.received > had) { had = at.received; tries = 0; }
      await put(at.session, file.slice(at.received), at.received);
    } catch (err) {
      if (signal.aborted) throw err;
      reason = err as Error;
    }
    if (++tries >= TRIES) throw reason;
    await wait(1000 * 2 ** (tries - 1));
    signal.throwIfAborted();
  }
}

/** The browser's own request to YouTube; `onSent` counts the bytes on their way. No sign-in goes along: `session` is enough. */
export const putToYouTube = (total: number, type: string, signal: AbortSignal, onSent: (bytes: number) => void): Sending['put'] => (session, part, from) => new Promise((resolve, reject) => {
  const xhr = new XMLHttpRequest();
  const stop = () => xhr.abort();
  xhr.open('PUT', session);
  xhr.setRequestHeader('Content-Type', type);
  xhr.setRequestHeader('Content-Range', `bytes ${from}-${total - 1}/${total}`);
  xhr.upload.onprogress = (e) => onSent(from + e.loaded);
  xhr.onload = () => (xhr.status < 400 ? resolve() : reject(new Error(`YouTube answered ${xhr.status}.`)));
  xhr.onerror = () => reject(new Error('The connection to YouTube broke off.'));
  xhr.onabort = () => reject(new Error('Stopped.'));
  xhr.onloadend = () => signal.removeEventListener('abort', stop);
  signal.addEventListener('abort', stop);
  xhr.send(part);
});

/** Whether `file` is the one an upload began with: the rest of another file would make a broken video. */
export const sameFile = (begun: { name: string; size: number; modified: number }, file: Pick<File, 'name' | 'size' | 'lastModified'>) =>
  begun.name === file.name && begun.size === file.size && begun.modified === file.lastModified;

/** YouTube units an upload takes, apart from its 1 of the day's uploads. */
export function uploadUnits(price: DraftList['price'], draft: Pick<VideoDraft, 'picture'>, goesPublic: boolean): number {
  return price.start + (goesPublic || draft.picture ? price.look : 0) + (goesPublic ? price.schedule : 0) + (draft.picture ? price.thumbnail : 0);
}

/** A time as a date-and-time field has it, on this computer's clock, and back. */
export function toField(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}
export const fromField = (value: string): string | null => (value ? new Date(value).toISOString() : null);
