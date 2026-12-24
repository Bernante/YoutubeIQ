import { judged, judgeTime, SLOT_HOURS, STANDS_OUT, type BestTime } from '../../server/best-time.ts';

/** The words about the best time to post, on its page and on the Calendar. */
type Maps = Pick<BestTime, 'used' | 'mine' | 'tracked'>;
type Map = Pick<BestTime['tracked'], 'cells' | 'enough'>;

export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** 0 to 24, as 12 AM, 3 PM. */
export const hourText = (hour: number) => `${hour % 12 || 12} ${hour % 24 < 12 ? 'AM' : 'PM'}`;
export const slotText = ({ day, hour }: { day: number; hour: number }) => `${DAYS[day]}, ${hourText(hour)} to ${hourText(hour + SLOT_HOURS)}`;

/** The peaks of a map, by day and hour; null without any. */
function peaksText(cells: Pick<Map['cells'][number], 'day' | 'hour' | 'peak'>[]): string | null {
  const peaks = cells.filter((c) => c.peak).sort((a, b) => a.day - b.day || a.hour - b.hour);
  return peaks.length ? `Best time${peaks.length > 1 ? 's' : ''}: ${peaks.map(slotText).join('; ')}` : null;
}

/** What a map says as a whole. */
export function headline({ cells, enough }: Map): string {
  const peaks = peaksText(cells);
  if (peaks) return peaks + '.';
  return enough ? 'No time stands out: none gets clearly more views than usual, beyond what luck can do.' : 'Too little data for a best time: no time has enough videos yet to rule out luck.';
}

/** One line for the Calendar. */
export function outcome(best: Maps): string {
  const peaks = peaksText(judged(best)), others = best.tracked.videos > 0;
  if (best.used === 'tracked' && !others) return 'No peak time is known yet: there are too few videos of yours, and none of channels you follow to go by.';
  return `${peaks ?? 'No peak time is known yet'}, going by ${best.used === 'tracked' ? 'the channels you follow' : others ? 'your own videos, and by the channels you follow where you have too few' : 'your own videos'}.${peaks ? ' A star marks a plan at a peak time.' : ''}`;
}

/** Beside my own map: what stands in where it has too few videos; null when nothing does. */
export function standIn(best: Maps): string | null {
  if (best.used !== 'mine' || !best.tracked.videos) return null;
  const peaks = peaksText(judged(best).filter((c) => c.of === 'tracked'));
  return `Where you have too few videos, the score below and the Calendar go by the channels you follow.${peaks ? ` ${peaks}.` : ''}`;
}

/** Why a time that is not a peak isn't one. */
export const notPeak = (times: number) => (times < STANDS_OUT ? `A peak gets at least ${STANDS_OUT} times the usual views.` : 'That can be luck.');

const basis = (of: 'mine' | 'tracked', videos: number, channels: string[]) => {
  const all = `${videos} ${videos === 1 ? 'video' : 'videos'}`;
  return of === 'mine' ? `${all} of yours` : `${all} of ${channels.length} ${channels.length === 1 ? 'channel' : 'channels'} you follow`;
};

/** Whether `iso` is a good time to post. `short` is for a card on the Calendar. */
export function verdict(best: Maps, iso: string): { mark: 'peak' | 'other' | 'unknown'; short: string; long: string } {
  const found = judgeTime(best, iso);
  if (!found) return { mark: 'unknown', short: 'Peak unknown', long: 'Too little data to say whether this is a peak time.' };
  const short = found.peak ? 'Peak time' : 'Not a peak time';
  return {
    mark: found.peak ? 'peak' : 'other', short,
    long: `${short}, score ${found.score} of 100: ${found.times} times the usual views, from ${basis(found.of, found.videos, found.channels)}.${found.peak ? '' : ' ' + notPeak(found.times)}`,
  };
}
