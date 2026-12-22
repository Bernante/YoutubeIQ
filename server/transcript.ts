/** One line of a transcript: when it is said, in whole seconds from the start, and the words. */
export type Line = { at: number; text: string };

const TIME = /^[[(]?((?:\d{1,2}:)?\d{1,3}:\d{2})(?:[.,]\d{1,3})?[\])]?(?:\s*-->.*)?(?:\s+(.*))?$/;
const seconds = (time: string) => time.split(':').reduce((all, part) => all * 60 + Number(part), 0);

/** The lines of a transcript with times: an .srt or .vtt file, or the text copied from YouTube's own transcript. Text before the first time is left out. */
export function parseTranscript(text: string): Line[] {
  const lines: Line[] = [];
  const plain = text.replace(/\r\n?/g, '\n').replace(/^\d+[ \t]*\n(?=.*-->)/gm, '').replace(/<[^>\n]*>/g, ''); // an .srt numbers its parts
  for (const raw of plain.split('\n')) {
    const time = TIME.exec(raw.trim());
    if (time) lines.push({ at: seconds(time[1]), text: time[2]?.trim() ?? '' });
    else if (raw.trim() && lines.length) lines.at(-1)!.text = `${lines.at(-1)!.text} ${raw.trim()}`.trim();
  }
  return lines.filter((l) => l.text).sort((a, b) => a.at - b.at);
}

/** 75 as 1:15, the way YouTube reads chapters from a description. */
export function clock(at: number): string {
  const two = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(at / 3600), m = Math.floor(at / 60) % 60;
  return h ? `${h}:${two(m)}:${two(at % 60)}` : `${m}:${two(at % 60)}`;
}
