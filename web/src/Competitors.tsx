import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus } from 'lucide-react';
import { api, type Channel, type ChannelList } from './api.ts';
import { AddCompetitor } from './AddCompetitor.tsx';
import { ChannelPicker, MINE } from './ChannelPicker.tsx';
import { CompareBoard, type Comparison } from './CompareBoard.tsx';
import { PairCompare } from './PairCompare.tsx';
import { competitorsLink } from './route.ts';
import { TopVideos } from './TopVideos.tsx';

const COLORS = ['#9ca8ff', '#78c6ff', '#ff7b8a', '#ffb547', '#e4dd7b'];
const FIRST = COLORS.length; // shown until some are ticked, each in its own colour
const SAVED = 'yiq.compared';

function readSaved(): string[] | null {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVED) ?? 'null');
    return Array.isArray(saved) ? saved : null;
  } catch { return null; }
}

/** Competitors page: channel picker in the top bar, two ranked lists, me against one, top videos. `add` and `versus`: see `competitorsLink`. */
export function Competitors({ add, versus }: { add?: string; versus?: string }) {
  const [list, setList] = useState<Channel[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(readSaved);
  const [data, setData] = useState<Comparison | null>(null);
  const [picking, setPicking] = useState(false);
  const [bar, setBar] = useState<HTMLElement | null>(null);
  const tools = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    api<ChannelList>('GET', '/api/channels').then((l) => { setList(l.channels); setError(null); }, (e: Error) => setError(e.message));
  }, []);
  useEffect(() => { setBar(document.getElementById('topbar-tools')); load(); }, [load]);

  const mine = list?.find((c) => c.isMine);
  const others = list?.filter((c) => !c.isMine) ?? [];
  const ticked = others.filter((c) => saved?.includes(c.id));
  // None of the saved ones: they are competitors of another channel.
  const compared = saved && (ticked.length || !saved.length) ? ticked : others.slice(0, FIRST);
  const selected = compared.map((c) => c.id);
  const select = (ids: string[]) => { localStorage.setItem(SAVED, JSON.stringify(ids)); setSaved(ids); };
  const against = versus ?? selected[0] ?? others[0]?.id;
  const colors = new Map(selected.map((id, i) => [id, COLORS[i % COLORS.length]]));
  if (mine) colors.set(mine.id, MINE);

  const wanted = selected.join(',');
  useEffect(() => {
    if (!list) return;
    const ctrl = new AbortController();
    api<Comparison>('GET', `/api/competitors?ids=${wanted}`, undefined, ctrl.signal)
      .then(setData, (e: Error) => { if (e.name !== 'AbortError') setError(e.message); });
    return () => ctrl.abort();
  }, [list, wanted]);

  useEffect(() => {
    if (!picking) return;
    const away = (e: MouseEvent) => { if (!tools.current?.contains(e.target as Node)) setPicking(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); setPicking(false); } };
    addEventListener('mousedown', away);
    addEventListener('keydown', esc);
    return () => { removeEventListener('mousedown', away); removeEventListener('keydown', esc); };
  }, [picking]);

  const shared = { colors, anyTracked: others.length > 0, onTrack: () => setPicking(true) };
  return (
    <div className="competitors">
      {bar && createPortal(
        <div className="compare-tools" ref={tools}>
          <button className="pick-btn" aria-haspopup="dialog" aria-expanded={picking} onClick={() => setPicking(!picking)}>
            <span className="pick-faces">{[...(mine ? [mine] : []), ...compared].slice(0, 4).map((c) => c.thumbnail && <img key={c.id} src={c.thumbnail} alt="" width={20} height={20} />)}</span>
            {selected.length ? `You and ${selected.length} ${selected.length === 1 ? 'competitor' : 'competitors'}` : 'Just you'}
          </button>
          <button className="btn btn--primary" aria-haspopup="dialog" aria-label="Track competitor" onClick={() => setPicking(true)}><Plus size={16} aria-hidden /> <span>Track competitor</span></button>
          {picking && <ChannelPicker mine={mine} others={others} selected={selected} select={select} reload={load} close={() => setPicking(false)} />}
        </div>, bar)}
      {error && <p className="notice notice--error" role="alert">Couldn't load competitors: {error}</p>}
      {(data || !error) && <CompareBoard data={data} {...shared} />}
      {against && <PairCompare key={mine?.id} asked={versus !== undefined} others={others} versus={against} colors={colors} />}
      {list && <TopVideos channels={selected} mine={mine?.id} {...shared} />}
      {add && <AddCompetitor key={add} input={add} onClose={() => location.replace(competitorsLink({}))}
        onTracked={(id, isMine) => { if (!isMine && list) select([...selected, id]); load(); }} />}
    </div>
  );
}
