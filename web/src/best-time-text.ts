import { judged, judgeTime, SLOT_HOURS, type BestTime } from '../../server/best-time.ts';

/** The words about the best time to post, on its page and on the Calendar. */
type Cells = BestTime['tracked']['cells'];

export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** 0 to 24, as 12 AM, 3 PM. */
export const hourText = (hour: number) => `${hour % 12 || 12} ${hour % 24 < 12 ? 'AM' : 'PM'}`;
export const slotText = ({ day, hour }: { day: number; hour: number }) => `${DAYS[day]}, ${hourText(hour)} to ${hourText(hour + SLOT_HOURS)}`;

/** The peaks of a map, by day and hour; null without any. */
function peaksText(cells: Pick<Cells[number], 'day' | 'hour' | 'peak'>[]): string | null {
  const peaks = cells.filter((c) => c.peak).sort((a, b) => a.day - b.day || a.hour - b.hour);
  return peaks.length ? `Best time${peaks.length > 1 ? 's' : ''}: ${peaks.map(slotText).join('; ')}` : null;
}

/** What a map says as a whole. */
export function headline(cells: Cells): string {
  const peaks = peaksText(cells);
  if (peaks) return peaks + '.';
  if (cells.some((c) => c.times !== null)) return 'No time stands out: the differences below are no bigger than chance makes them. Post when it suits you.';
  return 'Too little data for a best time.';
}

/** One line for the Calendar. */
export function outcome(best: Pick<BestTime, 'used' | 'mine' | 'tracked'>): string {
  const peaks = peaksText(judged(best));
  return `${peaks ?? 'No peak time is known yet'}, going by ${best.used === 'mine' ? 'your own videos, and by the channels you follow where you have too few' : 'the channels you follow'}.${peaks ? ' A star marks a plan at a peak time.' : ''}`;
}

const basis = (of: 'mine' | 'tracked', videos: number, channels: string[]) => {
  const all = `${videos} ${videos === 1 ? 'video' : 'videos'}`;
  return of === 'mine' ? `${all} of yours` : `${all} of ${channels.length} ${channels.length === 1 ? 'channel' : 'channels'} you follow`;
};

/** Whether `iso` is a good time to post. `short` is for a card on the Calendar. */
export function verdict(best: Pick<BestTime, 'used' | 'mine' | 'tracked'>, iso: string): { mark: 'peak' | 'other' | 'unknown'; short: string; long: string } {
  const found = judgeTime(best, iso);
  if (!found) return { mark: 'unknown', short: 'Peak unknown', long: 'Too little data to say whether this is a peak time.' };
  const short = found.peak ? 'Peak time' : 'Not a peak time';
  return {
    mark: found.peak ? 'peak' : 'other', short,
    long: `${short}, score ${found.score} of 100: ${found.times} times the usual views, from ${basis(found.of, found.videos, found.channels)}.${found.peak ? '' : ' That can be chance.'}`,
  };
}
