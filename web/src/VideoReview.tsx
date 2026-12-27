import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Check, FileText, FileVideo, Sparkles, X } from 'lucide-react';
import { DAILY_LIMIT, SEARCH_LIMIT } from '../../server/quota.ts';
import { at, MAX_SAID_GIVEN, type Area, type Finding, type Part, type ReviewAnswer } from '../../server/review-rules.ts';
import { api } from './api.ts';
import { readFile } from './read-file.ts';
import { useVideoAi } from './use-video-ai.ts';
import { lookAt } from './video-file.ts';
import { AiState, PhraseField } from './VideoHelp.tsx';

const THUMB_WIDTH = 1280;
const AREA: Record<Area, string> = { hook: 'Hook', pacing: 'Pacing', editing: 'Editing', value: 'Value', retention: 'Retention' };
const PART: Record<Part, string> = { hook: 'Hook', sound: 'Sound', title: 'Title', look: 'Look' };

/** Which of my videos: `id` on YouTube, or of a draft. */
type Subject = { of: 'video' | 'draft'; id: string; title: string; description: string; /** Public on YouTube. */ published: boolean; /** A thumbnail YouTube doesn't have yet. */ thumbnail: string | null };

/** The AI's review of one of my videos, published or planned: scores, and what to fix at which second. `hidden`: another tab is open, a question goes on. */
export function VideoReview({ subject, hidden, phrase, onPhrase, file, onFile }: {
  subject: Subject; hidden: boolean; phrase: string; onPhrase: (phrase: string) => void; file: File | null; onFile: (file: File) => void;
}) {
  const { of, id, published } = subject;
  const ai = useVideoAi('video-review', id, hidden, of);
  const [said, setSaid] = useState('');
  const [looking, setLooking] = useState<number | null>(null); // how much of the file was looked at, 0 to 1
  const [failed, setFailed] = useState<string | null>(null);
  const leave = useRef(new AbortController());
  useEffect(() => { leave.current = new AbortController(); return () => leave.current.abort(); }, []);
  const answer = ai.done?.answer as ReviewAnswer | undefined, busy = ai.busy || looking !== null;

  const send = async (name: string, picture: string) => (await api<{ id: number }>('POST', '/api/ai/chat-files', { name, size: Math.round(picture.length * 0.75), kind: 'picture', data: picture })).id;
  async function ask() {
    const { signal } = leave.current;
    setFailed(null);
    try {
      let measured: object | undefined;
      if (file) {
        setLooking(0);
        const { sheets, ...look } = await lookAt(file, setLooking, signal), sent: object[] = [];
        for (const { picture, times } of sheets) sent.push({ file: await send('Frames', picture), times });
        measured = { ...look, sheets: sent, ...(subject.thumbnail ? { thumbnail: await send('Thumbnail', await smaller(subject.thumbnail)) } : {}) };
      }
      setLooking(null);
      if (signal.aborted) return; // the video was closed meanwhile
      await ai.ask({ title: subject.title.trim(), description: subject.description.trim(), phrase: published ? undefined : phrase.trim(), said: of === 'draft' ? said.trim() : undefined, file: measured });
    } catch (err) {
      if (!signal.aborted) setFailed((err as Error).message);
    } finally { setLooking(null); }
  }
  async function readSaid(chosen: File | undefined) {
    if (!chosen) return;
    setFailed(null);
    try {
      const { kind, data } = await readFile(chosen);
      if (kind !== 'text') throw new Error('Choose a text or subtitle file (.srt, .vtt or .txt).');
      setSaid(data);
    } catch (err) { setFailed((err as Error).message); }
  }

  return (
    <section hidden={hidden} className="ai-help review" aria-label="AI Video Review">
      <h3 className="section-title">AI Video Review</h3>
      <p className="hint">{published ? 'Reviews this video by its retention curve and its captions. Choose its file too, and the review also sees the pictures.'
        : 'Reviews the video before it is out: scores, what to fix at which second, and its hook, sound, title and look.'}</p>
      <div className="drawer-row">
        <label className="btn btn--ghost file-btn"><FileVideo size={16} aria-hidden /> {file ? 'Choose another file' : 'Choose the video file'}
          <input type="file" accept="video/*" disabled={busy} onChange={(e) => { const chosen = e.target.files?.[0]; if (chosen) onFile(chosen); e.target.value = ''; }} />
        </label>
        {file && <span className="review-file">{file.name}</span>}
      </div>
      <p className="hint">The file stays on your computer. Only small pictures of 36 moments, when the picture changes and how loud the sound is{of === 'draft' ? ', and the text below' : ''} are sent, to the AI on your own laptop. The pictures wait in youtubeIQ's database for it and are deleted after a day.</p>
      {of === 'draft' && (
        <>
          <label className="field">What is said in it (optional)
            <textarea rows={4} value={said} maxLength={MAX_SAID_GIVEN} disabled={busy} onChange={(e) => setSaid(e.target.value)} placeholder="Paste the script, or the subtitles with their times" />
          </label>
          <div className="drawer-row"><label className="btn btn--ghost file-btn"><FileText size={16} aria-hidden /> Take it from a subtitle file
            <input type="file" accept=".srt,.vtt,.txt" disabled={busy} onChange={(e) => { void readSaid(e.target.files?.[0]); e.target.value = ''; }} />
          </label></div>
          <p className="hint">With times (.srt or .vtt) the review can say at which second the words should change. Without any text it goes by the pictures and how loud the sound is.</p>
        </>
      )}
      {!published && <PhraseField phrase={phrase} onPhrase={onPhrase} />}
      <button className="btn btn--primary" disabled={busy || (of === 'draft' && !file)} onClick={ask}><Sparkles size={16} aria-hidden /> {looking !== null ? 'Looking at the file…' : ai.asking ? 'Asking…' : !ai.jobs ? 'Looking for earlier reviews…' : answer ? 'Review it again' : 'Review this video'}</button>
      {looking !== null && <progress className="upload-bar" max={1} value={looking} aria-label="Looking at the file" />}
      <p className="hint">Written by the AI, Claude on your laptop. {of === 'video' && `The first time costs about 252 of today's ${DAILY_LIMIT.toLocaleString('en-US')} YouTube units, nearly all for the captions; again within 24 hours 1. `}
        {!published && `With a search phrase it is compared with videos on it that did well, for up to 1 of today's ${SEARCH_LIMIT} searches; without one, with the channels you follow.`}</p>
      {failed && <p className="notice notice--error" role="alert">{failed}</p>}
      <AiState ai={ai} what="the review" />
      {answer && <Shown answer={answer} madeAt={ai.done!.createdAt} videoId={of === 'video' ? id : null} />}
    </section>
  );
}

