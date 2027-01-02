import { SITE } from './about.ts';
import { TOOLS, type Tool } from './tools.ts';

type Chrome = { windows: Pick<typeof chrome.windows, 'get' | 'create' | 'update' | 'remove'>; tabs: Pick<typeof chrome.tabs, 'update'>; runtime: Pick<typeof chrome.runtime, 'openOptionsPage'> };

/** How much of YouTube's window ours covers. */
const WIDE = 0.85, HIGH = 0.83;

/**
 * The one window over YouTube that shows our pages. A real window of Chrome and not a frame inside YouTube's page: our site lets no other
 * site frame it, so nobody can lay something over its buttons, and my sign-in works there as in any tab.
 */
export function createToolWindow({ chrome, session, site = SITE }: { chrome: Chrome; session: Pick<chrome.storage.StorageArea, 'get' | 'set'>; site?: string }) {
  const ours = async () => (await session.get('tool-window'))['tool-window'] as number | undefined;

  let turn: Promise<unknown> = Promise.resolve(); // one after the other: a double click would open two
  const isOurs = async (id?: number) => id !== undefined && id === await ours();

  async function openNow(tool: Tool, over?: number): Promise<void> {
    const url = site + TOOLS[tool].path, id = await ours();
    try {
      const tab = id === undefined ? undefined : (await chrome.windows.get(id, { populate: true })).tabs?.[0]?.id;
      if (tab !== undefined) {
        await chrome.tabs.update(tab, { url });
        await chrome.windows.update(id!, { focused: true });
        return;
      }
    } catch { /* I closed it */ }
    const { left = 0, top = 0, width = 1280, height = 800 } = over === undefined ? {} : await chrome.windows.get(over);
    const w = Math.round(width * WIDE), h = Math.round(height * HIGH);
    const wanted = { url, type: 'popup' as const, width: w, height: h };
    const made = await chrome.windows.create({ ...wanted, left: Math.round(left + (width - w) / 2), top: Math.round(top + (height - h) / 2) })
      .catch(() => chrome.windows.create(wanted)); // mostly outside the screen: Chrome refuses that, and finds a place itself
    if (made?.id !== undefined) await session.set({ 'tool-window': made.id });
  }

  return {
    isOurs,
    /** `over`: the window of YouTube it goes over. */
    open(tool: Tool, over?: number): Promise<void> {
      const mine = turn.then(() => openNow(tool, over));
      turn = mine.catch(() => {});
      return mine;
    },
    settings: () => chrome.runtime.openOptionsPage(),
    /** Closes `id` if it is ours. */
    async close(id?: number): Promise<void> {
      if (await isOurs(id)) await chrome.windows.remove(id!);
    },
  };
}
export type ToolWindow = ReturnType<typeof createToolWindow>;
