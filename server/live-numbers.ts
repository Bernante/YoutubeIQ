/** The numbers of the real-time stats, in the order they show; the page uses these too. */
export const NUMBERS = ['views60m', 'views48h', 'views7d', 'watch7d', 'subscribers'] as const;
export type NumberName = (typeof NUMBERS)[number];
export const MIN_SHOWN = 3;
