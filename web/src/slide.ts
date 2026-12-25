import { blank, FONTS, SIZE } from './win.ts';
import type { Slide } from './year-text.ts';

export const HEIGHT = 1350; // 4:5, the tallest picture feeds show whole
const { title, plain } = FONTS, LEFT = 120, RIGHT = SIZE - LEFT, FOOT = 1240;
const LETTERS = 'JFMAMJJASOND';

/** The picture at `url`; null when it can't be read. */
const picture = (url: string) => new Promise<HTMLImageElement | null>((done) => {
  const img = new Image();
  img.crossOrigin = 'anonymous'; // else the slide could not be saved
  img.onload = () => done(img);
  img.onerror = () => done(null);
  img.src = url;
});

/** The video's picture at its full size when YouTube has it: it answers with a small grey one when not. */
async function thumbnail({ id, thumbnail: small }: NonNullable<Slide['video']>) {
  const full = await picture(`https://i.ytimg.com/vi/${id}/maxresdefault.jpg`);
  return full && full.naturalWidth >= 1000 ? full : small ? picture(small) : null;
}

/** `text` in at most `most` lines that fit the picture in the current font; the last one ends in … when there is more. */
function wrap(ctx: CanvasRenderingContext2D, text: string, most: number): string[] {
  const lines: string[] = [], fits = (s: string) => ctx.measureText(s).width <= RIGHT - LEFT;
  let rest = text.trim();
  while (rest && lines.length < most) {
    let end = rest.length;
    while (!fits(rest.slice(0, end))) end--;
    if (end < rest.length && rest.lastIndexOf(' ', end) > 0) end = rest.lastIndexOf(' ', end);
    lines.push(rest.slice(0, end).trim());
    rest = rest.slice(end).trim();
  }
  if (rest) {
    let last = lines[most - 1];
    while (!fits(last + '…')) last = [...last].slice(0, -1).join(''); // whole emoji
    lines[most - 1] = last.trimEnd() + '…';
  }
  return lines;
}

/** Draws `slide` on `canvas`: what is on the page is what gets saved. */
export async function drawSlide(canvas: HTMLCanvasElement, slide: Slide, channel: string) {
  const img = slide.video ? await thumbnail(slide.video) : null; // before the canvas is touched: no half slides
  const { ctx, colour, line } = await blank(canvas, HEIGHT);
  line(slide.title, 190, plain, 48, '--accent-2');
  const under = (y: number) => slide.lines.forEach((text, i) => line(text, y + i * 60, plain, 42, '--muted'));

  if (slide.rows) {
    slide.rows.forEach(([label, value], i) => {
      const y = 370 + i * 140;
      ctx.font = plain(46);
      ctx.fillStyle = colour('--ink');
      ctx.textAlign = 'left';
      ctx.fillText(label, LEFT, y);
      ctx.font = title(68);
      ctx.fillStyle = colour('--accent');
      ctx.textAlign = 'right';
      ctx.fillText(value, RIGHT, y);
      ctx.fillStyle = colour('--line');
      ctx.fillRect(LEFT, y + 46, RIGHT - LEFT, 2);
      ctx.textAlign = 'center';
    });
    under(1110);
  } else if (slide.video) {
    const width = RIGHT - LEFT, height = (width * 9) / 16;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(LEFT, 250, width, height, 32);
    ctx.clip();
    ctx.fillStyle = colour('--surface-2');
    ctx.fillRect(LEFT, 250, width, height);
    if (img) ctx.drawImage(img, LEFT, 250, width, height);
    ctx.restore();
    ctx.font = title(48);
    ctx.fillStyle = colour('--ink');
    wrap(ctx, slide.video.title, 2).forEach((text, i) => ctx.fillText(text, SIZE / 2, 800 + i * 58));
    line(slide.big, 1010, title, 140, '--accent');
    line(slide.unit, 1080, title, 56, '--ink');
    under(1145);
  } else {
    const [big, unit, rest] = slide.bars ? [430, 530, 600] : [640, 770, 860];
    line(slide.big, big, title, slide.bars ? 200 : 260, '--accent');
    line(slide.unit, unit, title, slide.bars ? 64 : 80, '--ink');
    under(rest);
  }

  if (slide.bars) {
    const top = 720, bottom = 1090, step = (RIGHT - LEFT) / 12, most = Math.max(...slide.bars.map((x) => x ?? 0));
    slide.bars.forEach((x, i) => {
      const left = LEFT + i * step + 10, height = x ? Math.max(8, ((bottom - top) * x) / most) : 0;
      ctx.fillStyle = colour(x === most && x ? '--accent' : '--muted');
      if (height) { ctx.beginPath(); ctx.roundRect(left, bottom - height, step - 20, height, [8, 8, 0, 0]); ctx.fill(); }
      ctx.fillStyle = colour(x === null ? '--surface-3' : '--line'); // where the bars stand
      ctx.fillRect(left, bottom + 4, step - 20, 4);
      ctx.font = plain(40);
      ctx.fillStyle = colour(x ? '--ink' : '--muted');
      ctx.fillText(LETTERS[i], left + (step - 20) / 2, bottom + 58);
    });
  }
  line(channel, FOOT, title, 44, '--ink');
}
