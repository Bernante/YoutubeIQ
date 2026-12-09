import { useEffect, useState } from 'react';
import type { Channels, GrowthDays, GrowthMode } from '../../server/channels.ts';
import { api } from './api.ts';
import { n, Skeletons } from './video.tsx';

type Growth = Awaited<ReturnType<Channels['growth']>>;
type Metric = keyof Growth['channels'][number]['stats'];
type Period = keyof Growth['channels'][number]['periods'];

const METRICS = {
  views: 'Views',
  subscribers: 'Subscribers',
  videoCount: 'Public videos',
} satisfies Record<Metric, string>;
const MODES: GrowthMode[] = ['cumulative', 'daily', 'total'];
const PERIODS: Period[] = [7, 14, 28];
const COLORS = ['#2fe0a0', '#ffb547', '#9ca8ff', '#ff7b8a', '#78c6ff', '#dfabf4', '#e4dd7b', '#ff9478', '#b4dd88', '#59d5e8', '#f3abe2', '#e4c5a8', '#b2bafb'];
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' });
const date = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
const missing = 'Not enough history';
const delta = (value: number | null) => value === null ? missing : number.format(value);
const change = (value: number | null) => value === null ? '—' : percent.format(value / 100);
const tone = (value: number | null) => value === null || value === 0 ? '' : value > 0 ? 'gain' : 'loss';

export function CompetitorGrowth({ reload }: { reload: number }) {
  const [days, setDays] = useState<GrowthDays>(30);
  const [mode, setMode] = useState<GrowthMode>('cumulative');
  const [metric, setMetric] = useState<Metric>('views');
  const [normalize, setNormalize] = useState(false);
  const [period, setPeriod] = useState<Period>(7);
  const [data, setData] = useState<Growth | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const request = new AbortController();
    setError('');
    api<Growth>('GET', `/api/channels/growth?days=${days}&mode=${mode}&metric=${metric}&normalize=${normalize}`,
      undefined, request.signal)
      .then(setData, (err: Error) => { if (!request.signal.aborted) setError(err.message); });
    return () => request.abort();
  }, [days, mode, metric, normalize, reload]);

  const chartLoading = !data || data.days !== days || data.mode !== mode || data.metric !== metric || data.normalize !== normalize;

  return (
    <>
      <section className="card">
        <header className="card-head growth-head">
          <h2>Compare Performance</h2>
          <select className="growth-select" aria-label="Chart date range" value={days}
            onChange={(e) => setDays(Number(e.target.value) as GrowthDays)}>
            {[...PERIODS, 30].map((day) => <option value={day} key={day}>Last {day} days</option>)}
          </select>
        </header>
        <div className="growth-controls">
          <select className="growth-select" aria-label="Performance metric" value={metric}
            onChange={(e) => setMetric(e.target.value as Metric)}>
            {Object.entries(METRICS).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
          </select>
          <div className="segmented" role="group" aria-label="Chart mode">
            {MODES.map((value) => <button key={value} aria-pressed={value === mode}
              className={value === mode ? 'on' : ''} onClick={() => setMode(value)}>{value}</button>)}
          </div>
          <label className="growth-switch">
            <input type="checkbox" role="switch" checked={normalize} onChange={(e) => setNormalize(e.target.checked)} />
            Normalize
          </label>
        </div>
        {error ? <p className="notice notice--error" role="alert">Couldn't load growth data. {error}</p>
          : chartLoading ? <div aria-label="Loading performance"><Skeletons count={1} className="chart-skeleton" /></div>
          : <GrowthChart data={data} metric={METRICS[metric]} />}
        {normalize && <p className="hint card-foot">
          Each channel is divided by its own average for the selected range. If gains and losses cancel out, the line is unavailable.
        </p>}
      </section>
      {data && (
        <>
          <section className="card">
            <header className="card-head growth-head">
              <h2>Channel Growth</h2>
              <div className="segmented" role="group" aria-label="Growth period">
                {PERIODS.map((days) => <button key={days} aria-pressed={days === period}
                  className={days === period ? 'on' : ''} onClick={() => setPeriod(days)}>{days} days</button>)}
              </div>
            </header>
            <div className="growth-scroll" role="region" aria-label="Channel growth table" tabIndex={0}>
              <table className="table growth-table">
                <thead><tr><th>Channel</th><th className="num">Views Gained</th>
                  <th className="num">Growth Rate</th><th className="num">Avg. Daily Views</th></tr></thead>
                <tbody>
                  {data.channels.length === 0 && <tr><td colSpan={4}>No channels tracked yet.</td></tr>}
                  {data.channels.map((channel) => {
                    const p = channel.periods[period];
                    return <tr key={channel.id}>
                      <th scope="row">{channel.title}</th>
                      {p.enoughHistory ? <>
                        <td className="num">{delta(p.viewsGained)}</td>
                        <td className="num" title={p.growthRatePct === null ? 'Starting views were zero' : undefined}>{change(p.growthRatePct)}</td>
                        <td className="num">{delta(p.avgDailyViews)}</td>
                      </> : <td colSpan={3} className="num hint">{missing}</td>}
                    </tr>;
                  })}
                </tbody>
              </table>
            </div>
          </section>
          <ChannelStats data={data} />
        </>
      )}
    </>
  );
}

