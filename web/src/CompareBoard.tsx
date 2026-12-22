import { useState, type ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight, ChevronDown, Plus, Trophy } from 'lucide-react';
import { PERIODS as DAYS, type Compared, type Metric, type Period } from '../../server/compare.ts';
import type { Competitors } from '../../server/competitors.ts';
import { growthText, ranked, visibleRows } from './leaderboard.ts';
import { Chip } from './Outliers.tsx';
import { shortNumber } from './score.ts';
import { Skeletons } from './video.tsx';

export type Comparison = Awaited<ReturnType<Competitors['compared']>>;
type Row = Comparison['channels'][number];

const DAY = 86_400_000;
const PERIODS: Record<Period, string> = { '7days': '7 days', '30days': '30 days' };
const TOTALS: Record<Metric, { tab: string; title: string }> = {
  views: { tab: 'Views', title: 'Total views' }, subscribers: { tab: 'Subscribers', title: 'Total subscribers' }, videos: { tab: 'Videos', title: 'Total videos' },
};
const AVERAGES: Record<Metric, string> = { views: 'Average daily views', subscribers: 'Average subscribers/day', videos: 'Average public videos/day' };
const METRICS = Object.keys(TOTALS) as Metric[];
const signed = new Intl.NumberFormat('en-US', { notation: 'compact', signDisplay: 'exceptZero' });
const date = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/** Two ranked lists: what each channel gained in the period, and how that compares with the period before. */
export function CompareBoard({ data, colors, anyTracked, onTrack }: {
  data: Comparison | null; colors: Map<string, string>; anyTracked: boolean; onTrack: () => void;
}) {
  const [metric, setMetric] = useState<Metric>('views');
  const [average, setAverage] = useState(false);
  const [period, setPeriod] = useState<Period>('7days');
  const [hot, setHot] = useState<string | null>(null);
  const of = (r: Row): Compared => r.periods[period][metric];
  const amount = (r: Row) => (average ? of(r).perDay : of(r).value);
  const growth = (r: Row) => of(r).growthPct;
  const pick = (m: Metric, avg: boolean) => { setMetric(m); setAverage(avg); };

  const rows = data?.channels ?? [], until = data?.until ?? null;
  /** Channels counted for less than the period (a day less is fine: the 30th day is being deleted): their numbers cover only the days since then. */
  const late = rows.filter((r) => until && (!r.since || Date.parse(until) - Date.parse(r.since) < (DAYS[period] - 1) * DAY));
  const empty = !rows.some((r) => !r.isMine);
  const byAmount = ranked(rows, amount), byGrowth = ranked(rows, growth);
  const most = Math.max(0, ...rows.map(amount));

  const list = (sorted: Row[], hasRank: (r: Row) => boolean, chart: (r: Row) => ReactNode, stat: (r: Row) => ReactNode) => (
    <ol className="rank-list" onPointerLeave={() => setHot(null)}>
      {visibleRows(sorted.length, sorted.findIndex((r) => r.isMine)).map((i, at) => {
        if (i === null) return <li key={'gap' + at} className="rank-row" aria-hidden><span className="rank-gap">···</span></li>;
        const r = sorted[i];
        return (
          <li key={r.id} className={'rank-row' + (r.isMine ? ' rank-row--me' : '') + (hot && hot !== r.id ? ' is-dim' : '')} onPointerEnter={() => setHot(r.id)}>
            <span className="rank-no">{hasRank(r) ? i + 1 : ''}</span>
            <span className="rank-name" title={r.title}><i style={{ background: colors.get(r.id) }} aria-hidden /><span>{r.isMine ? 'You' : r.title}</span></span>
            <span className="rank-chart">{chart(r)}</span>
            <span className="rank-stat">{stat(r)}</span>
          </li>
        );
      })}
    </ol>
  );

  return (
    <section aria-label="Compare performance">
      {!empty && <Headline metric={metric} period={period} byAmount={byAmount} growth={growth} />}
      <div className="board-tools">
        <div className="segmented" role="group" aria-label="Select metric">
          {METRICS.map((m) => <button key={m} className={!average && m === metric ? 'on' : ''} aria-pressed={!average && m === metric} onClick={() => pick(m, false)}>{TOTALS[m].tab}</button>)}
          <Chip label="Averages" value={average ? AVERAGES[metric] : undefined} done={false} icon={<ChevronDown size={16} aria-hidden />}>
            {METRICS.map((m) => <button key={m} className="menu-item" aria-pressed={average && m === metric} onClick={() => pick(m, true)}>{AVERAGES[m]}</button>)}
          </Chip>
        </div>
        <div className="segmented segmented--square" role="group" aria-label="Channel stats time period">
          {(Object.keys(PERIODS) as Period[]).map((p) => <button key={p} className={p === period ? 'on' : ''} aria-pressed={p === period} onClick={() => setPeriod(p)}>{PERIODS[p]}</button>)}
        </div>
      </div>
      {data && !empty && (
        <p className="hint board-note" role="status">
          Our own daily counts{until && ` up to ${date.format(Date.parse(until))}`}, kept 30 days.
          {late.length > 0 && ` Counted for less than ${PERIODS[period]}: ${late.map((r) => `${r.isMine ? 'you' : r.title}${r.since ? ` (since ${date.format(Date.parse(r.since))})` : ''}`).join(', ')}.`}
        </p>
      )}
      {!data ? <div className="board" aria-busy><Skeletons count={2} className="board-skeleton" /></div> : empty ? (
        <div className="board-empty">
          <span className="board-trophy"><Trophy size={28} aria-hidden /></span>
          <h3>{anyTracked ? 'No competitors selected' : 'No competitors to compare'}</h3>
          <p>{anyTracked ? 'Select' : 'Track'} competitors to see where you rank.</p>
          <button className="btn btn--primary" onClick={onTrack}>{anyTracked ? 'Select' : 'Track'} competitors</button>
        </div>
      ) : (
        <>
          <div className="board">
            <div>
              <header className="rank-head"><h3>{average ? AVERAGES[metric] : TOTALS[metric].title}</h3><span>Last {PERIODS[period]}</span></header>
              {list(byAmount, () => true,
                (r) => (amount(r) > 0 ? <span className="rank-bar" style={{ width: `${(amount(r) / most) * 100}%`, background: colors.get(r.id) }} /> : null),
                (r) => <strong>{shortNumber(amount(r))}</strong>)}
            </div>
            <div>
              <header className="rank-head"><h3>Growth</h3><span>{period === '30days' ? 'Pick 7 days to compare: counts are kept 30 days' : `vs previous ${PERIODS[period]}`}</span></header>
              {list(byGrowth, (r) => growth(r) !== null,
                (r) => <Line gains={of(r).series} color={colors.get(r.id)} days={DAYS[period]} until={until} metric={metric} />,
                (r) => <Growth pct={growth(r)} />)}
            </div>
          </div>
          <div className="board-add"><button className="link-btn" onClick={onTrack}><Plus size={16} aria-hidden /> Track competitor</button></div>
        </>
      )}
    </section>
  );
}

