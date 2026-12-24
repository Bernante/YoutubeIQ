import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Settings2, X } from 'lucide-react';
import { MIN_SHOWN, NUMBERS, type NumberName } from '../../server/live-numbers.ts';
import type { LiveStats as Stats } from '../../server/live-stats.ts';
import { api, type Me } from './api.ts';
import { dayText } from './calendar.ts';
import { about, LABELS, moment, SHORT, shown, valueOf } from './live-text.ts';
import { videoLink } from './route.ts';
import { useDismiss } from './use-dismiss.ts';
import { niceMax } from './ViewsChart.tsx';

const RELOAD_MS = 5 * 60_000; // reads our own checks, not YouTube

type Bar = { from: number; to: number; value: number; label: string };

const DAY = 86_400_000;
const dayBar = (day: string, value: number): Bar => ({ from: Date.parse(day), to: Date.parse(day) + DAY, value, label: dayText(day, { weekday: 'short', month: 'short', day: 'numeric' }) });

function barsOf(name: NumberName, { numbers }: Stats): Bar[] {
  if (name === 'subscribers') return numbers.subscribers.days.filter((d) => d.count !== null).map((d) => dayBar(d.day, d.count!));
  if (name === 'watch7d') return 'days' in numbers.watch7d ? numbers.watch7d.days.map((d) => dayBar(d.day, d.minutes)) : [];
  const period = numbers[name];
  return period.views === null ? [] : period.bars.map((b) => ({ from: Date.parse(b.from), to: Date.parse(b.to), value: b.views, label: `${moment(b.from)} to ${moment(b.to)}` }));
}

const W = 340, H = 132, PAD = { l: 38, r: 4, t: 10, b: 20 };