function ChannelStats({ data }: { data: Growth }) {
  const [metric, setMetric] = useState<Metric>('views');
  return (
    <section className="card">
      <header className="card-head growth-head">
        <h2>Channel Stats</h2>
        <select className="growth-select" aria-label="Channel Stats metric" value={metric}
          onChange={(e) => setMetric(e.target.value as Metric)}>
          {Object.entries(METRICS).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select>
      </header>
      <div className="growth-scroll" role="region" aria-label="Weekly channel stats table" tabIndex={0}>
        <table className="table growth-table">
          <thead><tr><th>Channel</th><th className="num">Total</th><th className="num">This Week</th>
            <th className="num">Previous Week</th><th className="num">Change</th></tr></thead>
          <tbody>
            {data.channels.length === 0 && <tr><td colSpan={5}>No channels tracked yet.</td></tr>}
            {data.channels.map((channel) => {
              const s = channel.stats[metric];
              return <tr key={channel.id}>
                <th scope="row">{channel.title}</th>
                <td className="num">{s.total === null ? '—' : number.format(s.total)}</td>
                <td className="num">{delta(s.thisWeek)}</td><td className="num">{delta(s.previousWeek)}</td>
                <td className={`num ${tone(s.vsPreviousWeekPct)}`}>{change(s.vsPreviousWeekPct)}</td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>
      <p className="hint card-foot">Rolling 7-day periods ending at each channel's latest snapshot.</p>
      {data.updatedAt && <p className="hint card-foot">Last snapshot {new Date(data.updatedAt).toLocaleString()}</p>}
    </section>
  );
}

function GrowthChart({ data, metric }: { data: Growth; metric: string }) {
  const series = data.channels.map((channel, i) => ({
    ...channel, color: COLORS[i % COLORS.length],
  }));
  const all = series.flatMap((channel) => channel.points.filter((p) => p.value !== null));
  if (!all.length) return (
    <div className="growth-empty">
      <p>{series.length ? 'No data for this metric and range yet.' : 'Add a competitor to start tracking growth.'}</p>
    </div>
  );

  const times = all.map((p) => Date.parse(p.day));
  const start = Math.min(...times);
  const end = Math.max(...times);
  const values = all.map((p) => p.value!);
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values) || (min === 0 ? 1 : 0);
  const x = (day: string) => start === end ? 360 : 58 + (Date.parse(day) - start) / (end - start) * 624;
  const y = (value: number) => 186 - (value - min) / (max - min) * 168;
  const formatted = (value: number) => data.normalize ? number.format(value) + '×' : n(value);

  return (
    <figure className="chart growth-chart">
      <div className="growth-scroll">
        <svg viewBox="0 0 698 214" role="img" aria-label={`${metric} by channel, ${data.mode} (UTC)`}>
          {[0, 0.25, 0.5, 0.75, 1].map((fraction) => {
            const value = min + fraction * (max - min);
            return <g key={fraction}>
              <line x1="58" x2="682" y1={y(value)} y2={y(value)} className="chart-grid" />
              <text x="49" y={y(value)} textAnchor="end" dominantBaseline="middle" className="chart-axis">{formatted(value)}</text>
            </g>;
          })}
          <text x={start === end ? 360 : 58} y="207" textAnchor={start === end ? 'middle' : 'start'}
            className="chart-axis">{date.format(start)}</text>
          {start !== end && <text x="682" y="207" textAnchor="end" className="chart-axis">{date.format(end)}</text>}
          {series.map((channel) => {
            let connect = false;
            const path = channel.points.map(({ day, value }) => {
              if (value === null) { connect = false; return ''; }
              const point = `${connect ? 'L' : 'M'}${x(day)},${y(value)}`;
              connect = true;
              return point;
            }).join(' ');
            return <g key={channel.id}>
              <path d={path} className="growth-line" stroke={channel.color} />
              {channel.points.map(({ day, value }) => value === null ? null : (
                <circle key={day} cx={x(day)} cy={y(value)} r="3" fill={channel.color}>
                  <title>{channel.title} · {date.format(Date.parse(day))} · {formatted(value)}</title>
                </circle>
              ))}
            </g>;
          })}
        </svg>
      </div>
      <figcaption className="growth-legend">
        {series.map((channel) => <span key={channel.id}>
          <i style={{ backgroundColor: channel.color }} aria-hidden="true" />{channel.title}
          {!channel.points.some((p) => p.value !== null) && <small> ({missing.toLowerCase()})</small>}
        </span>)}
      </figcaption>
    </figure>
  );
}
