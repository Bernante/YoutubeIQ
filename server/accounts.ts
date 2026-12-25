import { AsyncLocalStorage } from 'node:async_hooks';
import type { Queries, Store } from './store.ts';
import { NoAccessError } from './youtube.ts';

export type Own = { id: string; handle: string };
/**
 * Whom a request, or one turn of a job, is for. `key`: its row in `accounts`: the email, or '' without sign-in.
 * `owner`: the AI on the owner's laptop may work for it.
 */
export type Account = { key: string; owner: boolean; channel: Own | null };

export class NoChannelError extends Error {
  constructor() { super('Connect your YouTube channel first, in Channel Settings.'); }
}

// Never a variable of the app: one app answers several accounts at once.
const turn = new AsyncLocalStorage<Account>();

/** Runs `work`, and everything it starts, for one account. */
export const actAs = <T>(who: Account, work: () => T): T => turn.run(who, work);

/** The account this code runs for. Code that belongs to nobody must not ask. */
export function me(): Account {
  const who = turn.getStore();
  if (!who) throw new Error('This needs an account: run it inside actAs.');
  return who;
}

/** My channel, for work that needs one. */
export function myChannel(): Own {
  const { channel } = me();
  if (!channel) throw new NoChannelError();
  return channel;
}

/** What `myId` gives without a channel: no row of anybody has it (never '', which rows have that nobody owns yet). */
export const NO_CHANNEL = 'none';
/** My channel's ID to look things up with. */
export const myId = () => me().channel?.id ?? NO_CHANNEL;

/** An account's row before anybody signed in with it: this + the channel's ID. It goes once an account connects that channel. */
const UNCLAIMED = '?';
export const unclaimed = (channelId: string) => UNCLAIMED + channelId;
export const isUnclaimed = (key: string) => key.startsWith(UNCLAIMED);
/** Where migration 023 left what nobody could tell the channel of, and the setting that says so. */
export const UNKNOWN = 'old', WAITS = 'old_data_waits';
/** Tables with rows of one channel, and the column that is there once per channel. */
const OF_CHANNEL: Record<string, string | null> = {
  competitors: 'rival_id', channel_searches: 'cache_key', channel_keywords: 'keyword', for_you_ideas: 'keyword', feed_cards: 'event', alerts: 'video_id', alert_history: 'video_id',
  drafts: null, ai_jobs: null, video_versions: null,
};

/** `work` about my channel; its answer is thrown away when I connected another one meanwhile. */
export async function unlessSwitched<T>(q: Queries, work: () => Promise<T>): Promise<T> {
  const made = await work(), { key } = me();
  const now = await q.get<{ channel_id: string | null }>('SELECT channel_id FROM accounts WHERE email = $1', [key]);
  if ((now?.channel_id ?? NO_CHANNEL) !== myId()) throw new NoAccessError('Another channel was connected just now. Load the page again.');
  return made;
}

type Row = { email: string; is_owner: number; channel_id: string | null; handle: string | null; status: string | null };
const COLUMNS = 'email, is_owner, channel_id, handle, status';

/** Which channel belongs to which account. `oldHandle`: AGENT_DESK_HANDLE, only for data from before accounts had channels.
 * `mayUse`: whether an email may sign in, where that is known; one that lost its access counts for nothing. */
