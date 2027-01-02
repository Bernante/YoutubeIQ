import type { Units } from '../../server/extension-units.ts';
import { SITE, type State } from './about.ts';

/** The last answer of our server about who this extension belongs to. */
export type Known = { state: State; at: number; email?: string | null; channel?: { id: string; title: string; thumbnail: string | null } | null; /** The newest extension there is. */ version?: string; /** Today's YouTube units for badges. */ badges?: Units };
export type Answer = { status: number; body: unknown };

/** Answers that all tabs share for a while, by path. */
type Kept = Record<string, { at: number; body: unknown }>;
type Area = Pick<chrome.storage.StorageArea, 'get' | 'set' | 'remove' | 'setAccessLevel'>;

const MINUTE = 60_000;
/** Pages ask again after this long: often enough to notice, without a request for every video I open. */
const FRESH = { ok: 30 * MINUTE, unreachable: MINUTE };
const BEGUN_LIFE = 5 * MINUTE, TIMEOUT = 20_000;

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');

/**
 * The only way to our server. It runs in the background worker and keeps the key there: no page, no page script and no other part of the
 * extension ever gets it (DECISIONS #64). `local` stays on the disk, `session` until Chrome closes.
 */
export function createLink(deps: { local: Area; session: Area; fetch: typeof fetch; now: () => number; site?: string }) {
  const { local, session, now, site = SITE } = deps;
  // Our scripts in YouTube's pages may read chrome.storage.local unless we say no. If that fails, nothing is stored.
  const closed = local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
  closed.catch(() => {});

  const stored = async <T>(area: Area, name: string) => (await area.get(name))[name] as T | undefined;
  const keyNow = () => stored<string>(local, 'key');
  const last = async (): Promise<Known> => (await stored<Known>(local, 'known')) ?? { state: 'signed-out', at: 0 };

  /** null: our server didn't answer. */
  async function send(method: string, path: string, { key, body }: { key?: string; body?: unknown } = {}): Promise<Answer | null> {
    try {
      const res = await deps.fetch(site + path, {
        method, credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(TIMEOUT),
        headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (res.status === 204) return { status: 204, body: null };
      return res.status >= 500 ? null : { status: res.status, body: await res.json() }; // no JSON: that wasn't our server
    } catch {
      return null;
    }
  }

  let turn: Promise<unknown> = Promise.resolve();
  /** Changes to the key, one after the other, so that two never mix. Never waits for a request in there. */
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const mine = turn.then(work);
    turn = mine.catch(() => {});
    return mine;
  }

  /** Writes down what a request showed, unless the key changed while it ran. */
  const note = (key: string, known: Known): Promise<Known> => inTurn(async () => {
    if (await keyNow() !== key) return last();
    if (known.state === 'signed-out') await local.remove('key');
    await local.set({ known });
    return known;
  });

  /** Asks our server with the key. A key it refuses is forgotten. */
  async function ask(method: string, path: string, body?: unknown): Promise<Answer | null> {
    const key = await keyNow();
    if (!key) return { status: 401, body: null };
    const answer = await send(method, path, { key, body });
    if (!answer) await note(key, { ...await last(), state: 'unreachable', at: now() });
    else if (answer.status === 401) await note(key, { state: 'signed-out', at: now() });
    return answer;
  }

  /** The answer of `path`, asked again only after `ms` or when I want it `fresh`: all tabs share it. */
  async function kept(path: string, ms: number, fresh: boolean): Promise<unknown> {
    const key = await keyNow(), had = (await stored<Kept>(session, 'kept'))?.[path];
    if (had && !fresh && now() - had.at < ms) return had.body;
    const answer = await ask('GET', path);
    if (answer?.status !== 200) return undefined;
    return inTurn(async () => {
      if (await keyNow() !== key) return undefined; // another account by now, or none
      await session.set({ kept: { ...await stored<Kept>(session, 'kept'), [path]: { at: now(), body: answer.body } } });
      return answer.body;
    });
  }

  let checking: Promise<Known> | null = null, disconnects = 0;
  async function checkNow(): Promise<Known> {
    const key = await keyNow();
    if (!key) return { state: 'signed-out', at: now() };
    const answer = await ask('GET', '/api/extension/me');
    if (answer?.status !== 200) return last();
    const { email, channel, version, badges } = answer.body as Required<Pick<Known, 'email' | 'channel' | 'version' | 'badges'>>;
    return note(key, { state: 'ok', at: now(), email, channel, version, badges });
  }
  /** One request, however many pages ask at the same moment. */
  const check = () => (checking ??= checkNow().finally(() => { checking = null; }));

  return {
    ask,
    kept,
    /** What we know, without asking. */
    last,
    check,
    /** For a page: what we know if it is fresh, else asked again. */
    async state(): Promise<State> {
      if (!await keyNow()) return 'signed-out';
      const { state, at } = await last();
      return state !== 'signed-out' && now() - at < FRESH[state] ? state : (await check()).state;
    },

    /** Connecting, first half: a secret stays here, only its hash goes out. */
    async begin(): Promise<string> {
      const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
      await session.set({ begun: { verifier, at: now() } });
      return base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
    },
    /** Second half: swaps the code and the secret for a key. False: it didn't work, and whatever was connected before still is. */
    async finish(code: string): Promise<boolean> {
      const before = disconnects, begun = await stored<{ verifier: string; at: number }>(session, 'begun');
      await session.remove('begun');
      if (!begun || now() - begun.at > BEGUN_LIFE) return false;
      await closed;
      const answer = await send('POST', '/api/extension/key', { body: { code, verifier: begun.verifier } });
      const key = (answer?.body as { key?: unknown } | null)?.key;
      if (answer?.status !== 201 || typeof key !== 'string') return false;
      // The key that is over now: the one from before, else the page would list this browser twice; or this one, when I clicked Disconnect meanwhile.
      const over = await inTurn(async () => {
        if (disconnects !== before) return key;
        const old = await keyNow();
        await session.remove('kept'); // the account before
        await local.set({ key, known: { state: 'ok', at: 0 } satisfies Known });
        return old;
      });
      await Promise.all([over && send('DELETE', '/api/extension/key', { key: over }), over !== key && checkNow()]);
      return over !== key;
    },

    /** Forgets the key here and ends it on our server. False: the server wasn't reached, so it still lists this browser. */
    async disconnect(): Promise<boolean> {
      disconnects++;
      const key = await inTurn(async () => {
        const old = await keyNow();
        await local.remove(['key', 'known']);
        await session.remove('kept');
        return old;
      });
      const answer = key ? await send('DELETE', '/api/extension/key', { key }) : null;
      return !key || answer?.status === 204 || answer?.status === 401;
    },
  };
}
export type Link = ReturnType<typeof createLink>;
