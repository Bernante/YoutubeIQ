// Tries the extension on the real YouTube, signed out, with a local youtubeIQ in memory and a temporary browser profile:
//   npm run build && node --disable-warning=ExperimentalWarning extension/try/try.ts <empty folder for pictures>
// Needs Playwright installed globally and its Chromium on this computer: nothing is downloaded, and nobody's own Chrome is touched.
// With YIQ_REAL_YOUTUBE=1 the numbers come from the real YouTube API (key from server.env; about 20 units a run), else they are made up.
import { execSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { startTestApp, TEST_ENV } from '../../test/harness.ts';
import { buildExtension } from '../build.ts';

const root = join(import.meta.dirname, '../..'), here = resolve(process.argv[2] ?? '');
if (!process.argv[2] || !existsSync(here)) throw new Error('Give an empty folder for the pictures.');
const { chromium } = createRequire(import.meta.url)(join(execSync('npm root -g').toString().trim(), 'playwright'));
const browsers = join(process.env.LOCALAPPDATA!, 'ms-playwright');
const exe = readdirSync(browsers).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse().map((d) => join(browsers, d, 'chrome-win64/chrome.exe')).find(existsSync);

const real = process.env.YIQ_REAL_YOUTUBE === '1';
if (real) process.loadEnvFile(join(root, 'server.env'));
/** Made-up numbers for whatever video is asked, in the API's own form. */
function madeUp(url: URL) {
  const ids = url.searchParams.get('id')?.split(',') ?? [], channel = 'UC' + 'x'.repeat(22);
  if (url.pathname.endsWith('/channels')) return { items: ids.map((id) => ({ id, snippet: { title: 'Made up', publishedAt: '2020-01-01T00:00:00Z' }, statistics: { subscriberCount: '4210', viewCount: '1', videoCount: '9' }, contentDetails: { relatedPlaylists: { uploads: 'UU' } } })) };
  if (url.pathname.endsWith('/videos')) return { items: ids.map((id, i) => ({ id, snippet: { title: 'Made up', channelId: channel, publishedAt: '2026-12-20T00:00:00Z' }, contentDetails: { duration: i % 2 ? 'PT50S' : 'PT5M' }, statistics: { viewCount: String((i + 1) * 9_000), likeCount: '9999' } })) };
  return { items: [] };
}
const h = await startTestApp({ webRoot: join(root, 'dist'), now: new Date().toISOString(), env: { ...TEST_ENV, ...(real ? { YOUTUBE_API_KEY: process.env.YOUTUBE_API_KEY } : {}) }, fixtures: (url) => (url.hostname !== 'www.googleapis.com' ? undefined : real ? globalThis.fetch(url) : madeUp(url)) });
const ext = await buildExtension(join(here, 'ext'), h.url), profile = mkdtempSync(join(here, 'profile-'));
const ctx = await chromium.launchPersistentContext(profile, { executablePath: exe, headless: true, locale: 'en-US', viewport: { width: 1440, height: 900 }, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] });
const units = async () => (await h.get('/api/extension')).body.badges.used as number;
const badges = (page: any) => page.evaluate(() => {
  const all = [...document.querySelectorAll('youtubeiq-badges')].filter((e) => !e.closest('[hidden]')), cards = [...document.querySelectorAll('yt-lockup-view-model, ytd-video-renderer, ytm-shorts-lockup-view-model')].filter((e) => !e.closest('[hidden]'));
  return { cards: cards.length, badges: all.length, first: all.slice(0, 4).map((e) => [...e.shadowRoot!.querySelectorAll('button')].map((b) => b.textContent).join(' | ')) };
});
try {
  let site: any;
  for (let i = 0; i < 40 && !site; i++) { await new Promise((r) => setTimeout(r, 500)); site = ctx.pages().find((p: any) => p.url().includes('#/extension')); }
  await site.click('button:text-is("Connect")');
  await site.waitForSelector('text=Video cards on YouTube show their numbers');
  const card = site.locator('section.card', { hasText: 'YouTube units for badges' });
  await card.screenshot({ path: join(here, 'units.png') });
  await site.setViewportSize({ width: 390, height: 844 });
  await card.screenshot({ path: join(here, 'units-phone.png') });

  const yt = await ctx.newPage();
  const see = async (name: string, wait = 7000) => {
    await yt.waitForTimeout(wait);
    await yt.screenshot({ path: join(here, name + '.png') });
    console.log(name, JSON.stringify(await badges(yt)), 'units', await units());
  };
  const search = () => yt.goto('https://www.youtube.com/results?search_query=funny+cats', { waitUntil: 'domcontentloaded' });
  /** Long tasks while scrolling through some screens of results: compare with badges off. */
  const scroll = () => yt.evaluate(async () => {
    const long: number[] = [], observer = new PerformanceObserver((list) => long.push(...list.getEntries().map((e) => Math.round(e.duration))));
    observer.observe({ entryTypes: ['longtask'] });
    for (let i = 0; i < 25; i++) { scrollBy(0, 1200); await new Promise((r) => setTimeout(r, 400)); }
    return { long: long.length, longest: Math.max(0, ...long), sum: long.reduce((a, b) => a + b, 0) };
  });
  const turn = (on: boolean) => ctx.serviceWorkers()[0].evaluate((now: boolean) => chrome.storage.sync.set({ 'on:badges': now }), on);
  await turn(false);
  await search();
  await see('off');
  console.log('scrolling without badges', JSON.stringify(await scroll()));
  await turn(true);
  await search();
  await see('search');
  console.log('scrolling with badges', JSON.stringify(await scroll()));
  await see('scrolled', 3000);
  await yt.evaluate(() => scrollTo(0, 0));
  await yt.waitForTimeout(1000);

  const chip = yt.locator('youtubeiq-badges button:text-is("Outlier?")').first();
  if (await chip.count()) {
    await chip.hover();
    await yt.waitForTimeout(600);
    await yt.screenshot({ path: join(here, 'tip.png') });
    const host = await chip.evaluateHandle((c: Element) => (c.getRootNode() as ShadowRoot).host.closest('ytd-video-renderer, yt-lockup-view-model, ytm-shorts-lockup-view-model'));
    await chip.click();
    await yt.waitForTimeout(4000);
    console.log('score', await host.evaluate((c: Element) => c.querySelector('youtubeiq-badges')?.shadowRoot!.querySelector('div')!.innerText), 'still on', yt.url(), 'units', await units());
  }
  // To a video and from there to the next, without loading the page again.
  await yt.locator('ytd-video-renderer a#video-title').first().click();
  await see('watch', 9000);
  await yt.locator('yt-lockup-view-model a.ytLockupMetadataViewModelTitle').first().click();
  await see('watch-next', 9000);
  const wrong = await yt.evaluate(() => [...document.querySelectorAll('yt-lockup-view-model')].filter((c) => c.querySelector('youtubeiq-badges') && /[?&]list=/.test(c.querySelector('a.ytLockupMetadataViewModelTitle')?.getAttribute('href') ?? '')).length);
  console.log('badges on playlists and mixes', wrong);
  await yt.evaluate(() => { document.documentElement.setAttribute('dark', ''); });
  await see('dark', 500);

  await yt.locator('youtubeiq-badges button:visible').first().click();
  await yt.waitForTimeout(300);
  await yt.locator('youtubeiq-tip button:text-is("Hide badges")').click();
  await see('hidden', 800);
  await yt.locator('youtubeiq-tip button:text-is("Show them again")').click();
  await yt.waitForTimeout(1000);
  await h.send('POST', '/api/extension/limit', { units: 1 });
  await yt.goto('https://www.youtube.com/results?search_query=paper+planes', { waitUntil: 'domcontentloaded' });
  await see('paused');
  const settings = await ctx.newPage();
  await settings.goto(ctx.serviceWorkers()[0].url().replace('background.js', 'settings.html'));
  await settings.waitForTimeout(1200);
  await settings.screenshot({ path: join(here, 'settings.png'), fullPage: true });
} catch (err) {
  console.log('FAILED', (err as Error).message);
  process.exitCode = 1;
}
await ctx.close();
await h.close();
rmSync(profile, { recursive: true, force: true });
