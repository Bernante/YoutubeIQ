export type Tone = 'grey' | 'mint' | 'amber' | 'red';

/** Outlier badge colour (LAYOUT.md 5d): vidIQ's grey / blue / purple / red cuts, in our palette. */
export function badgeTone(score: number): Tone {
  return score < 2 ? 'grey' : score < 5 ? 'mint' : score < 13 ? 'amber' : 'red';
}