/** "You're #4 of 4 for views.", with my growth rank when there is one. */
function Headline({ metric, period, byAmount, growth }: { metric: Metric; period: Period; byAmount: Row[]; growth: (r: Row) => number | null }) {
  const at = byAmount.findIndex((r) => r.isMine);
  if (at < 0) return null;
  const mine = growth(byAmount[at]);
  const faster = mine === null ? 0 : byAmount.filter((r) => (growth(r) ?? -Infinity) > mine).length;
  return (
    <div className="board-headline">
      <h2>You're #{at + 1} of {byAmount.length} for {metric}{mine !== null && <>, and <span className={mine > 0 ? 'up' : undefined}>#{faster + 1} for growth</span></>}.</h2>
      {mine !== null && (
        <p>You're {mine >= 0 ? 'up' : 'down'} {growthText(mine)} on the previous {PERIODS[period]}. {faster === 0 ? 'No channel grew faster.' : `${faster} ${faster === 1 ? 'channel' : 'channels'} grew faster.`}</p>
      )}
    </div>
  );
}

function Growth({ pct }: { pct: number | null }) {
  if (pct === null) return <span className="rank-none">–</span>;
  const Arrow = pct >= 0 ? ArrowUpRight : ArrowDownRight;
  return <strong className={pct >= 0 ? 'up' : 'down'}><Arrow size={14} aria-label={pct >= 0 ? 'Up' : 'Down'} /><span>{growthText(pct)}</span></strong>;
}

/** What the channel gained in each part of a period: the previous period pale, this one full. Hover shows one part. */
function Line({ gains, color, days, until, metric }: { gains: (number | null)[]; color: string | undefined; days: number; until: string | null; metric: Metric }) {
  const [at, setAt] = useState<number | null>(null);
  const known = gains.filter((g) => g !== null);
  if (known.length < 2 || !until) return null;
  const low = Math.min(0, ...known), span = Math.max(...known) - low || 1;
  const last = gains.length - 1, half = gains.length / 2;
  /** Places in the 200 x 24 drawing. */
  const points = gains.map((g, i) => (g === null ? null : { x: 2 + (i * 196) / last, y: 22 - ((g - low) / span) * 20 }));
  const path = (from: number, to: number) => points.slice(from, to).flatMap((p) => p ?? []).map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('');
  const point = at === null ? null : points[at];
  const gain = Math.round((at === null ? null : gains[at]) ?? 0);
  const dayOf = (i: number) => date.format(Date.parse(until) + (-2 * days + (i * days) / half) * DAY);
  return (
    <span className="rank-line" style={{ color }} onMouseLeave={() => setAt(null)} onMouseMove={(e) => {
      const box = e.currentTarget.getBoundingClientRect();
      setAt(Math.min(last, Math.max(0, Math.round(((e.clientX - box.left) / box.width) * last))));
    }}>
      <svg viewBox="0 0 200 24" height={24} width="100%" preserveAspectRatio="none" aria-hidden>
        <path d={path(0, half + 1)} opacity={0.35} /><path d={path(half, gains.length)} />
      </svg>
      {at !== null && point && (
        <>
          <span className="rank-dot" style={{ left: `${point.x / 2}%`, top: point.y }} />
          <span className="rank-tip" style={{ left: `${point.x / 2}%`, transform: `translateX(-${point.x / 2}%)` }}>
            {signed.format(gain)} {Math.abs(gain) === 1 ? metric.slice(0, -1) : metric}<small>{dayOf(at)} – {dayOf(at + 1)}</small>
          </span>
        </>
      )}
    </span>
  );
}
