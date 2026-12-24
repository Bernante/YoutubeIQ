import { useState } from 'react';
import { CalendarDays, Star } from 'lucide-react';
import { SLOT_HOURS, type BestTime as Best } from '../../server/best-time.ts';
import { at, dayOf, whenText } from './calendar.ts';
import { DAYS, headline, hourText, notPeak, slotText, standIn, verdict } from './best-time-text.ts';
import { calendarLink } from './route.ts';
import { useApi } from './use-api.ts';

const WEEK = [1, 2, 3, 4, 5, 6, 0]; // from Monday
const HOURS = Array.from({ length: 24 / SLOT_HOURS }, (_, i) => i * SLOT_HOURS);
const NAMES = { mine: 'My videos', tracked: 'Channels I follow' };

/** Best Time to Post: a map of day and hour, a score for a time, and when my videos get their views. */
export function BestTime() {
  const { data: best, error } = useApi<Best>('/api/best-time');
  if (error) return <p className="notice notice--error" role="alert">Couldn't load the best times: {error}</p>;
  if (!best) return <span className="skeleton audit-skeleton" aria-label="Loading" />;
  return (
    <div className="audit best">
      <TimeMap best={best} />
      <Score best={best} />
      <Weekdays weekdays={best.weekdays} />
      <Hours hours={best.hours} />
      <p className="hint">All of this is youtubeIQ's own measure. It is not YouTube's chart "When your viewers are on YouTube", which YouTube shows only in YouTube Studio.</p>
    </div>
  );
}

