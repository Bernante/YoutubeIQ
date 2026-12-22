/** One line of a transcript: when it is said, in whole seconds from the start, and the words. */
export type Line = { at: number; text: string };

const TIME = /^[[(]?((?:\d{1,2}:)?\d{1,3}:\d{2})(?:[.,]\d{1,3})?[\])]?(?:\s*-->.*)?(?:\s+(.*))?$/;
const seconds = (time: string) => time.split(':').reduce((all, part) => all * 60 + Number(part), 0);

/** The lines of a transcript with times: an .srt or .vtt file, or the text copied from YouTube's own transcript. */
export function parseTranscript(text: string): Line[] {
  const isFile = text.includes('-->');
  const rows = text.replace(/\r\n?/g, '\n').split('\n').map((raw) => {
    const row = raw.trim(), time = !isFile || row.includes('-->') ? TIME.exec(row) : null;
    return { row, at: time && seconds(time[1]), words: time?.[2] ?? '' };
  });
  // In copied text a time later than the next one is something that was said: "3:00 pm".
  let next = Infinity;
  if (!isFile) for (const r of rows.toReversed()) {
    if (r.at !== null && r.at > next) r.at = null;
    next = r.at ?? next;
  }
  const lines: Line[] = [];
  let open = false; // a line has started; in a file an empty row ends it, and what follows is a number, a name or a note
  for (const { row, at, words } of rows) {
    if (at !== null) { lines.push({ at, text: words }); open = true; }
    else if (!row) open &&= !isFile;
    else if (open) lines.at(-1)!.text += ' ' + row;
  }
  return lines.map((l) => ({ at: l.at, text: l.text.replace(/<[^<>\n]{0,100}>/g, '').trim() })).filter((l) => l.text).sort((a, b) => a.at - b.at);
}

/** 75 as 1:15, the way YouTube reads chapters from a description. */
export function clock(at: number): string {
  const two = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(at / 3600), m = Math.floor(at / 60) % 60;
  return h ? `${h}:${two(m)}:${two(at % 60)}` : `${m}:${two(at % 60)}`;
}
