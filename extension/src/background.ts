import { CONNECT_PAGE } from './about.ts';
import { createLabels } from './labels.ts';
import { createLink } from './link.ts';
import { createMessages } from './messages.ts';
import { createToolWindow } from './tool-window.ts';

/* The background worker: Chrome starts it for a message and stops it again. Everything it must remember is in chrome.storage. */
const link = createLink({ local: chrome.storage.local, session: chrome.storage.session, fetch: (...args) => fetch(...args), now: Date.now });
const messages = createMessages({ link, labels: createLabels(chrome.storage.local), tools: createToolWindow({ chrome, session: chrome.storage.session }), id: chrome.runtime.id });

const answer = (asked: Promise<unknown>, reply: (answer?: unknown) => void) => {
  asked.then(reply, () => reply());
  return true; // the answer comes later
};
chrome.runtime.onMessage.addListener((message, sender, reply) => answer(messages.inside(message, sender), reply));
chrome.runtime.onMessageExternal.addListener((message, sender, reply) => answer(messages.outside(message, sender), reply));

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') void chrome.tabs.create({ url: CONNECT_PAGE }); // on to Connect
});
