import type { Batch, ChannelPage, ListedVideo, Similar } from '../../server/extension-channel.ts';
import type { Paused } from '../../server/extension-units.ts';
import { cardText, drawStrip, exportName, makeWindow, videosCsv, type Answer, type WindowShown } from './channel-view.ts';
import { PLACES, READY, type Page } from './page.ts';
import type { Acts as Files } from './panel-view.ts';
import { STANDARD_RPM, type Rpm, type Settings } from './settings.ts';
import { createTip } from './tip.ts';

/** A channel I only pass by costs nothing: the line waits this long; the small card, this long with the mouse at rest. */
const SETTLE = 1_000, REST = 600;
/** YouTube didn't say that its page is ready: then we look anyway. */
const PATIENCE = 5_000;

type Deps = Pick<Files, 'copy' | 'save'> & {
  doc: Document;
  page: Page;
  /** These ask our server through the background worker; `undefined`: no answer. */
  channel: (name: string, brief: boolean) => Promise<ChannelPage | undefined>;
  similar: (id: string) => Promise<Similar | undefined>;
  channelVideos: (id: string, page?: string) => Promise<Batch | undefined>;
  rpm: () => Promise<Rpm>;
  saveRpm: (rpm: Rpm) => Promise<unknown>;
  onPaused: (paused: Paused) => void;
};

