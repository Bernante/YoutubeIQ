import { PAGES, SITE, VERSION, type SiteAsks, type State } from './about.ts';
import type { Badges } from '../../server/extension-badges.ts';
import type { Panel } from '../../server/extension-panel.ts';
import type { Known, Link } from './link.ts';

/** What the parts of the extension ask the background worker. */
export type Asks = {
  /** From a page of YouTube: only how it stands, never who I am. */
  state: State;
  /** Numbers for the video cards on the page, 50 at most; a score costs units and comes only for a click. `undefined`: none just now. */
  badges: Badges | undefined;
  score: Badges | undefined;
  /** All about the video that plays, for the panel next to it: 3 units at most. */
  panel: Panel | undefined;
  /** From the popup and the settings page. */
  last: Known;
  check: Known;
  disconnect: boolean;
};

/** What a question brings along. */
export type Brings = { badges: { ids: string[] }; score: { id: string }; panel: { id: string } };

type Sender = Pick<chrome.runtime.MessageSender, 'id' | 'origin' | 'url' | 'frameId'>;

const typeOf = (message: unknown) => (typeof message === 'object' && message !== null ? (message as { type?: unknown }).type : undefined);

const VIDEO_ID = /^[\w-]{11}$/;
const isVideo = (id: unknown): id is string => typeof id === 'string' && VIDEO_ID.test(id);

/** Answers messages by who sends them; `undefined`: refused, and the sender gets nothing. */
export function createMessages({ link, id, site = SITE }: { link: Link; /** The extension's own ID. */ id: string; site?: string }) {
  /** Pages of YouTube with our script in them. They hold other people's code, so they may only ask for what is named here. */
  const forPages: Record<string, (message: Record<string, unknown>) => Promise<unknown>> = {
    state: link.state,
    badges: async ({ ids }) => (Array.isArray(ids) && ids.length > 0 && ids.length <= 50 && ids.every(isVideo) ? numbers('/api/extension/videos', { ids }) : undefined),
    score: async ({ id }) => (isVideo(id) ? numbers('/api/extension/score', { id }) : undefined),
    panel: async ({ id }) => (isVideo(id) ? numbers('/api/extension/video', { id }) : undefined),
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
      return typeof type === 'string' && Object.hasOwn(may, type) ? may[type](message as Record<string, unknown>) : undefined;
    },

    /** From a web page: only the app's own page at our address, not in a frame, and not the pages there that strangers may open. */
    async outside(message: unknown, sender: Sender): Promise<unknown> {
      if (sender.origin !== site || sender.frameId !== 0 || !sender.url || new URL(sender.url).pathname !== '/') return undefined;
      const type = typeOf(message);
      if (type === 'hello') {
        const { state, email } = await link.check();
        return { version: VERSION, state, email } satisfies SiteAsks['hello'];
      }
      if (type === 'begin') return link.begin();
      if (type !== 'finish') return undefined;
      const { code } = message as { code?: unknown };
      return typeof code === 'string' ? link.finish(code) : undefined;
    },
  };
}
