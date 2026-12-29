import { readFileSync } from 'node:fs';
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import type { State } from '../src/about.ts';
import { createPage, PLACES } from '../src/page.ts';
import { onSettings, readSettings, saveSetting } from '../src/settings.ts';
import { onYouTube } from '../src/youtube.ts';
import { fakeStorage, NO_PANEL } from './fake-chrome.ts';

/** Real pages of YouTube, saved signed out on 2026-12-29: only the names of their parts, without any text, picture or address. */
const SAVED = ['home', 'search', 'watch', 'channel', 'shorts'];
const after = (ms: number) => new Promise((done) => setTimeout(done, ms));

function open(name: string, change = (html: string) => html) {
  const { window } = new JSDOM(change(readFileSync(new URL(`pages/${name}.html`, import.meta.url), 'utf8')), { url: 'https://www.youtube.com/' });
  /** YouTube goes to another page without loading it. */
  const go = (path: string) => { window.history.pushState(null, '', path); window.document.dispatchEvent(new window.Event('yt-navigate-finish')); };
  return { window, doc: window.document, go };
}
const mark = (doc: Document) => () => doc.createElement('our-thing');
const FAST = { giveUpAfter: 120, pause: 5 };

test('finds the bar at the top on every saved page of YouTube, and puts ours in it once', async () => {
  for (const name of SAVED) {
    const { doc, go } = open(name), page = createPage(doc, FAST);
    page.keep({ place: PLACES.topBar, where: 'afterbegin', make: mark(doc) });
    assert.equal(doc.querySelector('ytd-masthead #end')!.firstElementChild!.localName, 'our-thing', name);
    go('/watch?v=other');
    go('/feed/subscriptions');
    await after(20);
    assert.equal(doc.querySelectorAll('our-thing').length, 1, name);
    page.stop();
    assert.equal(doc.querySelectorAll('our-thing').length, 0, name);
  }
});

test('waits for a place that comes late, and comes back when YouTube builds it anew', async () => {
  const { doc } = open('watch'), end = doc.querySelector('ytd-masthead #end')!, home = end.parentElement!, page = createPage(doc, FAST);
  end.remove();
  page.keep({ place: PLACES.topBar, where: 'afterbegin', make: mark(doc) });
  assert.equal(doc.querySelector('our-thing'), null);
  home.append(end);
  await after(20);
  assert.ok(end.querySelector('our-thing'));
  end.replaceChildren();
  await after(20);
  assert.equal(end.querySelectorAll('our-thing').length, 1);
  page.stop();
});

test('gives up quietly when the place is not there, and looks again on the next page', async () => {
  const { doc, go } = open('watch'), end = doc.querySelector('ytd-masthead #end')!, home = end.parentElement!, page = createPage(doc, FAST);
  end.remove();
  page.keep({ place: PLACES.topBar, where: 'afterbegin', make: mark(doc) });
  await after(FAST.giveUpAfter + 40);
  home.append(end);
  await after(20);
  assert.equal(doc.querySelector('our-thing'), null, 'it stopped looking');
  go('/watch?v=next');
  assert.ok(end.querySelector('our-thing'));
  page.stop();
});

test('a page YouTube left in the document, hidden, does not count', () => {
  const { doc } = open('home', () => '<div hidden><ytd-masthead><div id="end"></div></ytd-masthead></div><ytd-masthead><div id="end" class="now"></div></ytd-masthead>'), page = createPage(doc, FAST);
  page.keep({ place: PLACES.topBar, where: 'afterbegin', make: mark(doc) });
  assert.equal(doc.querySelector('our-thing')!.parentElement!.className, 'now');
  page.stop();
});

test('a fault in one of our things leaves YouTube and the others alone', async () => {
  const { doc, go } = open('home'), page = createPage(doc, FAST);
  let tries = 0;
  page.keep({ place: PLACES.topBar, where: 'afterbegin', make: () => { tries++; throw new Error('our fault'); } });
  page.keep({ place: ['not a [valid name'], where: 'afterbegin', make: mark(doc) });
  page.keep({ place: PLACES.topBar, where: 'afterbegin', make: mark(doc) });
  go('/x');
  await after(20);
  assert.deepEqual([tries, doc.querySelectorAll('our-thing').length], [1, 1]);
  page.stop();
});

