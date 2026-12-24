import { useState, type PointerEvent } from 'react';
import { n } from './video.tsx';

type Snapshot = { takenAt: string; views: number; note?: string };

const W = 640, H = 240, PAD = { l: 56, r: 16, t: 12, b: 28 };

/** Rounds the top of the views axis up to a readable number (1, 2, 2.5 or 5 x 10^n). */
export function niceMax(x: number) {
  if (x <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(x));
  return ([1, 2, 2.5, 5, 10].find((m) => m * p >= x) ?? 10) * p;
}

/** Views (or views per hour) over time from our own checks: one mint line, crosshair + tooltip on hover, table below. `daily`: one point a day, no times. */
export function ViewsChart({ snapshots, label = 'Views', unit = 'views', daily = false }: { snapshots: Snapshot[]; label?: string; unit?: string; daily?: boolean }) {
  const [hover, setHover] = useState<number | null>(null);
  if (snapshots.length < 2) return <p className="hint">The chart needs two view checks; this video has {snapshots.length}.</p>;

  const t = snapshots.map((s) => Date.parse(s.takenAt));
  const t0 = t[0], t1 = t[t.length - 1];
  const top = niceMax(Math.max(...snapshots.map((s) => s.views)));
  const x = (ms: number) => PAD.l + ((ms - t0) / (t1 - t0)) * (W - PAD.l - PAD.r);
  const y = (v: number) => H - PAD.b - (Math.max(v, 0) / top) * (H - PAD.t - PAD.b);
  const path = snapshots.map((s, i) => `${i ? 'L' : 'M'}${x(t[i]).toFixed(1)},${y(s.views).toFixed(1)}`).join('');
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * top);
  const fmtTime = (ms: number) => new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', ...(!daily && { hour: 'numeric' }) });
  const fmtExact = (at: string) => (daily ? fmtTime(Date.parse(at)) : new Date(at).toLocaleString());

  function onMove(e: PointerEvent<SVGRectElement>) {
    const box = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
    const ms = t0 + (((e.clientX - box.left) / box.width) * W - PAD.l) / (W - PAD.l - PAD.r) * (t1 - t0);
    let best = 0;
    for (let i = 1; i < t.length; i++) if (Math.abs(t[i] - ms) < Math.abs(t[best] - ms)) best = i;
    setHover(best);
  }

  const h = hover === null ? null : { s: snapshots[hover], cx: x(t[hover]), cy: y(snapshots[hover].views) };
  return (
    <figure className="chart">
      <div className="chart-plot">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label} over time, ${n(snapshots[0].views)} to ${n(snapshots[snapshots.length - 1].views)}`}>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} className="chart-grid" />
              <text x={PAD.l - 8} y={y(v)} className="chart-axis" textAnchor="end" dominantBaseline="middle">{n(v)}</text>
            </g>
          ))}
          <text x={PAD.l} y={H - 8} className="chart-axis">{fmtTime(t0)}</text>
          <text x={W - PAD.r} y={H - 8} className="chart-axis" textAnchor="end">{fmtTime(t1)}</text>
          <path d={path} className="chart-line" />
          {h && <>
            <line x1={h.cx} x2={h.cx} y1={PAD.t} y2={H - PAD.b} className="chart-crosshair" />
            <circle cx={h.cx} cy={h.cy} r={5} className="chart-dot" />
          </>}
          <rect x={PAD.l} y={PAD.t} width={W - PAD.l - PAD.r} height={H - PAD.t - PAD.b} fill="transparent"
            onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
        </svg>
        {h && (
          <div className="chart-tip" style={{ left: `${(h.cx / W) * 100}%`, top: `${(h.cy / H) * 100}%` }}>
            <strong>{h.s.views.toLocaleString('en-US')} {unit}</strong>
            <span>{fmtExact(h.s.takenAt)}</span>
            {h.s.note && <span>{h.s.note}</span>}
          </div>
        )}
      </div>
      <details className="chart-table">
        <summary>Show as table</summary>
        <table className="table">
          <thead><tr><th>{daily ? 'Day' : 'Checked'}</th><th className="num">{label}</th>{daily && <th>Covers</th>}</tr></thead>
          <tbody>
            {snapshots.map((s) => <tr key={s.takenAt}><td>{fmtExact(s.takenAt)}</td><td className="num">{s.views.toLocaleString('en-US')}</td>{daily && <td>{s.note}</td>}</tr>)}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
