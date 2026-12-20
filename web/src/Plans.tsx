import { useState } from 'react';
import { Check, ChevronLeft } from 'lucide-react';
import { PageError, useApi } from './vidiq-page.tsx';

type Size = { credits: number; month: number; year: number };
type Plan = { name: string; sizes: Size[] };
type Data = { free: boolean; currency: string; usage: { used: number; of: number; perMonth: number; kinds: { name: string; credits: number }[] }; plans: Plan[] };

// Buying happens only at vidIQ: youtubeIQ never takes a payment.
const CHECKOUT = 'https://app.vidiq.com/plans?step=plans';
const n = (x: number) => x.toLocaleString('en-US');
const KIND_COLOURS: Record<string, string> = { 'Keyword research': 'a', 'Outlier videos': 'b', 'Trending videos': 'c' };
const EXTRAS: Record<string, { badge: string; plus: string }> = {
  Boost: { badge: 'Fits your use', plus: 'Plus on vidiq.com: AI Coach with deep thinking and more' },
  MAX: { badge: 'Biggest value', plus: 'Plus on vidiq.com: Max Mode AI Coach and more' },
};
/** Credits one use costs, behind vidIQ's "that's about ... a month" lines. */
const USES = { Voiceovers: 28, 'Channel audits': 10, 'Music tracks': 25 };
const RESEARCH_COST = 5;
const QUESTIONS = [
  ['Do all vidIQ tools work on Free?', 'Yes. Every vidIQ tool works on every plan in ChatGPT and Claude. A plan only changes how many credits you get each month.'],
  ['What uses credits?', 'Each request uses credits. Research uses a few, and generating images or voiceovers uses more.'],
  ['What happens when I run out?', 'Your vidIQ requests pause until your free credits refill next month, or until you choose a plan with more credits.'],
  ['Can I cancel anytime?', 'Yes. Plans renew automatically, and you can cancel anytime in your account settings.'],
];

/** vidIQ's Plans page (seen live 2026-12-20): first what the free credits went to, then the plans. */
export function Plans({ step }: { step?: 'plans' }) {
  const { data, error } = useApi<Data>('/api/plans');
  if (error) return <PageError text={error} />;
  if (!data) return <p className="hint">Loading…</p>;
  const { used, of } = data.usage;
  const headline = used >= of ? `You've used all ${n(of)} free credits.` : `You've used ${n(used)} of ${n(of)} free credits.`;
  return data.free && !step ? <Usage data={data} headline={headline} /> : <PlanCards data={data} headline={headline} />;
}

function Usage({ data: { usage }, headline }: { data: Data; headline: string }) {
  return (
    <section className="usage">
      <p className="usage-over">Your vidIQ in ChatGPT and Claude</p>
      <h2>{headline}</h2>
      <div className="usage-line"><span>Free credits used</span><strong>{n(usage.used)} / {n(usage.of)}</strong></div>
      <div className="usage-bar">{usage.kinds.map((k) => <span key={k.name} className={'use-' + (KIND_COLOURS[k.name] ?? 'other')} style={{ width: `${(k.credits / usage.of) * 100}%` }} />)}</div>
      <ul className="usage-kinds">{usage.kinds.map((k) => <li key={k.name}><i className={'use-' + (KIND_COLOURS[k.name] ?? 'other')} />{k.name} <strong>{n(k.credits)} credits</strong></li>)}</ul>
      <p>Every vidIQ tool works on every plan in ChatGPT and Claude, Free included. A plan changes how many credits you get each month.</p>
      <a className="plan-cta plan-cta--small" href="#/plans?step=plans">See plans for you</a>
    </section>
  );
}

function PlanCards({ data, headline }: { data: Data; headline: string }) {
  const [yearly, setYearly] = useState(false);
  const [picked, setPicked] = useState<Record<string, number>>({});
  const money = (x: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: data.currency, minimumFractionDigits: Number.isInteger(x) ? 0 : 2, maximumFractionDigits: 2 }).format(x);
  const sizeOf = (p: Plan) => p.sizes[picked[p.name] ?? 0];
  const save = Math.max(0, ...data.plans.map((p) => { const s = sizeOf(p); return Math.round((1 - s.year / (s.month * 12)) * 100); }));
  // "13x Free", then "3x Boost": each plan against the smallest size of the one before it.
  const before = (i: number) => (i ? { name: data.plans[i - 1].name, credits: data.plans[i - 1].sizes[0].credits } : { name: 'Free', credits: data.usage.of });
  return (
    <div className="vq-page plans">
      {data.free && <a className="plans-back" href="#/plans"><ChevronLeft size={14} aria-hidden /> Your usage</a>}
      <h2>What each plan gives you in ChatGPT and Claude</h2>
      {data.free && <p className="plans-sub">{headline}</p>}
      <div className="plans-period" role="group" aria-label="Billing period">
        <button aria-pressed={!yearly} onClick={() => setYearly(false)}>Monthly</button>
        <button aria-pressed={yearly} onClick={() => setYearly(true)}>Annual {save > 0 && <span className="plans-save">Save up to {save}%</span>}</button>
      </div>
      <div className="plans-grid">
        {data.plans.map((p, i) => {
          const s = sizeOf(p), base = before(i);
          const research = n(Math.floor(s.credits / RESEARCH_COST));
          return (
            <article key={p.name} className={'plan' + (i ? ' plan--max' : '')}>
              {EXTRAS[p.name] && <span className="plan-badge">{EXTRAS[p.name].badge}</span>}
              <div className="plan-head">
                <h3>{p.name}</h3>
                <span className="plan-price">{yearly && <s>{money(s.month)}</s>} <strong>{money(yearly ? s.year / 12 : s.month)}</strong> /mo</span>
              </div>
              <p className="muted">{yearly ? `${money(s.year)} billed yearly, you save ${money(s.month * 12 - s.year)}` : 'Billed monthly'}</p>
              <div className="plan-block">
                <div className="plan-credits"><strong>{n(s.credits)}</strong> credits a month <span>{Math.floor(s.credits / base.credits)}x {base.name}</span></div>
                <div className="plan-sizes"><span>Credits</span>
                  <div role="group" aria-label={`Credits a month for ${p.name}`}>
                    {p.sizes.map((x, j) => <button key={x.credits} aria-pressed={x === s} onClick={() => setPicked({ ...picked, [p.name]: j })}>{n(x.credits)}</button>)}
                  </div>
                </div>
                {data.free && data.usage.perMonth <= s.credits && <p className="plan-pace"><Check size={14} aria-hidden /> Covers your whole month at your pace</p>}
              </div>
              <div className="plan-block">
                <p className="plan-about">In ChatGPT and Claude, that's about</p>
                <ul>{Object.keys(KIND_COLOURS).map((name) => <li key={name}>{name}<span><strong>{research}</strong> a month</span></li>)}</ul>
                <p className="plan-about">Also in your credits</p>
                <ul className="muted">{Object.entries(USES).map(([name, cost]) => <li key={name}>{name}<span><strong>{n(Math.floor(s.credits / cost))}</strong> a month</span></li>)}</ul>
                {EXTRAS[p.name] && <p className="plan-plus"><Check size={14} aria-hidden /> {EXTRAS[p.name].plus}</p>}
              </div>
              <a className="plan-cta" href={CHECKOUT} target="_blank" rel="noreferrer">Upgrade to {p.name}</a>
              <p className="plan-renews">Renews automatically. Cancel anytime.</p>
            </article>
          );
        })}
      </div>
      <section className="plans-faq">
        <h2>Questions about credits</h2>
        {QUESTIONS.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
      </section>
    </div>
  );
}
