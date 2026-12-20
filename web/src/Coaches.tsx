import { useState } from 'react';
import { ArrowLeft, ArrowRight, ChartColumn, Check, FileText, Handshake, MessageCircle, Search, Sparkles, TrendingUp, Users, type LucideIcon } from 'lucide-react';
import { PageError, useApi } from './vidiq-page.tsx';

type Coach = {
  id: string; name: string; image: string | null; skills: string[]; quote: string; niches: string[];
  goodFit: string[]; expertise: string[]; loves: string[]; results: string[];
};
const DIRECTORY = '#/coach-matching/directory';
const SHOWN = 5; // vidIQ shows the first five of each list

const ICONS: Record<string, LucideIcon> = {
  discoverability: Search, 'growth strategy': TrendingUp, storytelling: MessageCircle, 'titles and thumbnails': FileText,
  partnership: Handshake, 'audience engagement': Users, 'performance analytics': ChartColumn,
};

/** vidIQ's coach directory and a coach's profile, read live from vidIQ on each visit. */
export function Coaches({ coach }: { coach?: string }) {
  const { data, error } = useApi<{ coaches: Coach[] }>('/api/coaches');
  if (error) return <PageError text={error} />;
  if (!data) return <p className="hint">Loading…</p>;
  if (!coach) return <Directory coaches={data.coaches} />;
  const found = data.coaches.find((c) => c.id === coach);
  return found ? <Profile c={found} /> : <p className="notice">This coach is no longer in vidIQ's directory. <a href={DIRECTORY}>Back to the directory</a></p>;
}

function Directory({ coaches }: { coaches: Coach[] }) {
  const [picked, setPicked] = useState<string[]>([]);
  const niches = [...new Set(coaches.flatMap((c) => c.niches))];
  const shown = picked.length ? coaches.filter((c) => picked.some((niche) => c.niches.includes(niche))) : coaches;
  return (
    <div className="coach-page">
      <a className="coach-back" href="#/plans"><ArrowLeft size={16} aria-hidden /> Back</a>
      <fieldset className="coach-niches">
        <legend>Niche</legend>
        {niches.map((niche) => (
          <label key={niche}>
            <input type="checkbox" checked={picked.includes(niche)} onChange={(e) => setPicked(e.target.checked ? [...picked, niche] : picked.filter((x) => x !== niche))} />
            <span>{niche} <span className="muted">({coaches.filter((c) => c.niches.includes(niche)).length})</span></span>
          </label>
        ))}
      </fieldset>
      <ul className="coach-grid">
        {shown.map((c) => (
          <li key={c.id} className="coach-card">
            {c.image && <img src={c.image} alt="" width={200} height={200} loading="lazy" />}
            <h2>{c.name}</h2>
            <ul className="coach-skills">
              {c.skills.map((skill) => { const Icon = ICONS[skill.toLowerCase()] ?? Sparkles; return <li key={skill}><Icon size={14} aria-hidden /> {skill}</li>; })}
            </ul>
            <p>“{c.quote}”</p>
            <a className="coach-btn" href={'#/coach-matching/results/' + c.id}>View Profile</a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Profile({ c }: { c: Coach }) {
  const back = (text: string) => <a className="coach-btn coach-btn--big" href={DIRECTORY}>{text}</a>;
  // Hiring a coach is vidIQ's own sale, so it happens on vidIQ's page.
  const work = <a className="coach-btn coach-btn--big coach-btn--main" href={'https://app.vidiq.com/coach-matching/results/' + c.id} target="_blank" rel="noreferrer">Work with <em>{c.name}</em> <ArrowRight size={16} aria-hidden /></a>;
  const block = (title: string, items: string[]) => items.length > 0 && (
    <section>
      <h3>{title}</h3>
      <ul>{items.slice(0, SHOWN).map((text) => <li key={text}><span className="coach-tick"><Check size={12} aria-hidden /></span>{text}</li>)}</ul>
    </section>
  );
  return (
    <div className="coach-profile">
      <header>
        {c.image && <img src={c.image} alt="" width={200} height={200} />}
        <div><h2>{c.name}</h2><p>{c.quote}</p><div className="coach-actions">{back('Back to Results')}{work}</div></div>
      </header>
      <div className="coach-lists">
        {block('What Makes This Coach a Good Fit for You', c.goodFit)}
        {block('Areas of Expertise', c.expertise)}
        {block('Loves', c.loves)}
        {block('Preferred Niches', c.niches)}
        {block('Real Results', c.results)}
      </div>
      <div className="coach-actions">{back('Back')}{work}</div>
    </div>
  );
}
