import type { Milestones } from '../../server/milestones.ts';
import { dayText } from './calendar.ts';

type Kind = Milestones['kinds'][number]['key'];
/** A milestone somebody reached; `on` is null when the day isn't known. */
export type Win = { channel: string; kind: Kind; at: number; on: string | null };

const NOUNS: Record<Kind, [one: string, many: string]> = {
  subscribers: ['subscriber', 'subscribers'], views: ['view', 'views'], uploads: ['upload', 'uploads'], likes: ['like', 'likes'], hours: ['hour watched', 'hours watched'], comments: ['comment', 'comments'],
};
export const n = (x: number) => x.toLocaleString('en-US');
export const noun = (kind: Kind, x: number) => NOUNS[kind][x === 1 ? 0 : 1];
export const longDay = (day: string) => dayText(day, { month: 'short', day: 'numeric', year: 'numeric' });

/** Such as agent-desk-2026-views.png. */
export const pictureName = (...parts: (string | number)[]) => parts.join(' ').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.png';
export const fileName = ({ channel, kind, at }: Win) => pictureName(channel, at, noun(kind, at));

/** The width of every picture. */
export const SIZE = 1080;
const title = (size: number) => `700 ${size}px 'Space Grotesk', sans-serif`, plain = (size: number) => `500 ${size}px Inter, sans-serif`;
export const FONTS = { title, plain };

/** The largest font up to `size` in which `text` fits the picture. */
function fit(ctx: CanvasRenderingContext2D, text: string, font: (size: number) => string, size: number) {
  while (size > 24) {
    ctx.font = font(size);
    if (ctx.measureText(text).width <= SIZE - 200) return;
    size -= 4;
  }
}

/** An empty picture in our colours on `canvas`, with a pen for centred lines. */
export async function blank(canvas: HTMLCanvasElement, height: number) {
  await Promise.all([document.fonts.load(title(100)), document.fonts.load(plain(40))]);
  const css = getComputedStyle(document.documentElement), colour = (name: string) => css.getPropertyValue(name).trim();
  Object.assign(canvas, { width: SIZE, height });
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = colour('--ground');
  ctx.fillRect(0, 0, SIZE, height);
  ctx.strokeStyle = colour('--accent');
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.roundRect(48, 48, SIZE - 96, height - 96, 48);
  ctx.stroke();
  ctx.textAlign = 'center';
  const line = (text: string, y: number, font: (size: number) => string, size: number, name: string) => {
    fit(ctx, text, font, size);
    ctx.fillStyle = colour(name);
    ctx.fillText(text, SIZE / 2, y);
  };
  return { ctx, colour, line };
}

/** Saves a file on this device. Nothing is sent anywhere. */
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000); // after the browser has begun to save it
}

/** Saves `canvas` as a picture on this device. Nothing is sent anywhere. */
export async function saveCanvas(canvas: HTMLCanvasElement, name: string) {
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
  if (!blob) throw new Error('This browser could not make the picture.');
  saveBlob(blob, name);
}

/** Draws `win` as a square picture and saves it. */
export async function savePicture(win: Win) {
  const canvas = document.createElement('canvas'), { line } = await blank(canvas, SIZE);
  line('Milestone reached', 260, plain, 44, '--accent-2');
  line(n(win.at), 560, title, 260, '--accent');
  line(noun(win.kind, win.at), 690, title, 88, '--ink');
  line(win.channel, 850, title, 56, '--ink');
  if (win.on) line(longDay(win.on), 920, plain, 40, '--muted');
  await saveCanvas(canvas, fileName(win));
}
