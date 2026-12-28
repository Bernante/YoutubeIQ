/** Where a setting stands on the settings page. Add one here when the first setting of a new part comes. */
const CATEGORIES = { youtube: 'On YouTube', popup: 'In the popup' };

type Setting = { category: keyof typeof CATEGORIES; label: string; about: string; /** While I never touched it. */ standard: boolean };

/**
 * Every on/off switch of the extension. One entry adds a switch: the settings page and its search show it, Chrome saves and syncs it, and
 * `isOn` and `onChange` give it to the code. Only for what exists: no switch for something that isn't built.
 */
export const SETTINGS = {
  notice: { category: 'youtube', label: 'Connection notice', about: "A small line at the top of YouTube when the extension isn't connected or youtubeIQ can't be reached.", standard: true },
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

/** Calls `then` whenever a switch changes, here, in another tab or on another computer. Returns how to stop. */
export function onSettings(then: () => void, { changed } = inChrome()): () => void {
  const listen = (changes: object, area: string) => { if (area === 'sync' && IDS.some((id) => itemOf(id) in changes)) then(); };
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
