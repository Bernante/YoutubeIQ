import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { closeWithEscape } from '../web/src/extension-link.ts';
import { leaving } from '../web/src/route.ts';

test('in the window over YouTube Escape closes it, but never while something in it is open or a text would be lost', async (t) => {
  const { window } = new JSDOM('<input id="typed" value="my idea"><input id="empty"><dialog></dialog>'), { document: doc } = window, told: string[] = [], here = { over: true };
  const chrome = { runtime: { sendMessage: (_: string, { type }: { type: string }, answer: (it?: unknown) => void) => { if (type === 'close') told.push(type); answer(type === 'over' ? here.over : undefined); } } };
  const g = globalThis as Record<string, unknown>, before = ['chrome', 'document', 'addEventListener', 'removeEventListener'].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);
  Object.assign(g, { chrome, document: doc, addEventListener: window.addEventListener.bind(window), removeEventListener: window.removeEventListener.bind(window) });
  const stop = closeWithEscape();
  t.after(() => { stop(); leaving.allowed = null; window.close(); for (const [name, was] of before) if (was) Object.defineProperty(globalThis, name, was); else delete g[name]; });
  const press = async (key = 'Escape') => {
    told.length = 0;
    doc.body.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    await new Promise((done) => setTimeout(done, 10));
    return told.length;
  };
  assert.equal(await press(), 1);
  assert.equal(await press('a'), 0);
  doc.querySelector<HTMLElement>('#typed')!.focus();
  assert.equal(await press(), 0, 'a text I type');
  doc.querySelector<HTMLElement>('#empty')!.focus();
  assert.equal(await press(), 1);
  doc.querySelector('dialog')!.setAttribute('open', '');
  assert.equal(await press(), 0, 'a dialog takes it');
  doc.querySelector('dialog')!.removeAttribute('open');
  const menu = (e: Event) => e.preventDefault();
  window.addEventListener('keydown', menu);
  assert.equal(await press(), 0, 'an open menu takes it');
  window.removeEventListener('keydown', menu);
  leaving.allowed = () => false;
  assert.equal(await press(), 0, 'something unsaved');
  leaving.allowed = () => assert.fail('not asked outside that window');
  here.over = false;
  assert.equal(await press(), 0);
});