/** A picture as a JPEG small enough to send. */
async function smaller(url: string): Promise<string> {
  const image = new Image();
  image.src = url;
  await image.decode().catch(() => { throw new Error('The thumbnail could not be read. Choose it again.'); });
  const scale = Math.min(1, THUMB_WIDTH / image.naturalWidth), canvas = document.createElement('canvas');
  canvas.width = Math.round(image.naturalWidth * scale);
  canvas.height = Math.round(image.naturalHeight * scale);
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
}

const span = ({ from, to }: Finding) => (to > from ? `${at(from)} to ${at(to)}` : at(from));

function Shown({ answer: a, madeAt, videoId }: { answer: ReviewAnswer; madeAt: string; videoId: string | null }) {
  const list = useRef<HTMLOListElement>(null);
  const show = (i: number) => { const item = list.current?.children[i] as HTMLElement | undefined; item?.scrollIntoView({ block: 'nearest' }); item?.focus({ preventScroll: true }); };
  return (
    <div className="review-answer">
      <div className="review-head">{a.score === null ? <span className="score-chip">No score</span> : <span className="score-chip">Review {a.score}</span>}{a.headline && <strong>{a.headline}</strong>}</div>
      {a.score === null && <p className="hint">Fewer than 3 of the 5 areas could be judged, so there is no score for the whole.</p>}
      {a.notice && <p className="notice">{a.notice}</p>}
      <ul className="review-areas" aria-label="Scores">
        {a.areas.map((x) => (
          <li key={x.area}><span>{AREA[x.area]}</span>{x.points === null ? <i aria-hidden /> : <meter min={0} max={x.of} value={x.points} aria-label={AREA[x.area]} />}<strong>{x.points === null ? '–' : `${x.points} of ${x.of}`}</strong><small>{x.why}</small></li>
        ))}
      </ul>
      {a.before && a.before.parts.length > 0 && (
        <>
          <h4>Before it goes out</h4>
          <ul className="checklist" aria-label="Before it goes out">
            {a.before.parts.map((p) => <li key={p.part} className={p.good ? 'ok' : ''}>{p.good ? <Check size={16} aria-label="Good:" /> : <X size={16} aria-label="To change:" />}<span><strong>{PART[p.part]}:</strong> {p.now} {p.fix}</span></li>)}
          </ul>
          {a.before.similar.length > 0 && <details className="chart-table"><summary>Compared with {a.before.similar.length} videos that did well</summary><ul>{a.before.similar.map((s) => <li key={s.title}>{s.title}{s.timesUsualViews !== null && <small> {s.timesUsualViews}x their channel's usual views</small>}</li>)}</ul></details>}
          <p className="hint">Title and look are compared with other videos. YouTube gives nobody the sound or the words of other people's videos, so hook and sound are judged by your own file. There is no forecast of views: tried on old videos, it was no better than a channel's usual views.</p>
        </>
      )}
      <h4>What to fix, and where</h4>
      {a.findings.length > 0 ? <Timeline answer={a} onPick={show} /> : <p className="notice">The review named no place that stands up to our check of its numbers. Review it again.</p>}
      <ol className="review-findings" ref={list}>
        {a.findings.map((f, i) => (
          <li key={i} tabIndex={-1}>
            <div className="drawer-row"><span className="review-n" aria-hidden>{i + 1}</span>
              {videoId ? <a href={`https://www.youtube.com/watch?v=${videoId}&t=${f.from}s`} target="_blank" rel="noreferrer" title="Open this place on YouTube">{span(f)}</a> : <strong>{span(f)}</strong>}
              <span className="pill">{AREA[f.area]}</span>{f.biggest && <span className="badge">Fix this first</span>}</div>
            <p>{f.problem}</p>
            <p><strong>Fix:</strong> {f.fix}</p>
          </li>
        ))}
      </ol>
      {a.published && a.findings.length > 0 && <p className="hint">A cut in YouTube Studio's editor can't be undone once it is saved, and a video with over 100,000 views may not take one. Look at it twice there. (YouTube's help, read on 2026-12-27.)</p>}
      {a.works.length > 0 && <><h4>What to keep</h4><ul className="checklist" aria-label="What to keep">{a.works.map((w) => <li key={w} className="ok"><Check size={16} aria-label="Good:" /><span>{w}</span></li>)}</ul></>}
      {a.openers.length > 0 && <><h4>Other first sentences</h4><ul className="review-openers">{a.openers.map((o) => <li key={o}>{o}</li>)}</ul></>}
      <p className="hint">Made {new Date(madeAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} from: {a.basedOn.join(', ')}. {a.label} The AI can be wrong: watch the place before you change it. Reviews are kept for 30 days.</p>
    </div>
  );
}

const W = 640, H = 200, BAR = 28, PAD = { l: 44, r: 12, t: 12, b: 24 };

/** The video from start to end: how many are still watching, when that is known, and a number for each finding. */
function Timeline({ answer: { curve, findings, seconds }, onPick }: { answer: ReviewAnswer; onPick: (i: number) => void }) {
  const [hover, setHover] = useState<number | null>(null);
  const plot = curve ? H - PAD.t - PAD.b - BAR : 0, height = curve ? H : BAR + PAD.t + PAD.b;
  const x = (s: number) => PAD.l + (Math.min(s, seconds) / seconds) * (W - PAD.l - PAD.r);
  const top = curve ? Math.max(100, ...curve.map((p) => p.watching)) : 0, y = (w: number) => PAD.t + (1 - w / top) * plot;
  const row = PAD.t + plot + BAR / 2 + (curve ? 4 : 0);
  function onMove(e: PointerEvent<SVGRectElement>) {
    const box = e.currentTarget.ownerSVGElement!.getBoundingClientRect(), s = ((((e.clientX - box.left) / box.width) * W - PAD.l) / (W - PAD.l - PAD.r)) * seconds;
    setHover(curve!.reduce((best, p, i) => (Math.abs(p.at - s) < Math.abs(curve![best].at - s) ? i : best), 0));
  }
  const h = curve && hover !== null ? curve[hover] : null;
  return (
    <figure className="chart">
      <div className="chart-plot">
        <svg viewBox={`0 0 ${W} ${height}`} role="group" aria-label={curve ? `How many of 100 views are still watching: ${curve[0].watching} at the start, ${curve.at(-1)!.watching} at the end` : 'The findings along the video'}>
          {curve && [0, 50, 100].map((v) => <g key={v}><line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} className="chart-grid" /><text x={PAD.l - 6} y={y(v)} className="chart-axis" textAnchor="end" dominantBaseline="middle">{v}%</text></g>)}
          {findings.map((f, i) => <rect key={i} x={x(f.from)} y={PAD.t} width={Math.max(3, x(f.to) - x(f.from))} height={row - PAD.t} className={'review-span' + (f.biggest ? ' is-first' : '')} />)}
          {curve && <path d={curve.map((p, i) => `${i ? 'L' : 'M'}${x(p.at).toFixed(1)},${y(p.watching).toFixed(1)}`).join('')} className="chart-line" />}
          <line x1={PAD.l} x2={W - PAD.r} y1={row} y2={row} className="chart-grid" />
          {h && <><line x1={x(h.at)} x2={x(h.at)} y1={PAD.t} y2={row} className="chart-crosshair" /><circle cx={x(h.at)} cy={y(h.watching)} r={5} className="chart-dot" /></>}
          {curve && <rect x={PAD.l} y={PAD.t} width={W - PAD.l - PAD.r} height={plot} fill="transparent" onPointerMove={onMove} onPointerLeave={() => setHover(null)} />}
          {findings.map((f, i) => (
            <g key={i} role="button" tabIndex={0} aria-label={`Finding ${i + 1}, ${span(f)}`} className={'review-mark' + (f.biggest ? ' is-first' : '')} onClick={() => onPick(i)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(i); } }}>
              <circle cx={spread(findings, i, x)} cy={row} r={11} /><text x={spread(findings, i, x)} y={row} textAnchor="middle" dominantBaseline="central">{i + 1}</text>
            </g>
          ))}
          <text x={PAD.l} y={height - 6} className="chart-axis">0:00</text><text x={W - PAD.r} y={height - 6} className="chart-axis" textAnchor="end">{at(seconds)}</text>
        </svg>
        {h && <div className="chart-tip" style={{ left: `${(x(h.at) / W) * 100}%`, top: `${(y(h.watching) / height) * 100}%` }}><strong>{h.watching}% still watching</strong><span>{at(h.at)}</span></div>}
      </div>
    </figure>
  );
}

/** Where the number of a finding stands: at its start, or beside the one before when they would cover each other. */
function spread(findings: Finding[], i: number, x: (s: number) => number): number {
  const GAP = 32, last = W - PAD.r - 11;
  let place = 0;
  for (let n = 0; n <= i; n++) place = Math.max(x(findings[n].from) , n ? place + GAP : 0);
  return Math.min(place, last - (findings.length - 1 - i) * GAP);
}