function TimeMap({ best }: { best: Best }) {
  const [show, setShow] = useState(best.used);
  const [picked, setPicked] = useState<{ day: number; hour: number } | null>(null);
  const map = best[show], cell = (day: number, hour: number) => map.cells.find((c) => c.day === day && c.hour === hour);
  const about = picked && cell(picked.day, picked.hour);
  return (
    <section className="card">
      <div className="card-head">
        <h2>Best times</h2>
        <div className="segmented" role="group" aria-label="Whose videos">
          {(['mine', 'tracked'] as const).map((of) => <button key={of} className={show === of ? 'on' : ''} aria-pressed={show === of} onClick={() => setShow(of)}>{NAMES[of]}</button>)}
        </div>
      </div>
      <p className="best-headline">{headline(map)}</p>
      {show === 'mine' && standIn(best) && <p>{standIn(best)}</p>}
      <p className="hint">{show === 'tracked' && best.used === 'tracked' && map.videos > 0 && 'This is the pattern of other channels, not yours: there are too few videos of your own yet. '}{map.note}</p>
      {map.cells.length > 0 && (
        <>
          <table className="best-map">
            <caption className="hint">When a video came out, in Manila time. The big number: times the usual views (the middle video). The small one: how many videos it rests on. A dash: no video that counts here came out then.</caption>
            <thead><tr><td />{HOURS.map((hour) => <th key={hour} scope="col">{hourText(hour)}</th>)}</tr></thead>
            <tbody>
              {WEEK.map((day) => (
                <tr key={day}>
                  <th scope="row"><abbr title={DAYS[day]}>{DAYS[day].slice(0, 3)}</abbr></th>
                  {HOURS.map((hour) => {
                    const c = cell(day, hour), on = picked?.day === day && picked.hour === hour;
                    if (!c) return <td key={hour}><span className="best-cell best-cell--none" title={`${slotText({ day, hour })}: no video that counts here`}>–</span></td>;
                    const strength = c.times === null ? 0 : Math.round(50 * Math.min(2, c.times) / 2); // percent of mint; the text stays readable
                    return (
                      <td key={hour}>
                        <button className={'best-cell' + (c.peak ? ' best-cell--peak' : '')} style={{ background: `color-mix(in srgb, var(--accent) ${strength}%, var(--surface-2))` }}
                          aria-pressed={on} title={`${slotText(c)}: ${c.channels.join(', ')}`} onClick={() => setPicked(on ? null : { day, hour })}
                          aria-label={`${slotText(c)}: ${c.times === null ? 'too little data' : `${c.times} times the usual views`}, ${c.videos} ${c.videos === 1 ? 'video' : 'videos'} of ${c.channels.join(', ')}${c.peak ? ', peak time' : ''}`}>
                          {c.times === null ? <span className="best-few">too few</span> : <strong>{c.peak && <Star size={12} fill="currentColor" aria-hidden />}{c.times.toFixed(1)}</strong>}
                          <small>{c.videos}</small>
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="best-about" role="status">
            {about ? <><strong>{slotText(about)}:</strong> {about.videos} {about.videos === 1 ? 'video' : 'videos'} of {about.channels.join(', ')}, {about.better} with more views than usual. {about.times === null ? 'It takes 3 to say anything.' : `The middle one got ${about.times} times the usual views.${about.peak ? ' A peak: luck hardly explains it.' : ' Not a peak. ' + notPeak(about.times)}`}</>
              : 'Click a time to see whose videos it rests on.'}
          </p>
        </>
      )}
    </section>
  );
}

function Score({ best }: { best: Best }) {
  const [day, setDay] = useState(() => dayOf(new Date()));
  const [time, setTime] = useState('18:00');
  const when = day && time ? at(day, time) : null, said = when && verdict(best, when);
  return (
    <section className="card">
      <div className="card-head"><h2>Score a time</h2><a className="btn btn--ghost" href={calendarLink({})}><CalendarDays size={16} aria-hidden /> Calendar</a></div>
      <div className="best-form">
        <label className="field">Day<input type="date" value={day} max="9999-12-31" onChange={(e) => setDay(e.target.value)} /></label>
        <label className="field">Time in Manila<input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
        <p role="status">{said ? <><strong>{whenText(when)}</strong><br />{said.long}</> : 'Choose a day and a time.'}</p>
      </div>
      <p className="hint">50 is as many views as usual, 100 is twice as many or more. The Calendar marks your planned videos by the same rule.</p>
    </section>
  );
}

/** Columns over a line at 1, the average. */
function Columns({ items, label }: { items: { name: string; tick: string; times: number }[]; label: string }) {
  const top = Math.max(1.5, ...items.map((i) => i.times));
  return (
    <div className="best-columns" role="img" aria-label={`${label}: ${items.map((i) => `${i.name} ${i.times}`).join(', ')}`}>
      <span className="best-average" style={{ bottom: `${100 / top}%` }} />
      {items.map((i) => (
        <span key={i.name} className="best-column" title={`${i.name}: ${i.times} times the average`}>
          {items.length < 10 && <span className="best-value" style={{ bottom: `${(100 * i.times) / top}%` }}>{i.times}</span>}
          <span className="best-bar" style={{ height: `${(100 * i.times) / top}%` }} />
          <span className="best-tick">{i.tick}</span>
        </span>
      ))}
    </div>
  );
}

function Weekdays({ weekdays }: { weekdays: Best['weekdays'] }) {
  return (
    <section className="card">
      <div className="card-head"><h2>Views by day of the week</h2></div>
      {!weekdays.connected ? <p>{weekdays.reconnect ? 'The Google connection of your channel no longer works.' : 'Your channel is not connected to Google.'} These views come from YouTube Analytics. <a href="#/channel-settings">Open Channel Settings</a></p>
        : 'error' in weekdays ? <p className="notice notice--error">No views by day just now: {weekdays.error}</p> : (
          <>
            {weekdays.days.length > 0 && <Columns label="Views by day, 1 is an average day" items={WEEK.map((day) => ({ name: DAYS[day], tick: DAYS[day].slice(0, 3), times: weekdays.days.find((d) => d.day === day)!.times }))} />}
            <p className="hint">{weekdays.note} These are YouTube Analytics' days, in Pacific time: a day there runs from 3 or 4 PM in Manila to the same time a day later. They show when your views came, which also follows the days you posted on.</p>
          </>
        )}
    </section>
  );
}

function Hours({ hours: { hours, bestHour, status, note } }: { hours: Best['hours'] }) {
  return (
    <section className="card">
      <div className="card-head"><h2>Views by hour of the day</h2></div>
      {status === 'ready' && <p className="best-headline">The busiest 3 hours begin at {hourText(bestHour)}, in Manila time.</p>}
      {hours.length > 0 && <Columns label="Views by hour in Manila, 1 is an average hour" items={hours.map((h) => ({ name: hourText(h.hour), tick: h.hour % 3 ? '' : hourText(h.hour), times: h.activity }))} />}
      <p className="hint">{note}</p>
    </section>
  );
}
