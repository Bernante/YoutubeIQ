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

/** Such as agent-desk-100-views.png. */
export const fileName = ({ channel, kind, at }: Win) =>
  [channel, String(at), noun(kind, at)].join(' ').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.png';

const SIZE = 1080;

/** The largest font up to `size` in which `text` fits the picture. */
function fit(ctx: CanvasRenderingContext2D, text: string, font: (size: number) => string, size: number) {
  while (size > 24) {
    ctx.font = font(size);
    if (ctx.measureText(text).width <= SIZE - 200) return;
    size -= 4;
  }
}

/** Draws `win` as a square picture and saves it on this computer. Nothing is sent anywhere. */
export async function savePicture(win: Win) {
  const css = getComputedStyle(document.documentElement), colour = (name: string) => css.getPropertyValue(name).trim();
  const title = (size: number) => `700 ${size}px 'Space Grotesk', sans-serif`, plain = (size: number) => `500 ${size}px Inter, sans-serif`;
  await Promise.all([document.fonts.load(title(100)), document.fonts.load(plain(40))]);
  const canvas = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE }), ctx = canvas.getContext('2d')!;
  ctx.fillStyle = colour('--ground');
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.strokeStyle = colour('--accent');
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.roundRect(48, 48, SIZE - 96, SIZE - 96, 48);
  ctx.stroke();
  ctx.textAlign = 'center';
  const line = (text: string, y: number, font: (size: number) => string, size: number, name: string) => {
    fit(ctx, text, font, size);
    ctx.fillStyle = colour(name);
    ctx.fillText(text, SIZE / 2, y);
  };
  line('Milestone reached', 260, plain, 44, '--accent-2');
  line(n(win.at), 560, title, 260, '--accent');
  line(noun(win.kind, win.at), 690, title, 88, '--ink');
  line(win.channel, 850, title, 56, '--ink');
  if (win.on) line(longDay(win.on), 920, plain, 40, '--muted');
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
  if (!blob) throw new Error('This browser could not make the picture.');
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement('a'), { href: url, download: fileName(win) }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000); // after the browser has begun to save it
}