export function createAccounts(deps: { store: Store; now: () => Date; oldHandle?: string; mayUse?: (email: string) => boolean }) {
  const { store } = deps;
  const toAccount = (r: Row): Account => ({ key: r.email, owner: r.is_owner === 1, channel: r.channel_id ? { id: r.channel_id, handle: r.handle ?? '' } : null });

  /** Gives the data from before accounts the channel of AGENT_DESK_HANDLE. Once: afterwards nothing reads that setting. */
  async function adopt() {
    if (!deps.oldHandle || !await store.get('SELECT 1 FROM settings WHERE key = $1', [WAITS])) return;
    const channel = await store.get<Own>('SELECT id, handle FROM channels WHERE lower(handle) = $1', ['@' + deps.oldHandle.replace(/^@/, '').toLowerCase()]);
    if (!channel) return;
    await store.transaction(async (tx) => {
      if (!await tx.run('DELETE FROM settings WHERE key = $1', [WAITS])) return; // another process was faster
      await tx.run('DELETE FROM competitors WHERE channel_id = $1 AND rival_id = $2', [UNKNOWN, channel.id]);
      for (const [table, one] of Object.entries(OF_CHANNEL)) {
        // What the channel has already, connected here before AGENT_DESK_HANDLE was set, wins.
        if (one) await tx.run(`DELETE FROM ${table} o WHERE channel_id = $2 AND EXISTS (SELECT 1 FROM ${table} n WHERE n.channel_id = $1 AND n.${one} = o.${one})`, [channel.id, UNKNOWN]);
        await tx.run(`UPDATE ${table} SET channel_id = $1 WHERE channel_id = $2`, [channel.id, UNKNOWN]);
      }
      await tx.run(`DELETE FROM settings o WHERE right(key, length($2) + 1) = '@' || $2 AND EXISTS (SELECT 1 FROM settings n WHERE n.key = left(o.key, -length($2)) || $1)`, [channel.id, UNKNOWN]);
      await tx.run(`UPDATE settings SET key = left(key, -length($2)) || $1 WHERE right(key, length($2) + 1) = '@' || $2`, [channel.id, UNKNOWN]);
      await tx.run('INSERT INTO accounts (email, channel_id, handle, linked_at) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [unclaimed(channel.id), channel.id, channel.handle, deps.now().toISOString()]);
    });
  }

  /** The account of a signed-in email. */
  async function of(email: string, owner: boolean): Promise<Account> {
    const row = await store.get<Row>(`SELECT ${COLUMNS} FROM accounts WHERE email = $1`, [email]);
    return row ? { ...toAccount(row), owner } : { key: email, owner, channel: null };
  }

  /** Without sign-in (the laptop, a branch preview): the channel connected last here. */
  async function here(): Promise<Account> {
    await adopt();
    const row = await store.get<Row>(`SELECT ${COLUMNS} FROM accounts WHERE email = '' OR starts_with(email, $1) ORDER BY email = '' DESC, linked_at DESC LIMIT 1`, [UNCLAIMED]);
    return row ? { ...toAccount(row), owner: true } : { key: '', owner: true, channel: null };
  }

  /** Whether this email should go on to Google's permission page now: it has no channel and was never sent there. True once. */
  const firstTime = async (email: string, owner: boolean) => (await store.run(`INSERT INTO accounts (email, is_owner, asked_at) VALUES ($1, $2, $3)
    ON CONFLICT (email) DO UPDATE SET asked_at = excluded.asked_at WHERE accounts.channel_id IS NULL AND accounts.asked_at IS NULL`, [email, owner ? 1 : 0, deps.now().toISOString()])) > 0;

  const counts = ({ email }: { email: string }) => !email || isUnclaimed(email) || !deps.mayUse || deps.mayUse(email);

  /** Whether any account has a working connection to Google for this channel. */
  const isConnected = async (q: Queries, channelId: string) => (await q.all<{ email: string }>("SELECT email FROM accounts WHERE channel_id = $1 AND status = 'ok'", [channelId])).some(counts);

  /** For the jobs: one account per channel, one whose Google connection works if there is any. */
  async function everyChannel(): Promise<Account[]> {
    await adopt();
    const rows = (await store.all<Row>(`SELECT ${COLUMNS} FROM accounts WHERE channel_id IS NOT NULL ORDER BY status = 'ok' DESC NULLS LAST, linked_at, email`))
      .filter(counts);
    return [...Map.groupBy(rows, (r) => r.channel_id).values()].map((all) => ({ ...toAccount(all[0]), owner: all.some((r) => r.is_owner === 1) }));
  }

  return { of, here, firstTime, counts, isConnected, everyChannel };
}

/** SQL: whether the account `email` has a working connection to Google for the channel `channelId`. */
export const connectedSql = (email: string, channelId: string) => `EXISTS (SELECT 1 FROM accounts WHERE email = ${email} AND channel_id = ${channelId} AND status = 'ok')`;

export type Accounts = ReturnType<typeof createAccounts>;
