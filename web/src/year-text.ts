import type { YearInReview } from '../../server/year.ts';
import { dayText } from './calendar.ts';
import { longDay, n, noun } from './win.ts';

/** One slide: a big number with its unit, a few lines, and a picture of the months, a video or a list. */
export type Slide = {
  key: string; title: string; big: string; unit: string; lines: string[];
  /** One bar a month; null: not counted yet. */
  bars?: (number | null)[]; video?: { id: string; title: string; thumbnail: string | null }; rows?: [label: string, value: string][];
};

const monthName = (month: string) => dayText(month + '-01', { month: 'long' });
const signed = (x: number) => (x > 0 ? '+' : x < 0 ? '−' : '') + n(Math.abs(x));
const some = (x: number, one: string, many: string) => (x ? [`${n(x)} ${x === 1 ? one : many}`] : []);

/** The slides of a year. What isn't known has no slide; the page says why. */
export function slidesOf({ year, counted, numbers, months, video, uploads }: YearInReview): Slide[] {
  const slides: Slide[] = [], published = uploads.total === 1 ? 'video published' : 'videos published';
  const upTo = (end: string) => `Jan 1 to ${longDay(end)}`, period = counted ? upTo(counted.end) : '';
  if (numbers) {
    const { views, hours, gained, lost, best } = numbers, nonstop = Math.round(hours / 24);
    slides.push(
      { key: 'views', title: `Views in ${year}`, big: n(views), unit: noun('views', views), lines: [period], bars: months.map((m) => m.views) },
      { key: 'watch-time', title: `Watch time in ${year}`, big: n(hours), unit: noun('hours', hours), lines: [...(nonstop >= 2 ? [`About ${n(nonstop)} days without a break`] : []), period] },
      { key: 'subscribers', title: `Subscribers in ${year}`, big: signed(gained - lost), unit: noun('subscribers', Math.abs(gained - lost)), lines: [gained || lost ? `${n(gained)} joined, ${n(lost)} left` : 'Nobody joined or left', period] },
    );
    if (video) slides.push({ key: 'best-video', title: `Best video of ${year}`, big: n(video.views), unit: noun('views', video.views), lines: [`${n(video.hours)} ${noun('hours', video.hours)}, ${period}`], video });
    if (best) {
      const only = months.filter((m) => m.views).length === 1;
      slides.push({ key: 'best-month', title: `Best month of ${year}`, big: monthName(best.month), unit: `${n(best.views)} ${noun('views', best.views)}`, lines: [...(only ? ['The only month with views'] : []), period], bars: months.map((m) => m.views) });
    }
  }
  const kinds = [...some(uploads.long, 'long video', 'long videos'), ...some(uploads.shorts, 'Short', 'Shorts')];
  slides.push({ key: 'uploads', title: `Uploads in ${year}`, big: n(uploads.total), unit: published, lines: [kinds.join(', ') || 'No public video came out', upTo(uploads.until)], bars: months.map((m) => m.uploads) });
  if (numbers) {
    slides.push({
      key: 'my-year', title: `My ${year} on YouTube`, big: '', unit: '', lines: [period, ...(uploads.until === counted?.end ? [] : [`Videos published: to ${longDay(uploads.until)}`])],
      rows: [['Views', n(numbers.views)], ['Hours watched', n(numbers.hours)], ['Subscribers', signed(numbers.gained - numbers.lost)], ['Videos published', n(uploads.total)], ...(numbers.best ? [['Best month', monthName(numbers.best.month)] as [string, string]] : [])],
    });
  }
  return slides;
}

/** Everything on a slide as a sentence, for a screen reader. */
export const words = ({ title, big, unit, lines, bars, video, rows }: Slide) => [
  title, ...(video ? [video.title] : []), ...(big ? [`${big} ${unit}`] : []), ...(rows ?? []).map(([label, value]) => `${label}: ${value}`), ...lines,
  ...(bars ?? []).flatMap((x, i) => (x ? [`${monthName(`2000-${String(i + 1).padStart(2, '0')}`)}: ${n(x)}`] : [])),
].join('. ') + '.';

/** A stop on the channel's way; `video` can be opened. */
export type Stop = { when: string; what: string; detail: string | null; done: boolean; video?: string };
const BEST = ['Best day so far', 'Second best day', 'Third best day'];

/** The channel's firsts and best days: the first video, then by day, then what has no day, then what has not happened. */
export function journeyOf({ journey: { first, views, count, best } }: YearInReview): Stop[] {
  const firsts = views.map((v) => ({ day: v.on, done: v.reached, what: `First ${n(v.at)} views`, detail: v.reached || count === null ? null : `${n(count)} so far` }));
  const days = best.map((b, i) => ({ day: b.day, done: true, what: BEST[i], detail: `${n(b.views)} ${noun('views', b.views)}` }));
  const order = (s: { day: string | null; done: boolean }) => (s.day ?? (s.done ? '9' : '99'));
  return [
    first ? { when: longDay(first.day), what: 'First video', detail: first.title, done: true, video: first.id } : { when: 'Not yet', what: 'First video', detail: 'No public video on the channel', done: false },
    ...[...firsts, ...days].sort((a, b) => order(a).localeCompare(order(b))).map(({ day, ...s }) => ({ when: day ? longDay(day) : s.done ? 'Day not known' : 'Not yet', ...s })),
  ];
}
