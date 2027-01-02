// Tries the extension on the real YouTube, signed out, with a local youtubeIQ in memory and a temporary browser profile:
//   npm run build && node --disable-warning=ExperimentalWarning extension/try/try.ts <empty folder for pictures>
// Needs Playwright installed globally and its Chromium on this computer: nothing is downloaded, and nobody's own Chrome is touched.
// A second word, `panel`, tries only the panel next to a video; `search` only the Search Companion and the Keywords chips; `filters` only the bar above the videos; `channel` only what is on channel pages; `card` only the card at channel names; `toolbar` only the bar at the top, the links in YouTube's menus and the window with our pages (a third word, `menus`: only the links in the menus that YouTube builds on a click).
// With YIQ_REAL_YOUTUBE=1 the numbers come from the real YouTube API (key from server.env; about 20 units a run), else they are made up.
import { execSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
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
  if (url.pathname.endsWith('/channels')) return { items: ids.map((id) => ({ id, brandingSettings: { channel: { keywords: 'cats "funny cats" pets' } }, snippet: { title: 'Made up', customUrl: '@madeup', publishedAt: '2020-01-01T00:00:00Z' }, statistics: { subscriberCount: '4210', viewCount: '90000', videoCount: '9' }, contentDetails: { relatedPlaylists: { uploads: 'UU' } } })) };
  if (url.pathname.endsWith('/videos')) return { items: ids.map((id, i) => ({ id, snippet: { title: 'Made up cats: 5 that kill time', description: 'Funny cats all day.', tags: ['funny cats', 'cats', 'pets'], channelId: channel, publishedAt: '2026-12-20T00:00:00Z' }, contentDetails: { duration: i % 2 ? 'PT50S' : 'PT5M', caption: String(i % 3 === 0) }, statistics: { viewCount: String((i + 1) * 9_000), likeCount: String((i + 1) * 300), commentCount: '40' } })) };
  return { items: [] };
}
const h = await startTestApp({ webRoot: join(root, 'dist'), now: new Date().toISOString(), env: { ...TEST_ENV, ...(real ? { YOUTUBE_API_KEY: process.env.YOUTUBE_API_KEY } : {}) }, fixtures: (url) => (url.hostname === 'suggestqueries.google.com' ? (real ? globalThis.fetch(url) : [url.searchParams.get('q'), ['funny cats compilation', 'funny cats and dogs', 'funny cats videos'], [], {}]) : url.hostname !== 'www.googleapis.com' ? undefined : real ? globalThis.fetch(url) : madeUp(url)) });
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
  const card = site.locator('section.card', { hasText: 'YouTube units for the extension' });
  await card.screenshot({ path: join(here, 'units.png') });
  await site.setViewportSize({ width: 390, height: 844 });
  await card.screenshot({ path: join(here, 'units-phone.png') });

  const yt = await ctx.newPage();
  const see = async (name: string, wait = 7000) => {
    await yt.waitForTimeout(wait);
    await yt.screenshot({ path: join(here, name + '.png') });
    console.log(name, JSON.stringify(await badges(yt)), 'units', await units());
  };
  const search = async () => {
    await yt.goto('https://www.youtube.com/results?search_query=funny+cats', { waitUntil: 'domcontentloaded' });
    // YouTube's question about cookies, in some countries.
    await yt.getByRole('button', { name: /^Reject/ }).first().click({ timeout: 12_000 }).catch(() => {});
  };
  /** Long tasks while scrolling through some screens of results: compare with badges off. */
  const scroll = () => yt.evaluate(async () => {
    const long: number[] = [], observer = new PerformanceObserver((list) => long.push(...list.getEntries().map((e) => Math.round(e.duration))));
    observer.observe({ entryTypes: ['longtask'] });
    for (let i = 0; i < 25; i++) { scrollBy(0, 1200); await new Promise((r) => setTimeout(r, 400)); }
    return { long: long.length, longest: Math.max(0, ...long), sum: long.reduce((a, b) => a + b, 0) };
  });
  const turn = (on: boolean) => ctx.serviceWorkers()[0].evaluate((now: boolean) => chrome.storage.sync.set({ 'on:badges': now }), on);
  const lookAt = async (name: string, wait = 1200) => {
    await yt.waitForTimeout(wait);
    await yt.screenshot({ path: join(here, name + '.png'), timeout: 60_000 }).catch(() => console.log('no picture of', name));
    console.log(name, JSON.stringify(await yt.evaluate(() => {
      const all = [...document.querySelectorAll('youtubeiq-channel')].filter((e) => !e.closest('[hidden]')), box = all[0]?.getBoundingClientRect(), under = all[0]?.nextElementSibling?.getBoundingClientRect(), win = document.querySelector('youtubeiq-channel-window')?.shadowRoot!.querySelector('dialog');
      return { lines: all.length, at: box && [box.x, box.y, box.width, box.height].map(Math.round), under: under && [under.x, under.y, under.width].map(Math.round), wide: document.documentElement.scrollWidth - innerWidth, text: (all[0]?.shadowRoot!.querySelector('section') as HTMLElement | null)?.innerText.replace(/\s+/g, ' ').slice(0, 260), window: (win as HTMLElement | null)?.innerText.replace(/\s+/g, ' ').slice(0, 400), card: (document.querySelector('youtubeiq-tip')?.shadowRoot!.querySelector('div') as HTMLElement | null)?.innerText };
    })), 'units', await units());
  };
  if (process.argv[3] === 'panel') await tryPanel();
  else if (process.argv[3] === 'search') await trySearch();
  else if (process.argv[3] === 'filters') await tryFilters();
  else if (process.argv[3] === 'channel') await tryChannel();
  else if (process.argv[3] === 'card') await tryCard();
  else if (process.argv[3] === 'toolbar') await tryToolbar();
  else await tryBadges();

  /** Through a video and the next one, in every shape of the page. */
  async function tryPanel() {
    const panel = () => yt.evaluate(() => {
      const all = [...document.querySelectorAll('youtubeiq-panel')], host = all[0], box = host?.getBoundingClientRect(), player = document.querySelector('#movie_player video') as HTMLVideoElement | null;
      return { panels: all.length, at: box && [box.x, box.y, box.width, box.height].map(Math.round), in: host?.parentElement?.id, plays: player && !player.paused && player.currentTime > 0, text: (host?.shadowRoot!.querySelector('section') as HTMLElement | null)?.innerText.replace(/\s+/g, ' ').slice(0, 260) };
    });
    const look = async (name: string, wait = 1500) => {
      await yt.waitForTimeout(wait);
      await yt.screenshot({ path: join(here, name + '.png'), timeout: 60_000 }).catch(() => console.log('no picture of', name));
      console.log(name, JSON.stringify(await panel()), 'units', await units());
    };
    const press = (name: string) => yt.locator(`youtubeiq-panel button:text-is("${name}")`).click(), fold = (name: string) => yt.locator(`youtubeiq-panel button[aria-label="${name} the youtubeIQ panel"]`).click();
    await search();
    await yt.waitForTimeout(5000);
    await yt.locator('ytd-video-renderer a#video-title').first().click();
    await look('panel', 14_000);
    await press('Overview');
    await look('panel-overview');
    await yt.locator('youtubeiq-panel').screenshot({ path: join(here, 'panel-overview-all.png') });
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://www.youtube.com' });
    if (await yt.locator('youtubeiq-panel button[aria-label="Copy video tags"]').count()) {
      await yt.locator('youtubeiq-panel button[aria-label="Copy video tags"]').click();
      const [file] = await Promise.all([yt.waitForEvent('download', { timeout: 10_000 }), yt.locator('youtubeiq-panel button[aria-label="Save video tags as a CSV file"]').click()]);
      console.log('copied', (await yt.evaluate(() => navigator.clipboard.readText())).slice(0, 60), '| file', file.suggestedFilename());
    }
    await press('Performance');
    for (const [name, width, height] of [['panel-1000', 1000, 800], ['panel-narrow', 760, 900]] as const) {
      await yt.setViewportSize({ width, height });
      await yt.waitForTimeout(1500);
      await yt.locator('youtubeiq-panel').scrollIntoViewIfNeeded();
      await look(name);
    }
    await yt.setViewportSize({ width: 1440, height: 900 });
    await yt.evaluate(() => { scrollTo(0, 0); document.documentElement.setAttribute('dark', ''); });
    await look('panel-dark');
    await yt.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await yt.keyboard.press('t');
    await yt.waitForTimeout(1500);
    await yt.locator('youtubeiq-panel').scrollIntoViewIfNeeded();
    await look('panel-theater');
    await yt.keyboard.press('t');

    // The same video as one of a channel I track, with made-up counts.
    const id = new URL(yt.url()).searchParams.get('v')!, now = Date.now(), at = (ms: number) => new Date(now - ms).toISOString(), HOUR = 3_600_000, channel = 'UC' + 'x'.repeat(22);
    if (!real) {
      const { store } = h.app, mine = (await store.get<{ id: string }>('SELECT channel_id AS id FROM accounts LIMIT 1'))?.id ?? (await h.get('/api/channels')).body.channels.find((c: { isMine: boolean }) => c.isMine)?.id;
      await store.run("INSERT INTO channels (id, title, handle, uploads_playlist, added_at, stats_at, subscribers, views, video_count) VALUES ($1, 'Made up', '@madeup', 'UU', $2, $2, 4210, 90000, 9)", [channel, at(0)]);
      await store.run('INSERT INTO competitors (channel_id, rival_id, added_at) VALUES ($1, $2, $3)', [mine, channel, at(0)]);
      for (let v = 0; v < 8; v++) {
        const its = v ? 'madeupvid0' + v : id, born = (10 * 24 + v * 20) * HOUR;
        await store.run('INSERT INTO videos (id, channel_id, title, published_at, duration_sec, is_short, tags, first_seen_at) VALUES ($1, $2, $3, $4, 600, 0, $5, $4)', [its, channel, 'Made up', at(born), '[]']);
        for (let age = 1; age * HOUR < born; age += 3) await store.run('INSERT INTO video_snapshots (video_id, taken_at, views, likes, comments) VALUES ($1, $2, $3, 300, 20)', [its, at(born - age * HOUR), Math.round((v ? 900 + v * 40 : 2600) * age ** 0.6)]);
      }
    }
    if (!real) {
      // Pictures of one colour each, drawn in the page; the last title change is too new to judge.
      const drawn: string[] = await yt.evaluate(() => ['#b33', '#3a3', '#33b'].map((colour) => { const c = Object.assign(document.createElement('canvas'), { width: 320, height: 180 }), pen = c.getContext('2d')!; pen.fillStyle = colour; pen.fillRect(0, 0, 320, 180); return c.toDataURL('image/jpeg'); }));
      for (const [kind, days, value] of [['title', 9, 'The first title'], ['title', 5, 'A second and much longer title: 5 cats that would do anything for one more fish'], ['title', 0.2, 'Third title'], ...drawn.map((it, i) => ['thumbnail', 9 - 3 * i, it] as const)] as const) await h.app.store.run('INSERT INTO video_looks (video_id, kind, seen_at, value) VALUES ($1, $2, $3, $4)', [id, kind, at(days * 24 * HOUR), value]);
    }
    await yt.goBack(); // to the results, and from there to the next video, without loading the page again
    await yt.waitForTimeout(3000);
    console.log('on the results', JSON.stringify(await panel()));
    await yt.locator('ytd-video-renderer:visible a#video-title').nth(1).click();
    await yt.waitForTimeout(300);
    console.log('right after moving on', JSON.stringify(await panel()));
    await look('panel-next', 12_000);
    await yt.goto('https://www.youtube.com/watch?v=' + id, { waitUntil: 'domcontentloaded' });
    await look('panel-tracked', 14_000);
    if (await yt.locator('youtubeiq-panel .gallery').count()) {
      await press('All 4 changes');
      await yt.locator('youtubeiq-panel button[aria-label="Older thumbnail"]').click();
      const [file] = await Promise.all([yt.waitForEvent('download', { timeout: 10_000 }), yt.locator('youtubeiq-panel .gallery a').click()]);
      console.log('thumbnail', file.suggestedFilename(), 'still on', yt.url(), 'pictures that show', await yt.evaluate(() => [...document.querySelector('youtubeiq-panel')!.shadowRoot!.querySelectorAll('img')].map((i) => i.naturalWidth)));
      await yt.locator('youtubeiq-panel').screenshot({ path: join(here, 'panel-changes.png') });
    }
    await fold('Close');
    await look('panel-closed', 500);
    await yt.reload({ waitUntil: 'domcontentloaded' });
    await look('panel-still-closed', 14_000);
    await fold('Open');
    await look('panel-open-again', 3000);

    // When it comes, against when the video plays: at the first look 8 seconds of patience are not over yet.
    await yt.goto('https://www.youtube.com/watch?v=' + id + '&t=1s', { waitUntil: 'domcontentloaded' });
    for (let i = 0; i < 24; i++) {
      await yt.waitForTimeout(500);
      const { panels, plays } = await panel();
      if (i === 4 && !plays) await yt.locator('#movie_player .ytp-play-button').click({ timeout: 2000 }).catch(() => console.log('it can not be played here'));
      if (panels || i === 23) { console.log(`after ${(i + 1) / 2} s: panel ${panels}, plays ${plays}`); break; }
    }
    const chip = yt.locator('youtubeiq-panel button:text-is("Work it out")');
    if (await chip.count()) {
      await chip.hover();
      await look('panel-tip', 700);
      await chip.click();
      await look('panel-score', 5000);
    }
  }

  /** The companion in every shape of the page, a click for the score, a chip, and the next search. */
  async function trySearch() {
    const state = () => yt.evaluate(() => {
      const all = [...document.querySelectorAll('youtubeiq-companion')], host = all[0], box = host?.shadowRoot!.querySelector('section')?.getBoundingClientRect(), first = [...document.querySelectorAll('ytd-search ytd-video-renderer')].find((e) => !e.closest('[hidden]'))?.getBoundingClientRect();
      return { companions: all.length, at: box && [box.x, box.y, box.width, box.height].map(Math.round), result: first && [first.x, first.width].map(Math.round), wide: document.documentElement.scrollWidth - innerWidth, chips: document.querySelectorAll('youtubeiq-tags').length, text: (host?.shadowRoot!.querySelector('section') as HTMLElement | null)?.innerText.replace(/\s+/g, ' ').slice(0, 420) };
    });
    const look = async (name: string, wait = 1500) => {
      await yt.waitForTimeout(wait);
      await yt.screenshot({ path: join(here, name + '.png'), timeout: 60_000 }).catch(() => console.log('no picture of', name));
      console.log(name, JSON.stringify(await state()), 'units', await units());
    };
    await search();
    await look('companion', 6000);
    await yt.locator('youtubeiq-companion button:text-is("Work it out")').click();
    await look('companion-score', 4000);
    await yt.locator('youtubeiq-companion section').screenshot({ path: join(here, 'companion-all.png') });
    await yt.locator('youtubeiq-tags button').first().click();
    await look('tags', 500);
    for (const width of [1100, 900, 700]) {
      await yt.setViewportSize({ width, height: 900 });
      await look('companion-' + width);
    }
    await yt.setViewportSize({ width: 1440, height: 900 });
    await yt.evaluate(() => document.documentElement.setAttribute('dark', ''));
    await look('companion-dark');
    await yt.evaluate(async () => { for (let i = 0; i < 6; i++) { scrollBy(0, 1500); await new Promise((r) => setTimeout(r, 500)); } });
    await look('companion-scrolled', 3000);
    await yt.evaluate(() => scrollTo(0, 0));
    const box = yt.locator('ytd-masthead input[name="search_query"]');
    await box.fill('paper planes');
    await yt.locator('ytd-masthead .ytSearchboxComponentSearchButton').click(); // Enter can pick a suggestion
    await yt.waitForTimeout(400);
    console.log('right after the next search', JSON.stringify(await state()));
    await look('companion-next', 7000);
    await yt.locator('ytd-search ytd-video-renderer:visible a#video-title').first().click();
    await look('companion-gone', 3000);
    await yt.goBack();
    await look('companion-back', 5000);
  }

  /** The bar on a channel, its Shorts, the search and a long playlist: a preset, sorting, loading more, and everything back. */
  async function tryFilters() {
    const visit = async (tab: any, name: string, path: string, act: (press: (text: string) => Promise<void>, look: (name: string, wait?: number) => Promise<void>) => Promise<void>) => {
      const look = async (as: string, wait = 1500) => {
        await tab.waitForTimeout(wait);
        await tab.screenshot({ path: join(here, `${as}.png`), timeout: 60_000 }).catch(() => console.log('no picture of', as));
        console.log(as, JSON.stringify(await tab.evaluate(() => {
          const bars = [...document.querySelectorAll('youtubeiq-filters')].filter((e) => !e.closest('[hidden]')), box = bars[0]?.getBoundingClientRect(), cards = [...document.querySelectorAll('yt-lockup-view-model, ytd-video-renderer, ytm-shorts-lockup-view-model')].filter((e) => !e.closest('[hidden]'));
          return { bars: bars.length, at: box && [box.x, box.y, box.width, box.height].map(Math.round), cards: cards.length, seen: cards.filter((c) => c.checkVisibility()).length, ends: document.querySelectorAll('ytd-continuation-item-renderer').length, wide: document.documentElement.scrollWidth - innerWidth, status: bars[0]?.shadowRoot!.querySelector('[role=status]')!.textContent };
        })), 'units', await units());
      };
      await tab.goto('https://www.youtube.com' + path, { waitUntil: 'domcontentloaded' });
      await tab.getByRole('button', { name: /^Reject/ }).first().click({ timeout: 4_000 }).catch(() => {});
      await tab.waitForSelector('youtubeiq-filters', { timeout: 20_000 }).catch(() => console.log(name, 'has no bar'));
      await look(name, 1000);
      await act((text) => tab.locator(`youtubeiq-filters button:text-is("${text}")`).click(), look);
    };
    const pick = (tab: any, label: string, value: string) => tab.locator(`youtubeiq-filters select[aria-label="${label}"]`).selectOption(value);
    const tabs = [yt, await ctx.newPage(), await ctx.newPage(), await ctx.newPage()];
    await Promise.all([
      visit(tabs[0], 'channel', '/@MrBeast/videos', async (press, look) => {
        await press('Outliers 2x+');
        await look('channel-outliers', 14_000);
        await press('Reset');
        await press('Filters');
        await look('channel-form', 800);
        await tabs[0].evaluate(() => document.documentElement.setAttribute('dark', ''));
        await tabs[0].setViewportSize({ width: 760, height: 900 });
        await look('channel-narrow');
      }),
      visit(tabs[1], 'shorts', '/@MrBeast/shorts', async (press, look) => {
        await press('Top hits');
        await look('shorts-hits', 6000);
        await press('Load more');
        await look('shorts-more', 7000);
      }),
      visit(tabs[2], 'results', '/results?search_query=funny+cats', async (press, look) => {
        await pick(tabs[2], 'Sort by', 'views');
        await look('results-sorted', 5000);
        await press('Small channels');
        await look('results-small', 10_000);
        await press('Reset');
        await tabs[2].locator('youtubeiq-filters input[role=switch]').click();
        await look('results-no-shorts');
        // As if I had opened the first two and seen YouTube's label there.
        const ids = await tabs[2].evaluate(() => [...document.querySelectorAll('ytd-search ytd-video-renderer a#video-title')].slice(0, 2).map((a) => new URL((a as HTMLAnchorElement).href).searchParams.get('v')));
        await ctx.serviceWorkers()[0].evaluate((seen: unknown) => chrome.storage.local.set({ 'ai-seen': seen }), ids);
        await tabs[2].reload({ waitUntil: 'domcontentloaded' });
        await tabs[2].waitForSelector('youtubeiq-filters', { timeout: 20_000 });
        await pick(tabs[2], 'Videos made with AI', 'blur');
        await look('results-blurred', 3000);
      }),
      visit(tabs[3], 'playlist', '/playlist?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI', async (press, look) => {
        await pick(tabs[3], 'Sort by', 'newest');
        await look('playlist-sorted', 5000);
        await press('Load more');
        await look('playlist-more', 7000);
        const [file] = await Promise.all([tabs[3].waitForEvent('download', { timeout: 15_000 }), press('CSV')]);
        console.log('file', file.suggestedFilename());
        await tabs[3].goto('https://www.youtube.com/watch?v=snfPJTAd3Lg', { waitUntil: 'domcontentloaded' }); // a video with YouTube's label
        await tabs[3].waitForTimeout(12_000);
        console.log('labelled', JSON.stringify(await ctx.serviceWorkers()[0].evaluate(() => chrome.storage.local.get('ai-seen'))));
      }),
    ]);
  }

  /** The line on a channel's tabs, its window, the next channel, and the card at a name. */
  async function tryChannel() {
    const press = (name: string) => yt.locator(`youtubeiq-channel-window button:text-is("${name}")`).click();
    await yt.goto('https://www.youtube.com/@MrBeast/videos', { waitUntil: 'domcontentloaded' });
    await yt.getByRole('button', { name: /^Reject/ }).first().click({ timeout: 4_000 }).catch(() => {});
    await yt.waitForSelector('youtubeiq-channel', { timeout: 20_000 }).catch(() => console.log('no line'));
    await lookAt('channel', 3000);
    await yt.locator('youtubeiq-channel button:text-is("Channel stats")').click();
    await lookAt('window');
    for (const tab of ['Best videos', 'Keywords', 'Similar', 'Export']) { await press(tab); await lookAt('window-' + tab.split(' ')[0].toLowerCase()); }
    await yt.locator('youtubeiq-channel-window button.go').click();
    await lookAt('window-reading', 8000);
    const [file] = await Promise.all([yt.waitForEvent('download', { timeout: 10_000 }), yt.locator('youtubeiq-channel-window button[data-key=export]').click()]);
    console.log('file', file.suggestedFilename(), readFileSync(await file.path(), 'utf8').split('\r\n').length - 2, 'videos');
    await yt.keyboard.press('Escape');
    await lookAt('closed', 500);
    await yt.locator('ytd-browse:not([hidden]) yt-tab-shape').first().click(); // its home
    await lookAt('channel-home', 4000);
    await yt.setViewportSize({ width: 760, height: 900 });
    await lookAt('channel-narrow');
    await yt.locator('youtubeiq-channel button:text-is("Channel stats")').click();
    await lookAt('window-narrow');
    await yt.keyboard.press('Escape');
    await yt.setViewportSize({ width: 1440, height: 900 });
    // A channel I track, with made-up counts.
    const id = (await (await globalThis.fetch(h.url + '/api/channels/lookup?input=@MrBeast')).json()).channel?.id, { store } = h.app, DAY = 86_400_000;
    if (id) {
      await h.send('POST', '/api/channels', { input: id });
      for (let i = 1; i < 25; i++) await store.run('INSERT INTO channel_snapshots (channel_id, day, taken_at, subscribers, views, video_count) VALUES ($1, $2, $2, $3, $4, 900) ON CONFLICT DO NOTHING', [id, new Date(Date.now() - i * DAY).toISOString().slice(0, 10), 400_000_000 - i * 100_000, Math.round(150e9 - i * (2e8 + 3e7 * Math.sin(i)))]);
      await yt.evaluate(() => document.documentElement.setAttribute('dark', ''));
      await yt.reload({ waitUntil: 'domcontentloaded' });
      await yt.waitForSelector('youtubeiq-channel', { timeout: 20_000 });
      await lookAt('tracked', 3000);
      await yt.locator('youtubeiq-channel button:text-is("Channel stats")').click();
      await lookAt('window-tracked');
    }
  }

  /** The card at a channel's name in search results and next to a video, and from there to its page. */
  async function tryCard() {
    await yt.goto('https://www.youtube.com/results?search_query=funny+cats', { waitUntil: 'domcontentloaded' });
    await yt.waitForTimeout(4000);
    await yt.locator('ytd-video-renderer #channel-info ytd-channel-name a[href^="/@"]:visible').first().hover({ timeout: 5000 });
    await lookAt('card', 2500);
    await yt.locator('ytd-video-renderer #channel-info ytd-channel-name a[href^="/@"]:visible').first().click(); // to the channel, without loading the page again
    await lookAt('channel-next', 7000);
    await yt.locator('ytd-browse:not([hidden]) yt-lockup-view-model a.ytLockupMetadataViewModelTitle').first().click({ timeout: 8000 }).catch(() => console.log('no video to open'));
    await yt.waitForTimeout(6000);
    await yt.mouse.move(5, 5);
    await yt.locator('ytd-video-owner-renderer ytd-channel-name a').first().hover({ timeout: 5000 }).catch(() => console.log('no owner'));
    await lookAt('card-watch', 2500);
  }

  /** The bar at the top with made-up counts, its charts and menu, our window over YouTube, and the links on the left. */
  async function tryToolbar() {
    const { store } = h.app, now = Date.now(), at = (ms: number) => new Date(now - ms).toISOString(), MIN = 60_000, mine = (await h.get('/api/me')).body.channel.id;
    await store.run("INSERT INTO channels (id, title, handle, uploads_playlist, added_at, stats_at, subscribers, views, video_count) VALUES ($1, 'Made up', '@madeup', 'UU', $2, $2, 1234, 90000, 9) ON CONFLICT DO NOTHING", [mine, at(0)]);
    await store.run("INSERT INTO videos (id, channel_id, title, published_at, duration_sec, is_short, tags, first_seen_at) VALUES ('madeupvid01', $1, 'Made up cats: 5 that kill time', $2, 600, 0, '[]', $2)", [mine, at(20 * 1440 * MIN)]);
    for (let i = 7 * 96 + 8; i >= 0; i--) await store.run('INSERT INTO live_checks (channel_id, taken_at, previous_at, day, units, counts, gained, found, subscribers, subscribers_asked) VALUES ($1, $2, $3, $4, 1, $5, $6, $5, $7, 1)', [mine, at(i * 15 * MIN), at((i + 1) * 15 * MIN), at(i * 15 * MIN).slice(0, 10), '{}', JSON.stringify({ madeupvid01: 20 + (i % 9) * 4 }), 1_234]);
    for (let i = 0; i < 3; i++) await store.run("INSERT INTO feed_cards (event, kind, made_at, data, channel_id) VALUES ($1, 'milestone', $2, $3, $4)", ['milestone:m' + i, at((i + 1) * 60 * MIN), JSON.stringify({ channel: 'Made up', metric: 'subscribers', at: 1_000 + i, on: '2027-01-01' }), mine]);
    const look = async (name: string, wait = 700) => {
      await yt.waitForTimeout(wait);
      await yt.screenshot({ path: join(here, name + '.png'), timeout: 60_000 }).catch(() => console.log('no picture of', name));
      console.log(name, JSON.stringify(await yt.evaluate(() => {
        const host = document.querySelector('youtubeiq-toolbar'), box = (e?: Element | null) => { const r = e?.getBoundingClientRect(); return r && [r.x, r.y, r.width, r.height].map(Math.round); }, left = document.querySelector('youtubeiq-guide');
        return { bar: box(host), search: box(document.querySelector('ytd-masthead #center')), end: box(document.querySelector('ytd-masthead #end')), pop: box(host?.shadowRoot!.querySelector('.pop.open')), text: (host?.shadowRoot!.querySelector('.bar') as HTMLElement | null)?.innerText.replace(/\s+/g, ' '), open: (host?.shadowRoot!.querySelector('.pop.open') as HTMLElement | null)?.innerText.replace(/\s+/g, ' ').slice(0, 300), left: box(left), links: left && [...left.shadowRoot!.querySelectorAll('a')].map((a) => a.textContent), create: [...document.querySelectorAll('youtubeiq-create')].map(box), wide: document.documentElement.scrollWidth - innerWidth };
      })));
    };
    if (process.argv[4] === 'menus') return menus();
    await yt.goto('https://www.youtube.com/', { waitUntil: 'domcontentloaded' });
    await yt.getByRole('button', { name: /^Reject/ }).first().click({ timeout: 3_000 }).catch(() => {});
    await yt.waitForSelector('youtubeiq-toolbar', { timeout: 15_000 });
    await look('toolbar', 2500);
    await yt.locator('youtubeiq-toolbar [data-key=views48h]').hover();
    await look('chart');
    await yt.locator('youtubeiq-toolbar .pop svg').hover();
    await look('chart-point');
    await yt.mouse.move(700, 600);
    await look('chart-left');
    await yt.locator('youtubeiq-toolbar [data-key=menu]').click();
    await look('menu');
    const [win] = await Promise.all([ctx.waitForEvent('page', { timeout: 10_000 }), yt.locator('youtubeiq-toolbar [data-key=feed]').click()]);
    await win.waitForSelector('.feed-cards li', { timeout: 10_000 }).catch(() => console.log('no cards in the window'));
    await win.screenshot({ path: join(here, 'window.png') });
    console.log('window', win.url(), JSON.stringify(await ctx.serviceWorkers()[0].evaluate(async () => (await chrome.windows.getAll()).map((w) => [w.type, w.left, w.top, w.width, w.height]))));
    await yt.locator('youtubeiq-guide a').nth(1).click();
    await win.waitForURL(/keywords/, { timeout: 5_000 });
    console.log('the same window', win.url(), ctx.pages().length, 'pages');
    await win.locator('h1').click();
    await Promise.all([win.waitForEvent('close', { timeout: 5_000 }), win.keyboard.press('Escape').catch(() => {})]);
    console.log('Escape closed it:', win.isClosed(), ctx.pages().length, 'pages');
    await yt.bringToFront();
    await yt.evaluate(() => dispatchEvent(new Event('focus')));
    await look('seen', 1500);
    await yt.evaluate(() => document.documentElement.setAttribute('dark', ''));
    for (const width of [1250, 1100, 760]) { await yt.setViewportSize({ width, height: 800 }); await look('toolbar-' + width); }

    /** The menus YouTube builds only on a click. */
    async function menus() {
      await yt.goto('https://www.youtube.com/watch?v=jNQXAC9IVRw', { waitUntil: 'domcontentloaded' });
      await yt.waitForSelector('youtubeiq-toolbar', { timeout: 15_000 });
      await yt.waitForTimeout(3000);
      await yt.locator('ytd-masthead #guide-button').click();
      await look('watch-guide', 2000);
      // Signed out there is no Create button: YouTube's own code builds the menu from a button that is there, and then another menu in the same box.
      await yt.goto('https://www.youtube.com/', { waitUntil: 'domcontentloaded' });
      await yt.waitForSelector('youtubeiq-toolbar', { timeout: 15_000 });
      await yt.waitForTimeout(2000);
      for (const [name, style] of [['create', 'CREATION'], ['other-menu', 'ACCOUNT']]) {
        await yt.evaluate((its: string) => {
          const by = document.querySelector('ytd-masthead ytd-topbar-menu-button-renderer') as HTMLElement & { data: object }, item = (text: string) => ({ compactLinkRenderer: { title: { simpleText: text }, icon: { iconType: 'UPLOAD' }, navigationEndpoint: { urlEndpoint: { url: '/upload' } } } });
          by.data = { ...by.data, menuRequest: undefined, menuRenderer: { multiPageMenuRenderer: { style: 'MULTI_PAGE_MENU_STYLE_TYPE_' + its, sections: [{ multiPageMenuSectionRenderer: { items: [item('Upload video'), item('Go live')] } }] } } };
        }, style);
        await yt.waitForTimeout(300);
        await yt.locator('ytd-masthead ytd-topbar-menu-button-renderer button').click();
        await look(name, 1500);
        await yt.keyboard.press('Escape');
        await yt.waitForTimeout(300);
      }
    }
  }

  async function tryBadges() {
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
  }
} catch (err) {
  console.log('FAILED', (err as Error).message);
  process.exitCode = 1;
}
await ctx.close();
await h.close();
rmSync(profile, { recursive: true, force: true });
