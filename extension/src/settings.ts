/** Where a setting stands on the settings page. Add one here when the first setting of a new part comes. */
const CATEGORIES = { toolbar: 'At the top of YouTube', menus: "Links in YouTube's menus", badges: 'Badges', search: 'On search results', filters: 'Filters above videos', channel: 'On channel pages', youtube: 'On YouTube', popup: 'In the popup' };

type Setting = { category: keyof typeof CATEGORIES; label: string; about: string; /** While I never touched it. */ standard: boolean };

/**
 * Every on/off switch of the extension. One entry adds a switch: the settings page and its search show it, Chrome saves and syncs it, and
 * `isOn` and `onChange` give it to the code. Only for what exists: no switch for something that isn't built.
 */
export const SETTINGS = {
  'toolbar-stats': { category: 'toolbar', label: 'Live numbers', about: 'Views, watch time and subscribers of your channel, with charts. Which numbers show, and exact or rounded, you choose on youtubeIQ: the button at the end of the same numbers there.', standard: true },
  'toolbar-menu': { category: 'toolbar', label: 'youtubeIQ menu', about: 'The IQ button with our tools, and how many Feed cards are new.', standard: true },
  'guide-feed': { category: 'menus', label: 'Feed on the left', about: "In YouTube's menu on the left.", standard: false },
  'guide-ideas': { category: 'menus', label: 'Daily Ideas on the left', about: "In YouTube's menu on the left.", standard: true },
  'guide-keywords': { category: 'menus', label: 'Keywords on the left', about: "In YouTube's menu on the left.", standard: true },
  'guide-competitors': { category: 'menus', label: 'Competitors on the left', about: "In YouTube's menu on the left.", standard: true },
  'guide-most-viewed': { category: 'menus', label: 'Most Viewed on the left', about: "In YouTube's menu on the left.", standard: false },
  'guide-audit': { category: 'menus', label: 'Channel Audit on the left', about: "In YouTube's menu on the left.", standard: false },
  'guide-coach': { category: 'menus', label: 'AI Coach on the left', about: "In YouTube's menu on the left.", standard: false },
  'create-menu': { category: 'menus', label: 'Links under Create', about: "Daily Ideas, Title Generator, Script Writer and a new draft in YouTube's Create menu.", standard: true },
  badges: { category: 'badges', label: 'Badges on videos', about: 'Numbers on the video cards of the home page, search, subscriptions and next to a video. Off hides all of them.', standard: true },
  'badge-vph': { category: 'badges', label: 'Views per hour', about: 'How fast a video gets views (VPH).', standard: true },
  'badge-outlier': { category: 'badges', label: 'Outlier score', about: "A video's views against the usual views of its channel, from 2x on.", standard: true },
  'badge-subscribers': { category: 'badges', label: 'Subscribers', about: 'How big the channel is, with a label for small ones.', standard: true },
  'badge-date': { category: 'badges', label: 'Date on Shorts', about: 'When a Short came out.', standard: true },
  companion: { category: 'search', label: 'Search Companion', about: "A panel next to YouTube's search results. Off hides all of its sections.", standard: true },
  'search-score': { category: 'search', label: 'Keyword score', about: 'How good the search term is for a video. It spends a search only when you click.', standard: true },
  'search-stats': { category: 'search', label: 'Search term statistics', about: 'Views, subscribers, age and more of the results on the page.', standard: true },
  'search-channels': { category: 'search', label: 'Top channels', about: 'The channels with the most views among the results on the page.', standard: true },
  'search-related': { category: 'search', label: 'Related keywords', about: 'What YouTube suggests for the search term.', standard: true },
  'search-tags': { category: 'search', label: 'Keywords under results', about: "Each result's own tags, to open and copy.", standard: true },
  filters: { category: 'filters', label: 'Filters', about: "A bar above YouTube's videos to filter, sort and save them. Off hides it on every page, and nothing is hidden or blurred any more.", standard: true },
  'filters-home': { category: 'filters', label: 'On the home page', about: 'The bar on the home page of YouTube.', standard: true },
  'filters-search': { category: 'filters', label: 'On search', about: 'The bar above search results.', standard: true },
  'filters-subscriptions': { category: 'filters', label: 'On subscriptions', about: 'The bar above the videos of Subscriptions.', standard: true },
  'filters-channel': { category: 'filters', label: 'On channel pages', about: "The bar on a channel's videos, Shorts and live streams, with presets such as outliers and evergreens.", standard: true },
  'filters-playlist': { category: 'filters', label: 'On playlists', about: 'The bar above the videos of a playlist.', standard: true },
  'hide-shorts': { category: 'filters', label: 'Hide Shorts', about: 'No Shorts on the pages with the bar, except where there is nothing else. The bar has this switch too.', standard: false },
  channel: { category: 'channel', label: 'Channel numbers', about: "A line of numbers on every channel's page, with a window for charts, best videos, tags, similar channels and a CSV file.", standard: true },
  'stat-views': { category: 'channel', label: 'Total views', about: 'All views of the channel.', standard: true },
  'stat-gained': { category: 'channel', label: 'Views gained', about: 'Views of the last 7 days, for channels you track.', standard: true },
  'stat-subscribers': { category: 'channel', label: 'Subscribers of the channel', about: 'As YouTube shows them, rounded.', standard: true },
  'stat-videos': { category: 'channel', label: 'Number of videos', about: 'All public videos of the channel.', standard: true },
  'stat-length': { category: 'channel', label: 'Average length', about: 'Of its newest videos.', standard: true },
  'stat-frequency': { category: 'channel', label: 'Upload frequency', about: 'Videos a week in the last 90 days.', standard: true },
  'stat-country': { category: 'channel', label: 'Country', about: 'The country the channel names.', standard: true },
  'stat-earnings': { category: 'channel', label: 'Earnings, a guess', about: 'Views of a month times the range you set in the window, for channels you track.', standard: true },
  'channel-card': { category: 'channel', label: 'Card at channel names', about: 'Rest the mouse on a channel name next to a video or in a list to see its numbers.', standard: true },
  panel: { category: 'youtube', label: 'Panel next to a video', about: 'Performance, views over time, SEO score, tags and words that can limit ads, for the video you watch.', standard: true },
  notice: { category: 'youtube', label: 'Notice at the top', about: "A small line at the top of YouTube when the extension isn't connected, youtubeIQ can't be reached, or the numbers pause for the day.", standard: true },
  'youtube-links': { category: 'popup', label: 'YouTube shortcuts', about: 'Links to YouTube and to the pages of your channel in YouTube Studio.', standard: true },
  'site-links': { category: 'popup', label: 'youtubeIQ shortcuts', about: 'Links to the pages of youtubeIQ you open most.', standard: true },
} as const satisfies Record<string, Setting>;
export type SettingId = keyof typeof SETTINGS;
export type Settings = Record<SettingId, boolean>;