function youtube(t: TestContext, first: State) {
  const saved = open('watch'), store = fakeStorage('sync'), at = { area: store.area, changed: store.changed }, now = { state: first as State | 'gone', asked: 0 };
  const stop = onYouTube({
    ...NO_PANEL, doc: saved.doc, settings: () => readSettings(at), onSettings: (then) => onSettings(then, at), numbers: async () => undefined, score: async () => undefined, turn: (on) => saveSetting('badges', on, at),
    state: async () => { now.asked++; if (now.state === 'gone') throw new Error('Extension context invalidated.'); return now.state; },
  });
  t.after(() => { stop(); saved.window.close(); });
  const notice = async () => { await after(20); return saved.doc.querySelector('youtubeiq-notice')?.shadowRoot!.querySelector('div') ?? null; };
  return { ...saved, now, notice, turn: (on: boolean) => saveSetting('notice', on, at), listeners: store.listeners };
}

test('connected: nothing of ours is on YouTube', async (t) => {
  const { notice } = youtube(t, 'ok');
  assert.equal(await notice(), null);
});

test('signed out or unreachable: one small notice, which goes when it works again', async (t) => {
  const { now, notice, go, doc } = youtube(t, 'signed-out');
  const line = (await notice())!;
  assert.match(line.textContent!, /youtubeIQ isn't connected.*Connect/);
  const link = line.querySelector('a')!;
  assert.deepEqual([link.href, link.target, link.rel], ['https://youtube-iq-azure.vercel.app/#/extension', '_blank', 'noopener noreferrer']);
  now.state = 'unreachable';
  go('/watch?v=two');
  assert.match((await notice())!.textContent!, /youtubeIQ can't be reached/);
  assert.equal(doc.querySelectorAll('youtubeiq-notice').length, 1);
  now.state = 'ok';
  go('/watch?v=three');
  assert.equal(await notice(), null);
});

test('connected in another tab: the notice is gone when I come back to this one', async (t) => {
  const { now, notice, doc, window } = youtube(t, 'signed-out');
  assert.ok(await notice());
  now.state = 'ok';
  doc.dispatchEvent(new window.Event('visibilitychange'));
  // jsdom calls every document hidden.
  assert.equal(doc.hidden, true);
  assert.ok(await notice());
  Object.defineProperty(doc, 'hidden', { value: false });
  doc.dispatchEvent(new window.Event('visibilitychange'));
  assert.equal(await notice(), null);
});

test('I hide the notice: it stays away while nothing changes', async (t) => {
  const { now, notice, go } = youtube(t, 'signed-out');
  (await notice())!.querySelector('button')!.click();
  assert.equal(await notice(), null);
  go('/watch?v=two');
  assert.equal(await notice(), null);
  now.state = 'ok';
  go('/watch?v=three');
  await notice();
  now.state = 'signed-out';
  go('/watch?v=four');
  assert.ok(await notice());
});

test('the switch works at once, without loading the page again', async (t) => {
  const { turn, notice, now } = youtube(t, 'signed-out');
  assert.ok(await notice());
  await turn(false);
  assert.equal(await notice(), null);
  const { asked } = now;
  await turn(true);
  assert.ok(await notice());
  assert.equal(now.asked, asked + 1);
});

test('the extension was reloaded or removed: this page cleans up and goes silent', async (t) => {
  const { now, notice, go, listeners } = youtube(t, 'signed-out');
  assert.ok(await notice());
  now.state = 'gone';
  go('/watch?v=two');
  assert.equal(await notice(), null);
  const { asked } = now;
  go('/watch?v=three');
  await notice();
  assert.deepEqual([now.asked, listeners.size], [asked, 0]);
});
