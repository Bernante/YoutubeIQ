/** Pages of youtubeIQ that open in a window over YouTube. A page of YouTube only ever names one; the address stands here. */
export const TOOLS = {
  feed: { label: 'Feed', path: '/#/feed' },
  competitors: { label: 'Competitors', path: '/#/competitors' },
  'most-viewed': { label: 'Most Viewed', path: '/#/most-viewed' },
  audit: { label: 'Channel Audit', path: '/#/audit' },
  keywords: { label: 'Keywords', path: '/#/research/keywords' },
  ideas: { label: 'Daily Ideas', path: '/#/ideas' },
  coach: { label: 'AI Coach', path: '/#/chat' },
  titles: { label: 'Title Generator', path: '/#/title-generator' },
  script: { label: 'Script Writer', path: '/#/script-writer' },
  draft: { label: 'New draft', path: '/#/optimize?draft=new' },
} as const;
export type Tool = keyof typeof TOOLS;
export const isTool = (it: unknown): it is Tool => typeof it === 'string' && Object.hasOwn(TOOLS, it);