const ID = /^UC[\w-]{22}$/, NAME = /^@[^\s/?#]{2,60}$/;
/** The first parts of a channel's address; null on every other page. */
function channelPath(path: string): string[] | null {
  let parts: string[];
  try { parts = path.split('/').filter(Boolean).map(decodeURIComponent); } catch { return null; }
  if (NAME.test(parts[0] ?? '')) return [parts[0]];
  return ['channel', 'c', 'user'].includes(parts[0]) && parts[1] ? parts.slice(0, 2) : null;
}
/** The @handle or ID an address names. Old addresses (/c/, /user/) name neither. */
const nameIn = (parts: string[] | null) => (!parts ? null : parts.length === 1 ? parts[0] : parts[0] === 'channel' && ID.test(parts[1]) ? parts[1] : null);

/** Names of channels in lists and next to a video; not in comments and the menu. */
const CARD = ':is(ytd-video-owner-renderer, ytd-video-renderer, ytd-channel-renderer, yt-lockup-view-model) a[href]';

/** The line of numbers on a channel's page, its window, and the small card at a channel's name. Nothing happens before `show` gives the settings. */
export function createChannel({ doc, page, channel: ask, similar, channelVideos, rpm: readRpm, saveRpm, onPaused, copy, save }: Deps, { settle = SETTLE, rest = REST }: { settle?: number; rest?: number } = {}) {
  const tip = createTip(doc);
  type Visit = { key: string; redraw: () => void; end: () => void };
  let settings: Settings | null = null, now: Visit | null = null, closeWindow = () => {};

  async function read(name: string, brief: boolean): Promise<ChannelPage | undefined> {
    const answer = await ask(name, brief).catch(() => undefined);
    if (answer?.paused) onPaused(answer.paused);
    return answer;
  }

  function leave() {
    const before = now;
    now = null;
    before?.end();
    tip.hide();
  }

  function visit(ready = true) {
    const parts = settings?.channel ? channelPath(doc.location.pathname) : null, key = parts?.join('/').toLowerCase();
    if (key && now?.key === key) return;
    leave();
    if (key) start(key, ready);
  }

  /** What the page itself calls the channel, for the old addresses. */
  const nameOnPage = () => [...doc.querySelectorAll('ytd-browse yt-page-header-view-model .ytContentMetadataViewModelMetadataText')].filter((it) => !it.closest('[hidden]')).map((it) => it.textContent!.trim()).find((text) => NAME.test(text)) ?? null;

  function start(key: string, ready: boolean) {
    const mine: Visit = now = { key, redraw: () => {}, end: () => {} };
    let rested = false, started = false, late = false, remove = () => {};
    const begin = () => {
      if (started || !rested || !ready || doc.hidden) return; // a tab I don't look at waits
      started = true;
      const name = nameIn(channelPath(doc.location.pathname)) ?? (late ? null : nameOnPage()); // late: the channel before may still stand there
      if (name) remove = strip(mine, name);
    };
    const onReady = () => { ready = true; begin(); };
    const onLate = () => { late = !ready; onReady(); };
    const first = setTimeout(() => { rested = true; begin(); }, settle), last = setTimeout(onLate, settle + PATIENCE);
    doc.addEventListener(READY, onReady);
    doc.addEventListener('visibilitychange', begin);
    mine.end = () => { clearTimeout(first); clearTimeout(last); doc.removeEventListener(READY, onReady); doc.removeEventListener('visibilitychange', begin); remove(); };
  }

  function strip(mine: Visit, name: string): () => void {
    const host = doc.createElement('youtubeiq-channel'), root = host.attachShadow({ mode: 'open' });
    for (const type of ['click', 'pointerdown', 'mousedown', 'mouseup', 'keydown', 'keyup', 'keypress']) host.addEventListener(type, (e) => e.stopPropagation()); // no shortcuts of YouTube
    let answer: Answer = 'loading', rpm: Rpm | null = null, asked = false;
    const draw = () => {
      if (now !== mine || !settings || !rpm) return;
      drawStrip(doc, root, tip, answer, settings, rpm, { again: () => void load(), open: () => openWindow(name, answer, () => root.querySelector<HTMLElement>('.go')) });
      tip.check();
    };
    async function load() {
      answer = 'loading';
      rpm = await readRpm().catch(() => STANDARD_RPM);
      draw();
      const got = await read(name, false);
      if (now !== mine) return;
      answer = got ?? 'failed';
      draw();
    }
    mine.redraw = () => void readRpm().then((next) => { rpm = next; draw(); }, () => {});
    // Only once its place is there: a line nobody sees costs nothing.
    return page.keep({ place: PLACES.channel, where: 'afterbegin', make: () => { if (!asked) { asked = true; void load(); } return host; } });
  }

  /** `back`: what gets the keyboard when the window closes. */
  function openWindow(name: string, known: Answer, back: () => HTMLElement | null) {
    closeWindow();
    tip.hide();
    const shown: WindowShown = { page: typeof known === 'string' ? 'loading' : known, tab: 'stats', rpm: STANDARD_RPM, similar: 'loading', export: { got: 0, running: false, end: null } };
    let open = true, lookedFor = false;
    const draw = () => { if (open) view.draw(shown); };
    async function load() {
      shown.page = 'loading';
      draw();
      shown.page = await read(name, false) ?? 'failed';
      draw();
      if (open && shown.tab === 'similar') void findSimilar(); // it waited for the channel
    }
    const idNow = () => (typeof shown.page === 'string' ? null : shown.page.channel);
    async function findSimilar() {
      const channel = idNow();
      if (!channel || (lookedFor && shown.similar !== 'failed')) return;
      lookedFor = true;
      shown.similar = 'loading';
      draw();
      const answer = await similar(channel.id).catch(() => undefined);
      if (answer?.paused) onPaused(answer.paused);
      shown.similar = answer ?? 'failed';
      draw();
    }
    /** Reads all videos, 50 at a time, and saves what came, also when it ends early. */
    async function getFile() {
      const channel = idNow();
      if (!channel || shown.export.running) return;
      const its = shown.export = { got: 0, running: true, end: null } as WindowShown['export'], videos = new Map<string, ListedVideo>();
      let next: string | undefined;
      draw();
      do {
        const batch = await channelVideos(channel.id, next).catch(() => undefined);
        if (!batch?.ok) {
          its.end ??= batch?.paused ? 'paused' : 'failed';
          if (batch?.paused) onPaused(batch.paused);
          break;
        }
        for (const v of batch.videos) videos.set(v.id, v);
        its.got = videos.size;
        next = batch.next ?? undefined;
        if (!next) its.end = 'done';
        draw();
      } while (!its.end && open); // a closed window asks no more, but what was paid for is saved
      its.running = false;
      if (videos.size) save(videosCsv([...videos.values()]), exportName(channel));
      draw();
    }
    const view = makeWindow(doc, {
      copy, save, again: () => void load(), similarAgain: () => void findSimilar(), close: () => closeWindow(),
      open: (tab) => { shown.tab = tab; draw(); if (tab === 'similar') void findSimilar(); },
      rpm: (next) => { shown.rpm = next; draw(); saveRpm(next).then(() => now?.redraw(), () => {}); },
      start: () => void getFile(), stop: () => { shown.export.end = 'stopped'; },
    });
    closeWindow = () => {
      open = false;
      closeWindow = () => {};
      view.remove();
      back()?.focus();
    };
    draw();
    view.open();
    void readRpm().then((next) => { shown.rpm = next; draw(); }, () => {});
    if (shown.page === 'loading') void load();
  }

  // The small card: one listener for all names, because YouTube makes and remakes them.
  let timer: ReturnType<typeof setTimeout> | undefined, at: Element | null = null;
  const seen = new Map<string, ChannelPage>();
  const nameAt = (e: Event) => {
    const link = (e.target as Element | null)?.closest?.<HTMLElement>(CARD), href = link?.getAttribute('href');
    if (!link || !href || !URL.canParse(href, doc.location.href)) return null;
    const { origin, pathname } = new URL(href, doc.location.href), parts = channelPath(pathname), name = nameIn(parts);
    return origin === 'https://www.youtube.com' && name && pathname.split('/').filter(Boolean).length === parts!.length ? { link, name } : null;
  };
  function away() { clearTimeout(timer); at = null; }
  function over(e: Event) {
    const found = nameAt(e);
    if (found?.link === at) return;
    away();
    if (!found || !settings?.['channel-card']) return;
    at = found.link;
    timer = setTimeout(() => void card(found.link, found.name), rest);
  }
  async function card(link: HTMLElement, name: string) {
    const [answer, rpm] = await Promise.all([seen.get(name) ?? read(name, true), readRpm().catch(() => null)]), channel = answer?.channel;
    if (!channel || !rpm || at !== link || !link.isConnected || !settings?.['channel-card']) return; // I moved on
    seen.set(name, answer);
    tip.at(link, { title: channel.title, text: cardText({ ...answer, channel }, rpm), button: { text: 'Channel stats', act: () => openWindow(name, 'loading', () => link) } });
  }
  doc.addEventListener('mouseover', over, { capture: true, passive: true });

  page.onMove((ready) => { away(); closeWindow(); seen.clear(); visit(ready); });
  return {
    /** null: nothing now. */
    show(next: Settings | null) {
      settings = next;
      visit();
      now?.redraw();
      if (!next) { away(); closeWindow(); }
    },
    stop() {
      settings = null;
      away();
      closeWindow();
      leave();
      doc.removeEventListener('mouseover', over, { capture: true });
    },
  };
}