/** One bar per step of time, as wide as the time it covers, with a tooltip and a table. */
function Bars({ name, bars }: { name: NumberName; bars: Bar[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const t0 = bars[0].from, t1 = bars.at(-1)!.to, top = niceMax(Math.max(...bars.map((b) => b.value)));
  const x = (ms: number) => PAD.l + ((ms - t0) / (t1 - t0)) * (W - PAD.l - PAD.r);
  const y = (v: number) => H - PAD.b - (Math.max(v, 0) / top) * (H - PAD.t - PAD.b);
  const text = (b: Bar) => shown(name, b.value, true) + (name === 'watch7d' ? '' : name === 'subscribers' ? ' subscribers' : b.value === 1 ? ' view' : ' views');
  const tip = hover === null ? null : bars[hover], middle = tip && x((tip.from + tip.to) / 2);
  return (
    <figure className="chart live-chart">
      <div className="chart-plot">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${LABELS[name]}, ${bars.length} steps from ${bars[0].label} to ${bars.at(-1)!.label}`} onPointerLeave={() => setHover(null)}>
          {[0, top].map((v) => (
            <g key={v}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} className="chart-grid" />
              <text x={PAD.l - 6} y={y(v)} className="chart-axis" textAnchor="end" dominantBaseline="middle">{shown(name, v, false)}</text>
            </g>
          ))}
          <text x={PAD.l} y={H - 4} className="chart-axis">{bars[0].label.split(' to ')[0]}</text>
          <text x={W - PAD.r} y={H - 4} className="chart-axis" textAnchor="end">{bars.at(-1)!.label.split(' to ').at(-1)}</text>
          {bars.map((b, i) => {
            const slot = x(b.to) - x(b.from), wide = Math.max(1, Math.min(24, slot - 2)), left = (x(b.from) + x(b.to) - wide) / 2, high = y(0) - y(b.value), r = Math.min(3, wide / 2, high);
            return (
              <g key={b.from} onPointerMove={() => setHover(i)}>
                <rect x={x(b.from)} y={PAD.t} width={slot} height={H - PAD.t - PAD.b} fill="transparent" />
                {high > 0 && <path className={'live-bar' + (hover === i ? ' on' : '')} d={`M${left},${y(0)}v${r - high}q0,${-r} ${r},${-r}h${wide - 2 * r}q${r},0 ${r},${r}v${high - r}z`} />}
              </g>
            );
          })}
        </svg>
        {tip && <div className="chart-tip" style={{ left: `${Math.min(75, Math.max(25, (middle! / W) * 100))}%`, top: `${(y(tip.value) / H) * 100}%` }}><strong>{text(tip)}</strong><span>{tip.label}</span></div>}
      </div>
      <details className="chart-table">
        <summary>Show as table</summary>
        <table className="table">
          <thead><tr><th>Time</th><th className="num">{LABELS[name]}</th></tr></thead>
          <tbody>{bars.map((b) => <tr key={b.from}><td>{b.label}</td><td className="num">{shown(name, b.value, true)}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  );
}

/** The numbers of my channel right now, on every page; hover, tap or focus one for its chart and what it covers. */
export function LiveStats({ role }: { role: Me['role'] | null }) {
  const [stats, setStats] = useState<Stats | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<NumberName | null>(null);
  const [left, setLeft] = useState(0);
  const [choosing, setChoosing] = useState(false);
  const ref = useRef<HTMLElement>(null);
  const close = useCallback(() => setOpen(null), []);
  useDismiss(open !== null, close, ref);

  useEffect(() => {
    let last = 0;
    const load = () => {
      if (document.hidden || Date.now() - last < RELOAD_MS) return;
      last = Date.now();
      api<Stats>('GET', '/api/live-stats').then((s) => { setStats(s); setFailed(false); }, () => { setStats(null); setFailed(true); last = 0; }); // old numbers would pass for new ones
    };
    load();
    const timer = setInterval(load, 30_000); // asks only when 5 minutes have passed and the page is seen
    document.addEventListener('visibilitychange', load);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', load); };
  }, []);

  if (!stats) return <section className="live" aria-label="Real-time stats">{failed ? <span className="hint">Real-time stats: unavailable</span> : <span className="skeleton live-skeleton" aria-label="Loading real-time stats" />}</section>;
  const show = (name: NumberName, button: HTMLElement) => {
    setOpen(name);
    setLeft(button.offsetLeft - button.parentElement!.scrollLeft); // the row scrolls sideways on a phone
  };
  return (
    <section className="live" ref={ref} aria-label="Real-time stats of my channel" onPointerLeave={(e) => { if (e.pointerType === 'mouse') close(); }}
      onBlur={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) close(); }}>
      <div className="live-row">
        {stats.show.map((name) => {
          const value = valueOf(name, stats);
          return (
            <Fragment key={name}>
              <button className="live-number" aria-expanded={open === name}
                onPointerMove={(e) => { if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) show(name, e.currentTarget); }} // not when the row scrolls under a still mouse
                onFocus={(e) => show(name, e.currentTarget)} onClick={(e) => (e.detail === 0 && open === name ? close() : show(name, e.currentTarget))}>
                <strong>{value === null ? '–' : shown(name, value, stats.exact)}</strong> <span>{SHORT[name]}</span>
              </button>
              {open === name && <Popover name={name} stats={stats} left={left} />}
            </Fragment>
          );
        })}
        {role === 'owner' && <button className="icon-btn" aria-label="Choose the numbers" title="Choose the numbers" onPointerEnter={close} onFocus={close} onClick={() => setChoosing(true)}><Settings2 size={16} aria-hidden /></button>}
      </div>
      {choosing && <Choose stats={stats} onClose={() => setChoosing(false)} onSaved={(display) => setStats({ ...stats, ...display })} />}
    </section>
  );
}

function Popover({ name, stats, left }: { name: NumberName; stats: Stats; left: number }) {
  const value = valueOf(name, stats), bars = barsOf(name, stats), period = stats.numbers[name];
  const top = 'top' in period ? period.top : [];
  return (
    <div className="live-pop" style={{ '--left': `${left}px` } as React.CSSProperties}>
      <h2>{LABELS[name]}</h2>
      {value !== null && <p className="live-big">{shown(name, value, true)}</p>}
      {about(name, stats).map((line) => <p key={line} className="hint">{line}</p>)}
      {bars.length > 0 && <Bars key={name} name={name} bars={bars} />}
      {top.length > 0 && (
        <>
          <h3>Most of it came from</h3>
          <ul>{top.map((v) => <li key={v.id}><a href={videoLink(v.id)}>{v.title}</a><span>{shown(name, v.views, true)}</span></li>)}</ul>
        </>
      )}
    </div>
  );
}

/** Which numbers show, and how. */
function Choose({ stats, onSaved, onClose }: { stats: Stats; onSaved: (display: Pick<Stats, 'show' | 'exact'>) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [show, setShow] = useState<NumberName[]>(stats.show);
  const [exact, setExact] = useState(stats.exact);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { ref.current?.showModal(); }, []);
  async function save(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      onSaved(await api('POST', '/api/settings/live-stats', { show, exact }));
      ref.current?.close();
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }
  return (
    <dialog ref={ref} className="dialog dialog--small" aria-labelledby="live-title" onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current.close(); }}>
      <header className="dialog-head">
        <h2 id="live-title">Numbers at the top</h2>
        <button className="round-btn round-btn--32" onClick={() => ref.current?.close()} aria-label="Close"><X size={18} aria-hidden /></button>
      </header>
      <form className="live-choose" onSubmit={save}>
        <fieldset>
          <legend>Show at least {MIN_SHOWN}</legend>
          {NUMBERS.map((name) => {
            const on = show.includes(name);
            return <label key={name}><input type="checkbox" checked={on} disabled={on && show.length <= MIN_SHOWN} onChange={() => setShow(on ? show.filter((s) => s !== name) : [...show, name])} /> {LABELS[name]}</label>;
          })}
        </fieldset>
        <label><input type="checkbox" checked={exact} onChange={(e) => setExact(e.target.checked)} /> Exact values (1,234 instead of 1.2K)</label>
        {error && <p className="notice notice--error" role="alert">{error}</p>}
        <span className="popover-actions"><button className="btn btn--primary" disabled={saving}>Save</button></span>
      </form>
    </dialog>
  );
}
