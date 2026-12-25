import { SEARCH_LIMIT } from '../../server/searches.ts';

/** JSON call to our server; throws the server's error text. */
export async function api<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(path, {
    method,
    signal,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  // Session ended (signed out elsewhere, removed from the list, or 30 days unused): back to the sign-in page.
  if (res.status === 401) {
    location.assign('/');
    throw new Error('Sign in first.');
  }
  const data = res.status === 204 ? null : await res.json();
  if (!res.ok) throw new Error(data?.error ?? `HTTP ${res.status}`);
  return data as T;
}

/** What one YouTube search costs, for titles and hints next to anything that spends one. */
export const SEARCH_COST = `Uses 1 of today's ${SEARCH_LIMIT} YouTube searches; free if searched in the last 24 hours.`;

/** Every YouTube call changes the counters; the header listens for this. */
export const quotaChanged = () => dispatchEvent(new Event('quota-changed'));

export type Channel = {
  id: string; title: string; handle: string; thumbnail: string | null;
  subscribers: number | null; views: number | null; videoCount: number | null; isMine: boolean;
};
export type ChannelList = { channels: Channel[]; updatedAt: string | null };

/** Who is signed in. On the laptop there is no sign-in: email is null and the role is owner. */
export type Me = { email: string | null; role: 'owner' | 'member'; /** null: this account has connected no channel yet. */ channel: Pick<Channel, 'id' | 'title' | 'handle' | 'thumbnail'> | null };
