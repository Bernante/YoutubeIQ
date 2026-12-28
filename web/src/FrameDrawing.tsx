import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { ImagePlus, Undo2 } from 'lucide-react';
import { NOTE_PICTURE_EDGE, secondText } from '../../server/frame-note-rules.ts';
import { Dialog } from './Dialog.tsx';
import { frameAt, jpeg } from './video-file.ts';

const COLOURS = [['#ff6b6b', 'Red'], ['#2fe0a0', 'Green'], ['#f2f5f8', 'White']] as const;
const PEN = 160, STEP = 0.1; // the pen is this part of the long side wide; seconds
type Line = { colour: string; points: [x: number, y: number][] };

/**
 * Draws on the picture of a video at a time. YouTube gives no picture of its player away, so it comes from the video file on this
 * computer, or from a screenshot. Only the finished drawing is kept.
 */
export function FrameDrawing({ at: start, file, onFile, onSave, onClose }: { at: number; file: File | null; onFile: (file: File) => void; onSave: (picture: string, at: number) => void; onClose: () => void }) {
  const [at, setAt] = useState(start), [frame, setFrame] = useState<HTMLCanvasElement | null>(null), [lines, setLines] = useState<Line[]>([]);
  const [colour, setColour] = useState<string>(COLOURS[0][0]), [failed, setFailed] = useState<string | null>(null);
  const el = useRef<HTMLCanvasElement>(null), drawing = useRef(false), isPicture = file?.type.startsWith('image/');

  useEffect(() => {
    if (!file) return;
    let gone = false;
    setFailed(null);
    frameAt(file, at, NOTE_PICTURE_EDGE).then((f) => { if (!gone) setFrame(f); }, (e: Error) => { if (!gone) { setFrame(null); setFailed(e.message); } });
    return () => { gone = true; };
  }, [file, at]);
  useEffect(() => {
    if (!frame) return;
    const c = el.current!.getContext('2d')!;
    c.drawImage(frame, 0, 0);
    c.lineWidth = Math.max(frame.width, frame.height) / PEN;
    c.lineCap = c.lineJoin = 'round';
    for (const { colour, points } of lines) {
      c.strokeStyle = colour;
      c.beginPath();
      c.moveTo(...points[0]);
      for (const p of points) c.lineTo(...p);
      c.stroke();
    }
  }, [frame, lines]);

  const point = (e: PointerEvent): [number, number] => {
    const { left, top, width, height } = el.current!.getBoundingClientRect();
    return [((e.clientX - left) / width) * frame!.width, ((e.clientY - top) / height) * frame!.height];
  };
  function down(e: PointerEvent) {
    if (e.button !== 0) return;
    el.current!.setPointerCapture(e.pointerId);
    drawing.current = true;
    const p = point(e);
    setLines((all) => [...all, { colour, points: [p] }]);
  }
  function move(e: PointerEvent) {
    if (!drawing.current) return;
    const p = point(e);
    setLines((all) => [...all.slice(0, -1), { ...all.at(-1)!, points: [...all.at(-1)!.points, p] }]);
  }
  const up = () => { drawing.current = false; };
  const step = (by: number) => { setFrame(null); setAt(Math.max(0, Math.round((at + by) * 10) / 10)); }; // nothing to draw on before the new picture is there

  return (
    <Dialog title={`Draw on the picture at ${secondText(at)}`} className="note-drawing" mayClose={() => !lines.length || confirm('Close without keeping the drawing?')} onClose={onClose}>
      {(close) => (
        <>
          <div className="note-tools">
            <label className="btn btn--ghost file-btn"><ImagePlus size={16} aria-hidden /> {file ? 'Choose another file' : 'Choose the video file or a screenshot'}
              <input type="file" accept="video/*,image/*" onChange={(e) => { const chosen = e.target.files?.[0]; if (chosen && (!lines.length || confirm('Choose another file without keeping the drawing?'))) { setLines([]); setFrame(null); onFile(chosen); } e.target.value = ''; }} />
            </label>
            {frame && !isPicture && <>
              <button className="btn btn--ghost" disabled={lines.length > 0 || at === 0} onClick={() => step(-STEP)}>0.1 s back</button>
              <button className="btn btn--ghost" disabled={lines.length > 0} onClick={() => step(STEP)}>0.1 s on</button>
            </>}
          </div>
          {!file && <p className="hint">YouTube doesn't give out pictures of its player, so the picture comes from the same video on your computer. The file stays there: only the picture with your drawing is kept.</p>}
          {file && !frame && !failed && <span className="skeleton drawer-skeleton" aria-label="Loading the picture" />}
          {failed && <p className="notice notice--error" role="alert">{failed}</p>}
          {frame && <>
            <canvas ref={el} width={frame.width} height={frame.height} aria-label={`The picture at ${secondText(at)}. Draw on it with the mouse or a finger.`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
            <div className="note-tools">
              {COLOURS.map(([value, name]) => <button key={value} className={'note-colour' + (value === colour ? ' on' : '')} style={{ background: value }} aria-label={name} aria-pressed={value === colour} onClick={() => setColour(value)} />)}
              <button className="btn btn--ghost" disabled={!lines.length} onClick={() => setLines(lines.slice(0, -1))}><Undo2 size={16} aria-hidden /> Undo</button>
              <button className="btn btn--ghost" disabled={!lines.length} onClick={() => setLines([])}>Clear</button>
              <button className="btn btn--primary" onClick={() => { onSave(jpeg(el.current!), at); close(); }}>Add to the note</button>
            </div>
          </>}
        </>
      )}
    </Dialog>
  );
}
