import { InputError } from './channels.ts';
import { type Vidiq } from './vidiq.ts';
import { list } from './vidiq-pages.ts';

type User = { full_name?: string | null; email: string; phone?: string | null };
type Session = { id: string; clientId: string; userAgent: string | null; ip: string | null; lastSeenAt: string; isCurrent: boolean };
type Spent = { eventId: string; featureName: string; createdAt: string; debitAmount: number };
type Emails = Record<string, Record<string, { name: string; setting: boolean }>>;

/** The kinds of email on vidIQ's Email Preferences, in its order; its reply also has `feed_updates`, which the page leaves out. */
const EMAILS = ['achievements', 'trend_alert', 'meta', 'promotions', 'new_user_messaging', 'newsletter'];
/** First match wins: Edge and Opera also call themselves Chrome, and Chrome calls itself Safari. */
const BROWSERS = [['Edge', /Edg\//], ['Opera', /OPR\//], ['Firefox', /Firefox\//], ['Chrome', /Chrome\//], ['Safari', /Safari\//]] as const;
const SYSTEMS = [['Windows', /Windows/], ['iOS', /iPhone|iPad/], ['Android', /Android/], ['macOS', /Mac OS X/], ['Linux', /Linux/]] as const;
/** Sign-ins made for an outside app (Claude, youtubeIQ): vidIQ names them all the same. */
const APPS = ['mcp-tools', 'vidiq-oauth2'];

function deviceName({ clientId, userAgent }: Session): string {
  if (APPS.includes(clientId)) return 'Connected app';
  const browser = BROWSERS.find(([, sign]) => sign.test(userAgent ?? ''))?.[0], system = SYSTEMS.find(([, sign]) => sign.test(userAgent ?? ''))?.[0];
  return browser && system ? `${browser} on ${system}` : browser ?? system ?? 'Unknown device';
}

/** vidIQ's Account Settings (vidiq-data ticket 12), read live on each visit for 0 credits and never stored. */
export function createVidiqAccount({ vidiq }: { vidiq: Vidiq }) {
  /** My Account: whose vidIQ account this is, and where it is signed in. */
  async function account() {
    const [user, sessions] = await Promise.all([vidiq.webLive<User>('/auth/user'), vidiq.webLive<{ items?: Session[] }>('/auth/sessions')]);
    return {
      email: user.email, name: user.full_name ?? null, phone: user.phone ?? null,
      devices: list(sessions.items).map((s) => ({
        id: s.id, name: deviceName(s), current: s.isCurrent, lastSeenAt: s.lastSeenAt, ip: APPS.includes(s.clientId) ? null : s.ip,
      })),
    };
  }

  const groups = (all: Emails) => ({
    groups: EMAILS.filter((id) => all[id]).map((id) => ({
      id, // vidIQ lists the channels first, then the default for new ones
      items: Object.entries(all[id]).sort(([a], [b]) => Number(a === 'default') - Number(b === 'default')).map(([key, e]) => ({ id: key, name: e.name, on: e.setting })),
    })),
  });
  const readEmails = () => vidiq.webLive<Emails>('/account/email-preferences');
  const emails = async () => groups(await readEmails());

  /** vidIQ's page sends the whole list back with the changed settings in it, so the rest is read fresh first. */
  async function saveEmails(changes: unknown) {
    if (!Array.isArray(changes)) throw new InputError('changes must be a list');
    const all = await readEmails();
    for (const c of changes as ({ group?: unknown; id?: unknown; on?: unknown } | null)[]) {
      const kind = EMAILS.includes(c?.group as string) ? all[c!.group as string] : undefined;
      if (!kind || typeof c!.id !== 'string' || !Object.hasOwn(kind, c!.id) || typeof c!.on !== 'boolean') throw new InputError('No such email preference.');
      kind[c!.id].setting = c!.on;
    }
    return groups(await vidiq.webLive<Emails>('/account/email-preferences', all));
  }

  /** MCP > Recent Activity: each question youtubeIQ (or another connected app) asked vidIQ; vidIQ sends 20 at a time. */
  async function activity(cursor: string | null) {
    const reply = await vidiq.webLive<{ data?: Spent[]; nextCursor?: string | null }>('/quota/events?client=mcp' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''));
    return {
      events: list(reply.data).map((e) => ({
        id: e.eventId, tool: e.featureName.replace(/^mcp-/, '').replace(/-v\d+$/, '').replaceAll('-', ' '), at: e.createdAt, credits: e.debitAmount,
      })),
      next: reply.nextCursor ?? null,
    };
  }

  return { account, emails, saveEmails, activity };
}
