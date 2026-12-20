export type Tone = 'grey' | 'mint' | 'amber' | 'red';

/** Outlier badge colour (LAYOUT.md 5d): vidIQ's grey / blue / purple / red cuts, in our palette. */
export function badgeTone(score: number): Tone {
  return score < 2 ? 'grey' : score < 5 ? 'mint' : score < 13 ? 'amber' : 'red';
}

// The formats below are vidIQ's, read from its cards on 2026-12-19 (test/badge.test.ts).
const compact = new Intl.NumberFormat('en-US', { notation: 'compact' });
/** "10K", "2.9K", "378K": one decimal only under 10. */
export const shortNumber = (x: number) => compact.format(x);
export const outlierText = (score: number) => (score > 100 ? '>100x' : compact.format(score) + 'x');
/** "5.3 VPH"; null under 1, where vidIQ shows no pill. */
export const vphText = (vph: number | null) => (vph === null || vph < 1 ? null : compact.format(vph) + ' VPH');

const ENGAGEMENT: [number, string][] = [[0.01, 'Bad'], [0.02, 'Average'], [0.05, 'Good'], [0.1, 'Great']];
/** Likes per view in words. The cuts are vidIQ's; "Great" and "Excellent" are our guesses (no such video was seen). */
export const engagementLabel = (rate: number) => ENGAGEMENT.find(([max]) => rate <= max)?.[1] ?? 'Excellent';

const rel = new Intl.RelativeTimeFormat('en', { numeric: 'always' });
/** Unit, its seconds, and the count from which vidIQ uses it (1 day from 22 hours, 1 month from 26 days, 1 year from 11 months). */
const STEPS: [Intl.RelativeTimeFormatUnit, number, number][] = [
  ['year', 31_557_600, 10.5 / 12], ['month', 2_629_746, 25.5 / 30.436875], ['day', 86_400, 21.5 / 24], ['hour', 3_600, 44.5 / 60], ['minute', 60, 0],
];
/** "3 months ago", rounded as on vidIQ. */
export function agoFrom(iso: string, now: number) {
  const sec = (now - Date.parse(iso)) / 1000;
  const [unit, size] = STEPS.find(([, s, from]) => sec >= s * from) ?? ['minute', 60];
  return rel.format(-Math.max(Math.round(sec / size), unit === 'minute' ? 0 : 1), unit);
}
