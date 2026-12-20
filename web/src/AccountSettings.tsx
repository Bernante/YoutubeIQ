import { useEffect, useState } from 'react';
import { GraduationCap, Gem, Info, MessageCircle, Pencil, SquarePlay } from 'lucide-react';
import { api, type Me } from './api.ts';
import { McpSettings } from './McpSettings.tsx';
import type { SettingsTab } from './route.ts';
import { Settings } from './Settings.tsx';
import { ago } from './video.tsx';
import { PageError, useApi } from './vidiq-page.tsx';

const VIDIQ_ACCOUNT = 'https://app.vidiq.com/account/settings/my-account';
const TABS: [SettingsTab, string][] = [['my-account', 'My Account'], ['plans', 'Manage Plan'], ['apps-extras', 'Apps & Extras'], ['email-preferences', 'Email Preferences'], ['mcp', 'MCP']];
/** A password, email or sign-out change happens on vidIQ's own page: youtubeIQ never handles those. */
const AtVidiq = ({ children }: { children: string }) => <a className="acc-pill" href={VIDIQ_ACCOUNT} target="_blank" rel="noreferrer">{children}</a>;

/** vidIQ's Account Settings (measured live 2026-12-20 at 1440x900): its five tabs; youtubeIQ's own vidIQ connection sits under My Account. */
export function AccountSettings({ tab = 'my-account', role }: { tab?: SettingsTab; role: Me['role'] | null }) {
  const owner = role === 'owner';
  return (
    <div className="acc">
      <nav className="acc-tabs" aria-label="Account Settings">
        {TABS.map(([id, label]) => <a key={id} href={'#/settings/' + id} aria-current={id === tab ? 'page' : undefined}>{label}</a>)}
      </nav>
      {tab === 'my-account' && <>{owner && <MyAccount />}<h3>youtubeIQ</h3><Settings role={role} /></>}
      {tab === 'plans' && <ManagePlan />}
      {tab === 'apps-extras' && <AppsExtras />}
      {tab === 'email-preferences' && (owner ? <Emails /> : role && <p className="hint">Only the owner can see and change the vidIQ account's emails.</p>)}
      {tab === 'mcp' && <McpSettings />}
    </div>
  );
}

type Account = { email: string; name: string | null; phone: string | null; devices: { id: string; name: string; current: boolean; lastSeenAt: string; ip: string | null }[] };

function MyAccount() {
  const { data, error } = useApi<Account>('/api/account');
  // Not connected yet: the connection card below says what to do.
  if (error) return /in Settings/.test(error) ? null : <PageError text={error} />;
  if (!data) return <p className="hint">Loading…</p>;
  return (
    <>
      <h3>Personal Info</h3>
      {([['Email', data.email, 'Change email'], ['Name', data.name ?? '', 'Change name'], ['Password', '********', 'Change password']] as const).map(([label, value, change]) => (
        <div className="acc-field" key={label}><div><p>{label}</p><span>{value}</span></div><AtVidiq>{change}</AtVidiq></div>
      ))}
      <h3>Phone number</h3>
      {data.phone && <p>{data.phone}</p>}
      <AtVidiq>{data.phone ? 'Change phone number' : 'Add phone number'}</AtVidiq>
      <h3>Devices</h3>
      <p className="acc-sub">Log out everywhere if you don't recognize a device or think someone else can use your account.</p>
      <ul className="acc-devices">
        {data.devices.map((d) => (
          <li key={d.id}>
            <div><strong>{d.name}</strong><p>{!d.current && <span>Last active {ago(d.lastSeenAt)}</span>}{d.ip && <span>IP address {d.ip}</span>}</p></div>
            {d.current && <em>youtubeIQ</em>}
          </li>
        ))}
      </ul>
      <AtVidiq>Log out of all devices</AtVidiq>
    </>
  );
}

const BOOST = [[Pencil, 'Create', 'Unlimited Inspiration & Ideation'], [SquarePlay, 'Optimize', 'Optimize Your Videos for Peak Visibility'],
  [GraduationCap, 'Learn', 'Exclusive Masterclasses from Top Creators'], [MessageCircle, 'Chat', 'Instant Channel Audits and AI Coach Insights']] as const;

function ManagePlan() {
  const { data, error } = useApi<{ free: boolean }>('/api/plans');
  if (error) return <PageError text={error} />;
  if (!data) return <p className="hint">Loading…</p>;
  // Invoices, cards and cancelling on a paid plan were never seen live, and payments stay at vidIQ.
  if (!data.free) return <p>Your plan, invoices and payment card are on vidIQ's own page. <a href="https://app.vidiq.com/account/settings/plans" target="_blank" rel="noreferrer">Manage plan at vidIQ</a></p>;
  return (
    <>
      <section className="acc-upgrade">
        <span><Gem size={32} aria-hidden /></span>
        <div><h2>Upgrade Your Experience</h2><p>Access all vidIQ features, including advanced AI tools, expert Masterclasses, and personalized AI Coaching.</p><a className="pill pill--light" href="#/plans">Upgrade Now</a></div>
      </section>
      <h2 className="acc-h2">What You'll Get with vidIQ Boost</h2>
      <ul className="acc-boost">{BOOST.map(([Icon, name, text]) => <li key={name}><Icon size={24} aria-hidden /><div><strong>{name}</strong><p>{text}</p></div></li>)}</ul>
    </>
  );
}

const AppsExtras = () => (
  <>
    <h3>Browser Extension</h3>
    {/* vidIQ's page knows whether its extension is in this browser; other sites can't tell. */}
    <a className="acc-pill" href="https://chromewebstore.google.com/detail/pachckjkecffpdphbpmfolblodfkgbhl" target="_blank" rel="noreferrer">vidIQ for Chrome</a>
    <h3>Mobile Apps</h3>
    <div className="acc-stores">
      <a href="https://apps.apple.com/us/app/vidiq/id1458235345?mt=8" target="_blank" rel="noreferrer"><small>Download on the</small>App Store</a>
      <a href="https://play.google.com/store/apps/details?id=com.vidiq.app" target="_blank" rel="noreferrer"><small>GET IT ON</small>Google Play</a>
    </div>
  </>
);

type Group = { id: string; items: { id: string; name: string; on: boolean }[] };
const EMAILS: Record<string, [title: string, optIn: string]> = {
  achievements: ['Achievements', 'Opt in to Achievement emails for new channels'], trend_alert: ['Trend Alerts', 'Opt in to emails for new trend alerts'],
  meta: ['Upcoming Features', 'Opt in to emails for new features'], promotions: ['Promotions', 'Opt in to receive exclusive offers and promotional emails'],
  new_user_messaging: ['New User Messaging', 'Opt in to receive onboarding and welcome emails for new users'], newsletter: ['Newsletter', 'Opt in to receive newsletter and marketing emails'],
};

function Emails() {
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(new Set()); // "group id" of each box that differs from what vidIQ has
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api<{ groups: Group[] }>('GET', '/api/account/emails').then((r) => setGroups(r.groups), (e: Error) => setError(e.message)); }, []);
  if (!groups) return error ? <PageError text={error} /> : <p className="hint">Loading…</p>;
  const flip = (key: string) => {
    setMessage(null);
    setFlipped((old) => { const now = new Set(old); if (!now.delete(key)) now.add(key); return now; });
  };
  const save = () => {
    const changes = groups.flatMap((g) => g.items.filter((i) => flipped.has(`${g.id} ${i.id}`)).map((i) => ({ group: g.id, id: i.id, on: !i.on })));
    setBusy(true);
    api<{ groups: Group[] }>('POST', '/api/account/emails', { changes })
      .then((r) => { setGroups(r.groups); setFlipped(new Set()); setError(null); setMessage('Saved at vidIQ.'); }, (e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  };
  return (
    <>
      <p className="acc-note"><Info size={16} aria-hidden /> You will always receive security related emails</p>
      {groups.map((g) => (
        <fieldset className="acc-emails" key={g.id}>
          <legend>{EMAILS[g.id][0]}</legend>
          {g.items.map((i) => {
            const key = `${g.id} ${i.id}`;
            return <label key={key}><input type="checkbox" checked={i.on !== flipped.has(key)} disabled={busy} onChange={() => flip(key)} /> {i.id === 'default' ? EMAILS[g.id][1] : i.name}</label>;
          })}
        </fieldset>
      ))}
      <button className="acc-pill acc-save" disabled={busy || !flipped.size} onClick={save}>Save</button>
      {error && <PageError text={error} />}
      {message && <p className="hint" aria-live="polite">{message}</p>}
    </>
  );
}
