// YouTube's daily quota resets at midnight Pacific time (America/Los_Angeles, PST/PDT).
const fmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Los_Angeles',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

function parts(date: Date) {
  const p = Object.fromEntries(fmt.formatToParts(date).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, min: +p.minute, s: +p.second };
}

/** Pacific calendar day of `date`, as YYYY-MM-DD. */
export function pacificDay(date: Date): string {
  const { y, m, d } = parts(date);
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** The instant of the next midnight in Pacific time after `date`. */
export function nextPacificMidnight(date: Date): Date {
  const { y, m, d } = parts(date);
  const guess = Date.UTC(y, m - 1, d + 1, 8); // 08:00 UTC is midnight PST or 01:00 PDT
  const wall = parts(new Date(guess));
  const offset = Date.UTC(wall.y, wall.m - 1, wall.d, wall.h, wall.min, wall.s) - guess; // -8 h or -7 h
  return new Date(Date.UTC(y, m - 1, d + 1) - offset);
}
