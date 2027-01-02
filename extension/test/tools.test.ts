import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRoute } from '../../web/src/route.ts';
import { createLabels } from '../src/labels.ts';
import type { Link } from '../src/link.ts';
import { createMessages } from '../src/messages.ts';
import { createToolWindow } from '../src/tool-window.ts';
import { TOOLS } from '../src/tools.ts';
import { fakeStorage } from './fake-chrome.ts';

/** As wide as the pretended screen is. */
const SCREEN = 1_920;
const SITE = 'https://yiq.example', ID = 'a'.repeat(32);

/** Chrome's windows as far as we use them: one browser window with YouTube in it. */
function desk() {
  type Win = { id: number; type: string; left: number; top: number; width: number; height: number; tabs: { id: number; url: string }[] };
  const open = new Map<number, Win>([[1, { id: 1, type: 'normal', left: 100, top: 50, width: 1_000, height: 800, tabs: [{ id: 10, url: 'https://www.youtube.com/' }] }]]), focused: number[] = [], session = fakeStorage('session');
  let next = 2, settings = 0;
  const gone = () => { throw new Error('No window with that id'); };
  const api = {
    windows: {
      get: async (id: number) => open.get(id) ?? gone(),
      create: async ({ url, type, left = 0, top = 0, width, height }: { url: string; type: string; left?: number; top?: number; width: number; height: number }) => { if (left + width / 2 > SCREEN) throw new Error('Invalid value for bounds. Bounds must be at least 50% within visible screen space.'); const it = { id: next++, type, left, top, width, height, tabs: [{ id: next * 10, url }] }; open.set(it.id, it); return it; },
      update: async (id: number) => { focused.push(id); return open.get(id) ?? gone(); },
      remove: async (id: number) => { if (!open.delete(id)) gone(); },
    },
    tabs: { update: async (id: number, { url }: { url: string }) => { for (const w of open.values()) for (const t of w.tabs) if (t.id === id) t.url = url; } },
    runtime: { openOptionsPage: async () => { settings++; } },
  };
  const tools = () => createToolWindow({ chrome: api as never, session: session.area, site: SITE });
  const messages = createMessages({ link: {} as Link, labels: createLabels(fakeStorage().area), tools: tools(), id: ID, site: SITE });
  return {
    open, focused, settings: () => settings, restart: tools,
    fromYouTube: (message: object, origin = 'https://www.youtube.com') => messages.inside(message, { id: ID, origin, url: origin + '/', frameId: 0, tab: { windowId: 1 } } as never),
    fromSite: (message: object, windowId: number) => messages.outside(message, { origin: SITE, url: SITE + '/#/feed', frameId: 0, tab: { windowId } } as never),
  };
}

test('a tool opens our page in one window over YouTube, and the next tool uses the same window', async () => {
  const { fromYouTube, open, focused } = desk();
  await fromYouTube({ type: 'open', tool: 'competitors' });
  const { type, left, top, width, height, tabs } = open.get(2)!;
  assert.deepEqual([type, tabs[0].url], ['popup', SITE + '/#/competitors']);
  assert.ok(left > 100 && top > 50 && left + width < 1_100 && top + height < 850, 'inside the window of YouTube');
  await fromYouTube({ type: 'open', tool: 'ideas' });
  assert.deepEqual([open.size, open.get(2)!.tabs[0].url, focused], [2, SITE + '/#/ideas', [2]]);
  open.delete(2); // I closed it
  await fromYouTube({ type: 'open', tool: 'feed' });
  assert.deepEqual([open.size, open.get(3)!.tabs[0].url], [2, SITE + '/#/feed']);
});

test('a double click opens one window, not two', async () => {
  const { fromYouTube, open } = desk();
  await Promise.all([fromYouTube({ type: 'open', tool: 'feed' }), fromYouTube({ type: 'open', tool: 'feed' })]);
  assert.equal(open.size, 2);
});

test('YouTube half outside the screen: Chrome takes no window there, so it chooses the place itself', async () => {
  const { fromYouTube, open } = desk();
  open.get(1)!.left = 1_700;
  await fromYouTube({ type: 'open', tool: 'feed' });
  assert.deepEqual([open.get(2)?.tabs[0].url, open.get(2)?.left], [SITE + '/#/feed', 0]);
});

test('Escape in that window closes it, and never another window with our site', async () => {
  const { fromYouTube, fromSite, open } = desk();
  await fromSite({ type: 'close' }, 1);
  assert.ok(open.has(1), 'nothing is open');
  await fromYouTube({ type: 'open', tool: 'feed' });
  assert.deepEqual([await fromSite({ type: 'over' }, 1), await fromSite({ type: 'over' }, 2)], [false, true]);
  await fromSite({ type: 'close' }, 1);
  assert.deepEqual([...open.keys()], [1, 2]);
  await fromSite({ type: 'close' }, 2);
  assert.deepEqual([...open.keys()], [1]);
});

test('a page only names a tool: no address, nothing unknown, and Settings are the extension\'s own', async () => {
  const { fromYouTube, open, settings } = desk();
  for (const tool of [undefined, 7, 'https://evil.example', '/#/feed', 'toString', ['feed']]) await fromYouTube({ type: 'open', tool });
  await fromYouTube({ type: 'open', tool: 'feed' }, 'https://evil.example');
  assert.deepEqual([open.size, settings()], [1, 0]);
  await fromYouTube({ type: 'open', tool: 'settings' });
  assert.deepEqual([open.size, settings()], [1, 1]);
});

test('every tool is a page of youtubeIQ that exists', () => {
  for (const [name, { path }] of Object.entries(TOOLS)) assert.equal(parseRoute(path.slice(1)).redirect, undefined, name);
});
