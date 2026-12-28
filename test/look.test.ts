import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startTestApp } from './harness.ts';
import { AUTH_ENV } from './fake-google.ts';

/** WCAG 2 contrast ratio of two #rrggbb colours. */
function contrast(a: string, b: string): number {
  const light = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const [dark, bright] = [light(a), light(b)].sort((x, y) => x - y);
  return (bright + 0.05) / (dark + 0.05);
}

const colours = (css: string) => Object.fromEntries([...css.matchAll(/--([\w-]+):\s*(#[\da-f]{6})\b/gi)].map((m) => [m[1], m[2]]));
const styles = readFileSync(new URL('../web/src/styles.css', import.meta.url), 'utf8');

/** Every text colour is one of our tokens, and each reads at 4.5:1 or better (WCAG AA) on each of our backgrounds. */
function checkText(css: string) {
  const tokens = colours(css);
  const text = ['ink', 'muted', 'accent', 'accent-2', 'danger'], fills = ['accent', 'accent-2'];
  const backgrounds = ['ground', 'surface', 'surface-2', 'surface-3'];
  const weak = [...text.flatMap((t) => backgrounds.map((b) => [t, b])), ...fills.map((f) => ['ground', f])].filter(([t, b]) => !(contrast(tokens[t], tokens[b]) >= 4.5));
  assert.deepEqual(weak, []);
  const others = [...css.matchAll(/(?<![\w-])(?:color|fill):\s*([^;}]+)/g)].map((m) => m[1].trim())
    .filter((c) => !['inherit', 'currentColor', 'none', 'var(--ground)', ...text.map((t) => `var(--${t})`)].includes(c));
  assert.deepEqual(others, []);
}

test('black on white is 21:1', () => assert.equal(contrast('#000000', '#ffffff'), 21));

test('text on every page passes WCAG AA', () => checkText(styles));
test('text in the extension passes WCAG AA', () => checkText(readFileSync(new URL('../extension/src/style.css', import.meta.url), 'utf8')));

test('the sign-in pages use our own fonts and colours, and their text passes WCAG AA', async (t) => {
  const h = await startTestApp({ env: { ...AUTH_ENV, RESEND_API_KEY: 'k', EMAIL_FROM: 'youtubeIQ <a@example.com>', CLAUDE_CLIENT_ID: 'id', CLAUDE_CLIENT_SECRET: 's' }, webRoot: 'web/public' });
  t.after(h.close);
  for (const path of ['/', '/auth/forgot-password', '/auth/reset-password', '/auth/callback']) {
    const html = await (await h.raw(path)).text();
    const css = html.match(/<style>([\s\S]*)<\/style>/)![1];
    checkText(css);
    assert.deepEqual(colours(css), colours(styles));
    for (const [, font] of css.matchAll(/url\('([^']+)'\)/g)) assert.equal((await h.raw(font)).status, 200, font);
    assert.deepEqual([...css.matchAll(/font-family:"([^"]+)"/g)].map((m) => m[1]).sort(), ['Inter', 'Space Grotesk']);
  }
});
