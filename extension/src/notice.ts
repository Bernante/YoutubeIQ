import type { Badges } from '../../server/extension-badges.ts';
import { CONNECT_PAGE, type State } from './about.ts';

export type Trouble = Exclude<State, 'ok'> | NonNullable<Badges['paused']>;

function wordsOf(trouble: Trouble): string {
  if (trouble === 'signed-out') return "youtubeIQ isn't connected";
  if (trouble === 'unreachable') return "youtubeIQ can't be reached";
  const until = new Date(trouble.resetsAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `Numbers pause until ${until}: ${trouble.why === 'limit' ? `today's ${trouble.limit.toLocaleString('en-US')} YouTube units for them are used` : "youtubeIQ needs the rest of today's YouTube units"}`;
}

/* Its own small world (a shadow root), so YouTube's styles don't reach it and ours don't reach YouTube. Colours: web/src/styles.css. */
const CSS = `:host{all:initial;align-self:center;flex:none;margin-right:8px}
div{display:flex;align-items:center;gap:4px;height:32px;padding:0 4px 0 12px;border:1px solid #232c38;border-radius:999px;background:#151b23;color:#f2f5f8;font:500 12px/18px Inter,Roboto,Arial,sans-serif;white-space:nowrap}
a{color:#2fe0a0;font-weight:600;padding:4px}button{display:grid;place-items:center;width:24px;height:24px;padding:0;border:0;border-radius:50%;background:none;color:#99a3b1;font:400 16px/1 Arial,sans-serif;cursor:pointer}
button:hover{background:#1c2430;color:#f2f5f8}:focus-visible{outline:2px solid #2fe0a0;outline-offset:1px}@media(max-width:900px){.wide{display:none}a::after{content:' youtubeIQ'}}`;

/** The one small line on YouTube when something is wrong with the connection, or the numbers pause. Built without HTML text, which YouTube's pages forbid. */
export function makeNotice(doc: Document, trouble: Trouble, close: () => void): Element {
  const host = doc.createElement('youtubeiq-notice'), root = host.attachShadow({ mode: 'open' });
  const style = doc.createElement('style'), line = doc.createElement('div'), words = doc.createElement('span'), button = doc.createElement('button');
  style.textContent = CSS;
  line.setAttribute('role', 'status');
  words.textContent = wordsOf(trouble);
  line.append(words);
  if (trouble === 'signed-out') {
    words.className = 'wide'; // on a narrow window the link says enough
    const link = doc.createElement('a');
    link.href = CONNECT_PAGE;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'Connect';
    link.setAttribute('aria-label', 'Connect youtubeIQ');
    line.append(link);
  }
  button.type = 'button';
  button.textContent = '×';
  button.setAttribute('aria-label', 'Hide this notice');
  button.addEventListener('click', close);
  line.append(button);
  root.append(style, line);
  return host;
}
