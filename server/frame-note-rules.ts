/** Limits and texts of reviews with notes on frames, for the server, the page and the shared page. */
export const MAX_NAME = 100, MAX_NOTE = 1_000, MAX_AUTHOR = 40;
export const MAX_REVIEWS = 100, MAX_VERSIONS = 10, MAX_NOTES = 500; // of a channel, of a review, of a review
export const MAX_VISITOR_NOTES = 400; // visitors stop here, so there is always room for mine
export const MAX_SECOND = 43_200; // YouTube's longest video: 12 hours
export const NOTE_PICTURE_EDGE = 960; // pixels: enough to see what a drawing points at
export const MAX_NOTE_PICTURE = 500_000; // bytes
/** Days a link can last; null: until I switch it off. */
export const SHARE_DAYS = [7, 30, null] as const;

/** 65.3 is "1:05.3", 3600 is "1:00:00". */
export function secondText(at: number): string {
  const tenths = Math.round(at * 10), s = Math.floor(tenths / 10), h = Math.floor(s / 3600), two = (x: number) => String(x).padStart(2, '0');
  return (h ? `${h}:${two(Math.floor((s % 3600) / 60))}` : Math.floor(s / 60)) + ':' + two(s % 60) + (tenths % 10 ? '.' + (tenths % 10) : '');
}
