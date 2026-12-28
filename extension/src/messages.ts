import { PAGES, SITE, VERSION, type SiteAsks, type State } from './about.ts';
import type { Known, Link } from './link.ts';

/** What the parts of the extension ask the background worker. */
export type Asks = {
  /** From a page of YouTube: only how it stands, never who I am. */
  state: State;
  /** From the popup and the settings page. */
  last: Known;
  check: Known;
  disconnect: boolean;
};

type Sender = Pick<chrome.runtime.MessageSender, 'id' | 'origin' | 'url' | 'frameId'>;

const typeOf = (message: unknown) => (typeof message === 'object' && message !== null ? (message as { type?: unknown }).type : undefined);

/** Answers messages by who sends them; `undefined`: refused, and the sender gets nothing. */
export function createMessages({ link, id, site = SITE }: { link: Link; /** The extension's own ID. */ id: string; site?: string }) {
  /** Pages of YouTube with our script in them. They hold other people's code, so they may only ask for what is named here. */
  const forPages: Record<string, () => Promise<unknown>> = { state: link.state };
  const forUs: Record<string, () => Promise<unknown>> = { last: link.last, check: link.check, disconnect: link.disconnect };

  return {
    /** From a part of this extension. */
    async inside(message: unknown, sender: Sender): Promise<unknown> {
      if (sender.id !== id) return undefined;
      const type = typeOf(message), may = sender.origin === `chrome-extension://${id}` ? forUs : PAGES.includes(sender.origin ?? '') ? forPages : {};
      return typeof type === 'string' && Object.hasOwn(may, type) ? may[type]() : undefined;
    },

    /** From a web page: only the app's own page at our address, not in a frame, and not the pages there that strangers may open. */
    async outside(message: unknown, sender: Sender): Promise<unknown> {
      if (sender.origin !== site || sender.frameId !== 0 || !sender.url || new URL(sender.url).pathname !== '/') return undefined;
      const type = typeOf(message);
      if (type === 'hello') {
        const { state, email = null } = await link.check();
        return { version: VERSION, state, email } satisfies SiteAsks['hello'];
      }
      if (type === 'begin') return link.begin();
      if (type !== 'finish') return undefined;
      const { code } = message as { code?: unknown };
      return typeof code === 'string' ? link.finish(code) : undefined;
    },
  };
}
