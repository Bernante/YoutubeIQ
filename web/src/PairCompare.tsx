import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { PERIODS as DAYS, type Pair, type Period } from '../../server/compare.ts';
import type { Competitors } from '../../server/competitors.ts';
import { api, type Channel } from './api.ts';
import { MINE } from './ChannelPicker.tsx';
import { competitorsLink } from './route.ts';
import { niceMax } from './ViewsChart.tsx';

type PairAnswer = Awaited<ReturnType<Competitors['pair']>>;
type Shown = 'views' | 'subscribers';

const whole = (x: number) => x.toLocaleString('en-US');
const gain = (x: number) => x.toLocaleString('en-US', { signDisplay: 'exceptZero', maximumFractionDigits: 1 });
const percent = (x: number) => gain(x) + '%';
const dayText = (day: string) => new Date(day).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
/** From here on YouTube gives subscribers in 3 digits only. */
const ROUNDED_FROM = 1_000;

/** My channel against one competitor: growth in percent from the same day, and the numbers next to each other. `asked`: the address names `versus`, so this part comes into view. */
export function PairCompare({ others, versus, asked, colors }: { others: Channel[]; versus: string; asked: boolean; colors: Map<string, string> }) {
  const [data, setData] = useState<PairAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [period, setPeriod] = useState<Period>('7days');
  const [metric, setMetric] = useState<Shown>('views');
  const ref = useRef<HTMLElement>(null);
  useEffect(() => { if (asked) ref.current?.scrollIntoView({ block: 'nearest' }); }, [asked, versus, data === null]);
  useEffect(() => {
    const ctrl = new AbortController();
    api<PairAnswer>('GET', '/api/competitors/pair?with=' + versus, undefined, ctrl.signal)
      .then((d) => { setData(d); setError(null); }, (e: Error) => { if (e.name !== 'AbortError') { setData(null); setError(e.message); } });
    return () => ctrl.abort();
  }, [versus]);

  const loading = data !== null && data.other.id !== versus;
  const color = (data && colors.get(data.other.id)) ?? '#9ca8ff';
  return (
    <section ref={ref} className="pair card" aria-label="Compare with one competitor">
      <header className="card-head">
        <h2>You against one competitor</h2>
        <select className="dropdown" value={others.some((c) => c.id === versus) ? versus : ''} onChange={(e) => location.replace(competitorsLink({ versus: e.target.value }))} aria-label="Competitor to compare with">
          {!others.some((c) => c.id === versus) && <option value="" disabled>Pick a competitor</option>}
          {others.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
      </header>
      {error ? <p className="notice notice--error" role="alert">{error}</p> : !data ? <span className="skeleton pair-skeleton" aria-busy /> : (
        <div className={loading ? 'is-loading' : undefined} aria-busy={loading}>
          <div className="board-tools">
            <div className="segmented" role="group" aria-label="Growth of">
              {(['views', 'subscribers'] as const).map((m) => <button key={m} className={m === metric ? 'on' : ''} aria-pressed={m === metric} onClick={() => setMetric(m)}>{m === 'views' ? 'Views' : 'Subscribers'}</button>)}
            </div>
            <div className="segmented segmented--square" role="group" aria-label="Period of this comparison">
              {(Object.keys(DAYS) as Period[]).map((p) => <button key={p} className={p === period ? 'on' : ''} aria-pressed={p === period} onClick={() => setPeriod(p)}>{DAYS[p]} days</button>)}
            </div>
          </div>
          <PairPeriod data={data} period={period} metric={metric} color={color} />
        </div>
      )}
    </section>
  );
}

function PairPeriod({ data, period, metric, color }: { data: PairAnswer; period: Period; metric: Shown; color: string }) {
  const { views, subscribers, videos, missing } = data.periods[period];
  const shown = data.periods[period][metric];
  const any = views ?? videos ?? subscribers;
  /** One row for each number both channels have. */
  const rows: [label: string, you: string, other: string][] = [];
  const add = (p: Pair | null, total: string, gained: string, growth?: string) => {
    if (!p) return;
    const when = any && (p.from !== any.from || p.to !== any.to) ? ` (${dayText(p.from)} to ${dayText(p.to)})` : '';
    rows.push([total, whole(p.you.total), whole(p.other.total)], [gained + when, gain(p.you.gained), gain(p.other.gained)]);
    if (p === views) rows.push(['Views per day' + when, whole(p.you.perDay), whole(p.other.perDay)]);
    if (growth && p.you.growthPct !== null && p.other.growthPct !== null) rows.push([growth + when, percent(p.you.growthPct), percent(p.other.growthPct)]);
  };
  add(views, 'All views', 'Views gained', 'Growth in views');
  add(subscribers, 'Subscribers', 'Subscribers gained', 'Growth in subscribers');
  add(videos, 'Public videos', 'Change in public videos');
  if (views && videos?.you.total && videos.other.total && views.to === videos.to) {
    rows.push(['Average views per video', whole(Math.round(views.you.total / videos.you.total)), whole(Math.round(views.other.total / videos.other.total))]);
  }
  const rounded = subscribers && Math.max(subscribers.you.total, subscribers.other.total) >= ROUNDED_FROM;
  const key = (at: string | undefined, name: ReactNode) => <span className="pair-key"><i style={{ borderColor: at }} className={at === MINE ? '' : 'is-dashed'} aria-hidden />{name}</span>;
  return (
    <>
      {any && <p className="hint">Our own daily counts from {dayText(any.from)} to {dayText(any.to)}, only days counted for both channels.</p>}
      {missing.length > 0 && <ul className="pair-missing" aria-label="What is missing">{missing.map((m) => <li key={m}>{m}</li>)}</ul>}
      {shown && shown.line.length > 0 && (
        <>
          <h3>Growth in {metric} since {dayText(shown.from)}</h3>
          <p className="pair-legend">{key(MINE, 'You')}{key(color, data.other.title)}</p>
          <PairChart line={shown.line} name={data.other.title} color={color} metric={metric} />
        </>
      )}
      {rows.length > 0 && (
        <table className="table pair-table">
          <thead><tr><td /><th scope="col">{key(MINE, 'You')}</th><th scope="col">{key(color, data.other.title)}</th></tr></thead>
          <tbody>{rows.map(([label, you, other]) => <tr key={label}><th scope="row">{label}</th><td>{you}</td><td>{other}</td></tr>)}</tbody>
        </table>
      )}
      {rounded && <p className="hint">YouTube rounds subscribers from 1,000 up to 3 digits, so a small change may not show.</p>}
    </>
  );
}

const W = 720, H = 240, PAD = { l: 56, r: 16, t: 12, b: 28 };

/** Two lines of growth in percent that both start at 0; the other channel's is dashed. Hover shows a day, the table has all of them. */
function PairChart({ line, name, color, metric }: { line: Pair['line']; name: string; color: string; metric: Shown }) {
  const [hover, setHover] = useState<number | null>(null);
  const all = line.flatMap((p) => [p.you, p.other]);
  const top = Math.max(...all) > 0 ? niceMax(Math.max(...all)) : 0, low = Math.min(...all) < 0 ? -niceMax(-Math.min(...all)) : 0;
  const span = top - low || 1; // nothing moved: both lie on 0
  const t = line.map((p) => Date.parse(p.day)), t0 = t[0], t1 = t.at(-1)!;
  const x = (ms: number) => PAD.l + ((ms - t0) / (t1 - t0)) * (W - PAD.l - PAD.r);
  const y = (pct: number) => H - PAD.b - ((pct - low) / span) * (H - PAD.t - PAD.b);
  const path = (who: 'you' | 'other') => line.map((p, i) => `${i ? 'L' : 'M'}${x(t[i]).toFixed(1)},${y(p[who]).toFixed(1)}`).join('');
  const ticks = [...new Set([low, low / 2, 0, top / 2, top])];

  function onMove(e: PointerEvent<SVGRectElement>) {
    const box = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
    const at = ((e.clientX - box.left) / box.width) * W;
    setHover(t.reduce((best, ms, i) => (Math.abs(x(ms) - at) < Math.abs(x(t[best]) - at) ? i : best), 0));
  }
  const h = hover === null ? null : line[hover], at = hover === null ? 0 : x(t[hover]);
  return (
    <figure className="chart">
      <div className="chart-plot">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Growth in ${metric}: you ${percent(line.at(-1)!.you)}, ${name} ${percent(line.at(-1)!.other)}`}>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} className="chart-grid" />
              <text x={PAD.l - 8} y={y(v)} className="chart-axis" textAnchor="end" dominantBaseline="middle">{percent(v)}</text>
            </g>
          ))}
          <text x={PAD.l} y={H - 8} className="chart-axis">{dayText(line[0].day)}</text>
          <text x={W - PAD.r} y={H - 8} className="chart-axis" textAnchor="end">{dayText(line.at(-1)!.day)}</text>
          <path d={path('you')} className="chart-line" style={{ stroke: MINE }} />
          <path d={path('other')} className="chart-line" style={{ stroke: color, strokeDasharray: '7 5' }} />{/* on top: where both lie on each other, each still shows */}
          {h && <>
            <line x1={at} x2={at} y1={PAD.t} y2={H - PAD.b} className="chart-crosshair" />
            <circle cx={at} cy={y(h.other)} r={5} className="chart-dot" style={{ fill: color }} />
            <circle cx={at} cy={y(h.you)} r={5} className="chart-dot" style={{ fill: MINE }} />
          </>}
          <rect x={PAD.l} y={PAD.t} width={W - PAD.l - PAD.r} height={H - PAD.t - PAD.b} fill="transparent" onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
        </svg>
        {h && (
          <div className="chart-tip pair-tip" style={{ left: `${(at / W) * 100}%`, top: `${(Math.min(y(h.you), y(h.other)) / H) * 100}%`, transform: `translate(-${(at / W) * 100}%, calc(-100% - 12px))` }}>
            <strong>{percent(h.you)} <small>You</small></strong>
            <strong>{percent(h.other)} <small>{name}</small></strong>
            <span>{dayText(h.day)}</span>
          </div>
        )}
      </div>
      <details className="chart-table">
        <summary>Show as table</summary>
        <table className="table">
          <thead><tr><th>Day</th><th className="num">You</th><th className="num">{name}</th></tr></thead>
          <tbody>{line.map((p) => <tr key={p.day}><td>{dayText(p.day)}</td><td className="num">{percent(p.you)}</td><td className="num">{percent(p.other)}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  );
}
