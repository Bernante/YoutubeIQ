/** Rules for a list of keywords, shared by the server and the page. */

/** The most keywords one bulk search takes. */
export const MAX_KEYWORDS = 10;

export const normalize = (q: string) => q.trim().replace(/\s+/g, ' ').toLowerCase();

/** Each keyword once, tidied, without blanks. */
export const tidy = (keywords: string[]) => [...new Set(keywords.map(normalize))].filter(Boolean);

/** Adds typed text to the list, split at commas and new lines. `rest`: what no longer fits in the list. */
export function addKeywords(keywords: string[], text: string): { keywords: string[]; rest: string } {
  const all = tidy([...keywords, ...text.split(/[,\n]/)]);
  return { keywords: all.slice(0, MAX_KEYWORDS), rest: all.slice(MAX_KEYWORDS).join(', ') };
}
