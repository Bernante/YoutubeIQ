/** How vidIQ's Competitors page ranks and words its two lists (read from its code, checked on the page 2026-12-20). */
const percent = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 2 });
const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const TOP = 5;

/** "124%", "9.5%", and "11×" from 1,000% up; the arrow beside it says up or down. */
export function growthText(pct: number): string {
  if (pct >= 1000) return whole.format(1 + pct / 100) + '×';
  const x = Math.abs(pct);
  return (x < 10 ? percent : whole).format(x) + '%';
}

/** Highest first; rows without a number last, in their given order. */
export function ranked<T>(rows: T[], value: (row: T) => number | null): T[] {
  return [...rows].sort((a, b) => (value(b) ?? -Infinity) === (value(a) ?? -Infinity) ? 0 : (value(b) ?? -Infinity) - (value(a) ?? -Infinity));
}

/** The rows shown of `count`: the top 5 and the ones around mine (`me`, -1 for none); null is a "···" gap. */
export function visibleRows(count: number, me: number): (number | null)[] {
  const keep = new Set(Array.from({ length: Math.min(TOP, count) }, (_, i) => i));
  if (me >= 0) for (const i of [me - 1, me, me + 1]) if (i >= 0 && i < count) keep.add(i);
  const out: (number | null)[] = [];
  let previous = -1;
  for (const i of [...keep].sort((a, b) => a - b)) {
    if (i - previous === 2) out.push(i - 1);
    else if (i - previous > 2) out.push(null);
    out.push(i);
    previous = i;
  }
  return previous < count - 1 ? [...out, null] : out;
}
