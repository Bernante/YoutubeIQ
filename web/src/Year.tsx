import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download } from 'lucide-react';
import type { YearInReview } from '../../server/year.ts';
import type { Me } from './api.ts';
import { videoLink } from './route.ts';
import { drawSlide, HEIGHT } from './slide.ts';
import { useApi } from './use-api.ts';
import { pictureName, saveCanvas, SIZE } from './win.ts';
import { journeyOf, slidesOf, words, type Slide } from './year-text.ts';

/** Year in Review: my channel's year as slides to swipe through and save, and the way it came. */
export function Year({ role }: { role: Me['role'] | null }) {
  const [year, setYear] = useState<number | null>(null);
  const { data: fresh, error } = useApi<YearInReview>('/api/year' + (year ? '?year=' + year : ''));
  const last = useRef<YearInReview | null>(null); // stays while another year loads, so the button pressed keeps the focus
  if (fresh) last.current = fresh;
  const data = last.current;
  if (error) return <p className="notice notice--error" role="alert">Couldn't load the year: {error}</p>;
  if (!data) return <span className="skeleton audit-skeleton" aria-label="Loading" />;
  return (
    <div className="audit year">
      <Slides data={data} role={role} onYear={setYear} />
      <Journey data={data} />
    </div>
  );
}

function Slides({ data, role, onYear }: { data: YearInReview; role: Me['role'] | null; onYear: (year: number) => void }) {
  const { channel, year, years, connected, why, video, videoNote } = data;
  const slides = useMemo(() => slidesOf(data), [data]);
  const row = useRef<HTMLUListElement>(null);
  const [said, setSaid] = useState<{ text: string; failed?: true } | null>(null);
  const turn = (by: 1 | -1) => row.current!.scrollBy({ left: by * (row.current!.firstElementChild as HTMLElement).offsetWidth }); // it stops at the next slide by itself
  return (
    <section className="card">
      <div className="card-head">
        <h2>{channel.title} in {year}</h2>
        <div className="year-tools">
          {years.length > 1 && <div className="segmented" role="group" aria-label="Year">{years.map((y) => <button key={y} className={y === year ? 'on' : undefined} aria-pressed={y === year} onClick={() => onYear(y)}>{y}</button>)}</div>}
          <button className="btn btn--ghost" aria-label="Previous slide" onClick={() => turn(-1)}><ChevronLeft size={16} aria-hidden /></button>
          <button className="btn btn--ghost" aria-label="Next slide" onClick={() => turn(1)}><ChevronRight size={16} aria-hidden /></button>
        </div>
      </div>
      {why && <p className="notice">{why} {!connected && role === 'owner' && <a href="#/channel-settings">Open Channel Settings</a>}</p>}
      <p className={said?.failed ? 'year-said loss' : 'year-said'} role="status">{said?.text}</p>
      <ul key={year} className="year-slides" ref={row} tabIndex={0} aria-label={`Slides of ${year}`}>
        {slides.map((slide) => (
          <SlideCard key={slide.key} slide={slide} channel={channel.title} onSaved={(failed) => setSaid(failed ? { text: `The picture was not made: ${failed}`, failed: true } : { text: `"${slide.title}" was saved as a picture on this device. Nothing was posted.` })} year={year} />
        ))}
      </ul>
      {videoNote && <p className="hint">{video ? '' : 'No best video: '}{videoNote}</p>}
      <p className="hint">Views, watch time and subscribers are YouTube Analytics' own numbers, by its days in Pacific time; it runs 2 to 3 days late. Uploads are your videos that are public now, by their day in Manila.</p>
    </section>
  );
}

function SlideCard({ slide, channel, year, onSaved }: { slide: Slide; channel: string; year: number; onSaved: (failed: string | null) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [drawn, setDrawn] = useState(false);
  useEffect(() => { drawSlide(canvas.current!, slide, channel).then(() => setDrawn(true), (err: Error) => onSaved(err.message)); }, [slide, channel]);
  const save = () => saveCanvas(canvas.current!, pictureName(channel, year, slide.key)).then(() => onSaved(null), (err: Error) => onSaved(err.message));
  return (
    <li>
      <canvas ref={canvas} width={SIZE} height={HEIGHT} role="img" aria-label={words(slide)} />
      <button className="btn btn--ghost" disabled={!drawn} onClick={save} aria-label={`Save as picture: ${slide.title}`}><Download size={14} aria-hidden /> Save as picture</button>
    </li>
  );
}

function Journey({ data }: { data: YearInReview }) {
  const { best, counted } = data.journey;
  return (
    <section className="card">
      <div className="card-head"><h2>Channel journey</h2></div>
      <ol className="year-stops">
        {journeyOf(data).map(({ when, what, detail, done, video }) => (
          <li key={what} className={done ? 'done' : undefined}>
            <span className="hint">{when}</span>
            <strong>{what}</strong>
            {detail && (video ? <a href={videoLink(video)}>{detail}</a> : <span>{detail}</span>)}
          </li>
        ))}
      </ol>
      {!best.length && <p className="hint">{counted ? 'No best day: YouTube Analytics has not counted a day with views yet.' : 'The best days and most dates come from YouTube Analytics, which gives nothing just now.'}</p>}
      <p className="hint">Views are those of the whole channel. A day of views is YouTube's, in Pacific time, so it can be a day earlier than the day in Manila.</p>
    </section>
  );
}
