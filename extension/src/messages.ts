import { PAGES, SITE, VERSION, type SiteAsks, type State } from './about.ts';
import type { Badges } from '../../server/extension-badges.ts';
import type { Batch, ChannelPage, Similar } from '../../server/extension-channel.ts';
import type { Panel } from '../../server/extension-panel.ts';
import type { Results, Searched } from '../../server/extension-search.ts';
import type { Toolbar } from '../../server/live-stats.ts';
import type { Labels } from './labels.ts';
import type { Known, Link } from './link.ts';
import type { ToolWindow } from './tool-window.ts';
import { isTool, type Tool } from './tools.ts';

/** What the parts of the extension ask the background worker. */
export type Asks = {
  /** From a page of YouTube: only how it stands, never who I am. */
  state: State;
  /** Numbers for the video cards on the page, 50 at most; a score costs units and comes only for a click. `undefined`: none just now. */
  badges: Badges | undefined;
  score: Badges | undefined;
  /** All about the video that plays, for the panel next to it: 3 units at most. */
  panel: Panel | undefined;
  /** What we know about a search term, for nothing; its score, for a click, spends one of the day's searches; and up to 50 results of it. */
  look: Searched | undefined;
  'score-term': Searched | undefined;
  results: Results | undefined;
  /** A channel by its @handle or ID, 3 units at most, or 1 for the small card (`brief`); channels like it; and 50 of its videos for a file, 2 units. */
  channel: ChannelPage | undefined;
  similar: Similar | undefined;
  'channel-videos': Batch | undefined;
  /** My channel's numbers for the top of YouTube, for no units; `fresh`: not the ones from a moment ago. */
  toolbar: Toolbar | undefined;
  /** Opens a page of ours in a window over YouTube, or the settings of this extension. */
  open: void;
  /** Videos I opened that YouTube labels as made with AI, and one more of them. Both stay in this browser. */
  'ai-videos': string[];
  'ai-video': void;
  /** From the popup and the settings page. */
  last: Known;
  check: Known;
  disconnect: boolean;
};

/** What a question brings along. */
export type Brings = { toolbar: { fresh: boolean }; open: { tool: Tool | 'settings' }; badges: { ids: string[] }; score: { id: string }; panel: { id: string }; look: { term: string }; 'score-term': { term: string }; results: { term: string; ids: string[] }; 'ai-video': { id: string }; channel: { channel: string; brief: boolean }; similar: { channel: string }; 'channel-videos': { channel: string; page?: string } };

type Sender = Pick<chrome.runtime.MessageSender, 'id' | 'origin' | 'url' | 'frameId'> & { tab?: Pick<chrome.tabs.Tab, 'windowId'> };

/** Our server counts views every 15 minutes, and a page of YouTube asks often. */
const TOOLBAR_FRESH = 5 * 60_000;

const typeOf = (message: unknown) => (typeof message === 'object' && message !== null ? (message as { type?: unknown }).type : undefined);

const VIDEO_ID = /^[\w-]{11}$/;
const isVideo = (id: unknown): id is string => typeof id === 'string' && VIDEO_ID.test(id);
const areVideos = (ids: unknown): ids is string[] => Array.isArray(ids) && ids.length > 0 && ids.length <= 50 && ids.every(isVideo);
const isTerm = (term: unknown): term is string => typeof term === 'string' && term.trim() !== '' && term.length <= 100;

const isChannel = (id: unknown): id is string => typeof id === 'string' && /^UC[\w-]{22}$/.test(id);
const isNamed = (name: unknown): name is string => typeof name === 'string' && /^@[^\s/?#]{2,60}$/.test(name);

/** Answers messages by who sends them; `undefined`: refused, and the sender gets nothing. */
export function createMessages({ link, labels, tools, id, site = SITE }: { link: Link; labels: Labels; tools: ToolWindow; /** The extension's own ID. */ id: string; site?: string }) {
  /** Pages of YouTube with our script in them. They hold other people's code, so they may only ask for what is named here. */
  const forPages: Record<string, (message: Record<string, unknown>, sender: Sender) => Promise<unknown>> = {
    state: link.state,
    badges: async ({ ids }) => (areVideos(ids) ? numbers('/api/extension/videos', { ids }) : undefined),
    score: async ({ id }) => (isVideo(id) ? numbers('/api/extension/score', { id }) : undefined),
    panel: async ({ id }) => (isVideo(id) ? numbers('/api/extension/video', { id }) : undefined),
    look: async ({ term }) => (isTerm(term) ? numbers('/api/extension/search', { term }) : undefined),
    'score-term': async ({ term }) => (isTerm(term) ? numbers('/api/extension/search/score', { term }) : undefined),
    results: async ({ term, ids }) => (isTerm(term) && areVideos(ids) ? numbers('/api/extension/results', { term, ids }) : undefined),
    channel: async ({ channel, brief }) => (isChannel(channel) || isNamed(channel) ? numbers('/api/extension/channel', { channel, brief: brief === true }) : undefined),
    similar: async ({ channel }) => (isChannel(channel) ? numbers('/api/extension/channel/similar', { channel }) : undefined),
    'channel-videos': async ({ channel, page }) => (isChannel(channel) && (page === undefined || (typeof page === 'string' && /^[\w=-]{1,200}$/.test(page))) ? numbers('/api/extension/channel/videos', { channel, page }) : undefined),
    toolbar: async ({ fresh }) => (await link.state() === 'ok' ? link.kept('/api/extension/toolbar', TOOLBAR_FRESH, fresh === true) : undefined),
    open: async ({ tool }, { tab }) => (tool === 'settings' ? tools.settings() : isTool(tool) ? tools.open(tool, tab?.windowId) : undefined),
    'ai-videos': labels.all,
    'ai-video': async ({ id }) => (isVideo(id) ? labels.add(id) : undefined),
  };
  /** Asks only while the connection stands, so that a page full of videos doesn't ask a server that is gone again and again. */
  async function numbers(path: string, body: Brings[keyof Brings]) {
    if (await link.state() !== 'ok') return undefined;
    const answer = await link.ask('POST', path, body);
    return answer?.status === 200 ? answer.body : undefined;
  }
  const forUs: typeof forPages = { last: link.last, check: link.check, disconnect: link.disconnect };

  return {
    /** From a part of this extension. */
    async inside(message: unknown, sender: Sender): Promise<unknown> {
      if (sender.id !== id) return undefined;
      const type = typeOf(message), may = sender.origin === `chrome-extension://${id}` ? forUs : PAGES.includes(sender.origin ?? '') ? forPages : {};
      return typeof type === 'string' && Object.hasOwn(may, type) ? may[type](message as Record<string, unknown>, sender) : undefined;
    },

    /** From a web page: only the app's own page at our address, not in a frame, and not the pages there that strangers may open. */
    async outside(message: unknown, sender: Sender): Promise<unknown> {
      if (sender.origin !== site || sender.frameId !== 0 || !sender.url || new URL(sender.url).pathname !== '/') return undefined;
      const type = typeOf(message);
      if (type === 'hello') {
        const { state, email } = await link.check();
        return { version: VERSION, state, email } satisfies SiteAsks['hello'];
      }
      if (type === 'over') return tools.isOurs(sender.tab?.windowId);
      if (type === 'close') return tools.close(sender.tab?.windowId);
      if (type === 'begin') return link.begin();
      if (type !== 'finish') return undefined;
      const { code } = message as { code?: unknown };
      return typeof code === 'string' ? link.finish(code) : undefined;
    },
  };
}