type Store = { area: Pick<chrome.storage.StorageArea, 'get' | 'set'>; changed: Pick<typeof chrome.storage.onChanged, 'addListener' | 'removeListener'> };
const inChrome = (): Store => ({ area: chrome.storage.sync, changed: chrome.storage.onChanged });

const IDS = Object.keys(SETTINGS) as SettingId[];
/** Each switch is its own item, so that two computers never overwrite each other's. */
const itemOf = (id: SettingId) => 'on:' + id;

export async function readSettings({ area } = inChrome()): Promise<Settings> {
  const saved = await area.get(IDS.map(itemOf));
  return Object.fromEntries(IDS.map((id) => [id, typeof saved[itemOf(id)] === 'boolean' ? saved[itemOf(id)] : SETTINGS[id].standard])) as Settings;
}

export const saveSetting = (id: SettingId, on: boolean, { area } = inChrome()) => area.set({ [itemOf(id)]: on });

/** Whether I closed the panel next to a video. No switch: it is remembered from the panel's own button. */
const CLOSED = 'panel-closed';
export const isPanelClosed = async ({ area } = inChrome()) => (await area.get(CLOSED))[CLOSED] === true;
export const savePanelClosed = (closed: boolean, { area } = inChrome()) => area.set({ [CLOSED]: closed });

/** The same for the Search Companion. */
const COMPANION_CLOSED = 'companion-closed';
export const isCompanionClosed = async ({ area } = inChrome()) => (await area.get(COMPANION_CLOSED))[COMPANION_CLOSED] === true;
export const saveCompanionClosed = (closed: boolean, { area } = inChrome()) => area.set({ [COMPANION_CLOSED]: closed });

/** What happens to videos YouTube labels as made with AI. Set from the bar above YouTube's videos. */
export const AI_MODES = { show: 'Show', blur: 'Blur', hide: 'Hide' };
export type AiMode = keyof typeof AI_MODES;
const AI = 'ai-videos';
export async function readAiMode({ area } = inChrome()): Promise<AiMode> {
  const saved = (await area.get(AI))[AI];
  return typeof saved === 'string' && Object.hasOwn(AI_MODES, saved) ? saved as AiMode : 'show';
}
export const saveAiMode = (mode: AiMode, { area } = inChrome()) => area.set({ [AI]: mode });

/** What I think a channel earns per 1,000 views, in dollars: the range for the guess of its earnings. */
export type Rpm = { low: number; high: number };
export const MAX_RPM = 100;
export const STANDARD_RPM: Rpm = { low: 1, high: 5 };
const RPM = 'rpm';
export const isRpm = (it: unknown): it is Rpm => {
  const { low, high } = (it ?? {}) as Rpm;
  return [low, high].every((x) => typeof x === 'number' && x >= 0 && x <= MAX_RPM) && low <= high;
};
export async function readRpm({ area } = inChrome()): Promise<Rpm> {
  const saved = (await area.get(RPM))[RPM];
  return isRpm(saved) ? saved : STANDARD_RPM;
}
export const saveRpm = ({ low, high }: Rpm, { area } = inChrome()) => area.set({ [RPM]: { low, high } });

/** Calls `then` whenever a switch changes, here, in another tab or on another computer. Returns how to stop. */
export function onSettings(then: () => void, { changed } = inChrome()): () => void {
  const listen = (changes: object, area: string) => { if (area === 'sync' && (AI in changes || IDS.some((id) => itemOf(id) in changes))) then(); };
  changed.addListener(listen);
  return () => changed.removeListener(listen);
}

/** The settings whose words hold every word I typed, by category. */
export function findSettings(typed: string): { title: string; ids: SettingId[] }[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  return Object.entries(CATEGORIES).map(([category, title]) => ({
    title,
    ids: IDS.filter((id) => {
      const { label, about, category: its } = SETTINGS[id], text = `${label} ${about} ${title}`.toLowerCase();
      return its === category && words.every((w) => text.includes(w));
    }),
  })).filter(({ ids }) => ids.length > 0);
}
