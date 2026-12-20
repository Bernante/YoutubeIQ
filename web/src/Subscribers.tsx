import type { ReactNode } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Lock } from 'lucide-react';
import { useApi } from './vidiq-page.tsx';

/** vidIQ's own fixed example rows (seen live 2026-12-20); its pictures are loaded from vidIQ, not copied. */
const PICTURES = 'https://app.vidiq.com/images/subscriber-assets/';
const VIDEOS = [
  'Modern Warfare BROKE the AK74u...(wow)', 'Modern Warfare: A TON Of Season 2 Content Just LEAKED! (New Maps, New Weapons, &...',
  'Call of Duty Warzone Live-Action Trailer Leaked? Modern Warfare Battle Royale Trailer Leak Den...', 'Modern Warfare: Everything We Know About Season 2…',
  'Joe Rogan Experience #1436 - Adam Curry', 'Call of Duty WARZONE! Free to Play Modern Warfare Battle Royale - Everything We Know...',
  'What You Should Know About Call Of Duty: Modern Warfare’s Tomogunchi',
];
const CHANNELS = ['Inkslasher', 'Drift0r', 'WhosImmortal', 'History Buffs', 'Movie Clips', 'Movieclips Trailers', 'JRE Clips'];
const HOURS = [2, 0, 50, 90, 50, 66, 100, 8]; // bar heights, percent

/** vidIQ's Subscribers page on the Free plan: three example cards, blurred behind a button to the plans. */
export function Subscribers() {
  const { data } = useApi<{ plan?: string | null }>('/api/vidiq/credits');
  return (
    <div className="vq-page">
      {/* The paid page hasn't been seen yet, so youtubeIQ doesn't guess it (ticket 11). */}
      {data?.plan && data.plan !== 'Free' && <p className="notice">Your vidIQ plan opens this page with your own numbers. youtubeIQ doesn't show those yet: <a href="https://app.vidiq.com/subscribers" target="_blank" rel="noreferrer">open it on vidIQ</a>.</p>}
      <div className="subs-grid">
        <Example title="Top videos" text="Videos your audience is watching" button="See your top videos">
          {VIDEOS.map((title, i) => <div key={title} className="subs-video"><img src={`${PICTURES}Thumbnail-${i + 1}.jpg`} alt="" width={96} height={54} /><span>{title}</span></div>)}
        </Example>
        <Example title="Top channels" text="Channels your audience is subscribed to" button="See your top channels">
          {CHANNELS.map((name, i) => <div key={name} className="subs-channel"><img src={`${PICTURES}Profile%20image-${i + 1}.jpg`} alt="" width={40} height={40} /><span>{name}</span></div>)}
        </Example>
        <Example title="Best Times to Post" text="The best times to post for your subscribers" button="See your best times">
          <p className="subs-best">Current best times to post on Overall are 6pm - 9pm</p>
          <div className="subs-pick"><ChevronLeft size={18} /><span>Overall</span><ChevronRight size={18} /></div>
          <div className="subs-pick subs-pick--zone"><span>(GMT+00:00) London</span><ChevronDown size={16} /></div>
          <div className="subs-bars">{HOURS.map((h, i) => <i key={i} style={{ height: `${h}%` }} />)}</div>
          <div className="subs-hours"><span>12am</span><span>6am</span><span>12pm</span><span>6pm</span><span>9pm</span></div>
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, i) => <div key={i} className="subs-day"><span>{day}</span><i /><i /></div>)}
        </Example>
      </div>
    </div>
  );
}

function Example({ title, text, button, children }: { title: string; text: string; button: string; children: ReactNode }) {
  return (
    <section className="subs-card">
      <header><div><h2>{title}</h2><p>{text}</p></div><span className="subs-tag">Example</span></header>
      <div className="subs-example" aria-hidden>{children}</div>
      <a className="subs-lock" href="#/plans?step=plans"><Lock size={14} aria-hidden /> {button}</a>
    </section>
  );
}
