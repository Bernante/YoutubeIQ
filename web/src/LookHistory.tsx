import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Looks } from '../../server/video-looks.ts';
import { ABOUT_CHANGES, changeName, effect, noChanges, placeText, thumbnails } from './looks.ts';
import { useApi } from './use-api.ts';

const when = (iso: string) => new Date(iso).toLocaleString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** A followed video's title and thumbnail changes, and every thumbnail we have of it, as the panel on YouTube shows them. */
export function LookHistory({ id }: { id: string }) {
  const { data, error } = useApi<Looks>(`/api/videos/${id}/changes`);
  const [at, setAt] = useState(0);
  if (error) return <p className="notice notice--error">Couldn't load the title and thumbnail history: {error}</p>;
  if (!data) return null;
  const pictures = thumbnails(id, data), none = noChanges(data, when), now = pictures[at];
  const go = (step: number) => setAt((at + step + pictures.length) % pictures.length);
  return (
    <section className="looks">
      <h3 className="section-title">Title and thumbnail history</h3>
      {now && <div className="looks-gallery">
        <img src={now.picture} alt="Thumbnail" />
        <div>
          <span className="hint" aria-live="polite">{placeText(pictures, at, when)}</span>
          {pictures.length > 1 && <>
            <button className="round-btn round-btn--32" onClick={() => go(-1)} aria-label="Newer thumbnail"><ChevronLeft size={18} aria-hidden /></button>
            <button className="round-btn round-btn--32" onClick={() => go(1)} aria-label="Older thumbnail"><ChevronRight size={18} aria-hidden /></button>
          </>}
          <a href={now.picture} download={now.file}>Download</a>
        </div>
      </div>}
      {none ? <p className="hint">{none}</p> : <>
        <ul className="looks-list">
          {data.changes.map((c) => {
            const { text, tone } = effect(c);
            return (
              <li key={c.kind + c.changedAt}>
                <div><strong>{changeName(c)}</strong><span className="hint">{when(c.changedAt)}</span><span className={'tone-' + tone}>{text}</span></div>
                {c.kind === 'title' ? <dl><dt>Before</dt><dd>{c.before}</dd><dt>After</dt><dd>{c.after}</dd></dl>
                  : <div className="looks-pair"><img src={c.before} alt="Thumbnail before" /><img src={c.after} alt="Thumbnail after" /></div>}
              </li>
            );
          })}
        </ul>
        <p className="hint">{ABOUT_CHANGES}</p>
      </>}
    </section>
  );
}
