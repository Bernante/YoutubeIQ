import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findSettings, onSettings, readAiMode, readSettings, saveAiMode, saveSetting, SETTINGS, type AiMode } from '../src/settings.ts';
import { fakeStorage } from './fake-chrome.ts';

const FILTERS = { filters: true, 'filters-home': true, 'filters-search': true, 'filters-subscriptions': true, 'filters-channel': true, 'filters-playlist': true, 'hide-shorts': false };
const ON_TOP = { 'toolbar-stats': true, 'toolbar-menu': true, 'guide-feed': false, 'guide-ideas': true, 'guide-keywords': true, 'guide-competitors': true, 'guide-most-viewed': false, 'guide-audit': false, 'guide-coach': false, 'create-menu': true };
const CHANNEL = Object.fromEntries(['channel', 'stat-views', 'stat-gained', 'stat-subscribers', 'stat-videos', 'stat-length', 'stat-frequency', 'stat-country', 'stat-earnings', 'channel-card'].map((id) => [id, true]));

test('a switch is saved in the storage Chrome syncs, and tells everybody who listens', async () => {
  const store = fakeStorage('sync');
  let told = 0;
  const stop = onSettings(() => { told++; }, store);
  assert.deepEqual(await readSettings(store), { ...ON_TOP, badges: true, 'badge-vph': true, 'badge-outlier': true, 'badge-subscribers': true, 'badge-date': true, companion: true, 'search-score': true, 'search-stats': true, 'search-channels': true, 'search-related': true, 'search-tags': true, ...FILTERS, ...CHANNEL, panel: true, notice: true, 'youtube-links': true, 'site-links': true });
  await saveSetting('site-links', false, store);
  assert.deepEqual(await readSettings(store), { ...ON_TOP, badges: true, 'badge-vph': true, 'badge-outlier': true, 'badge-subscribers': true, 'badge-date': true, companion: true, 'search-score': true, 'search-stats': true, 'search-channels': true, 'search-related': true, 'search-tags': true, ...FILTERS, ...CHANNEL, panel: true, notice: true, 'youtube-links': true, 'site-links': false });
  assert.equal(told, 1);
  await store.area.set({ other: 1 });
  assert.equal(told, 1, 'only for settings');
  stop();
  await saveSetting('site-links', true, store);
  assert.equal(told, 1);
});

test('what is no yes or no counts as never touched', async () => {
  const store = fakeStorage('sync');
  await store.area.set({ 'on:notice': 'no', 'on:site-links': null, 'on:youtube-links': false });
  assert.deepEqual(await readSettings(store), { ...ON_TOP, badges: true, 'badge-vph': true, 'badge-outlier': true, 'badge-subscribers': true, 'badge-date': true, companion: true, 'search-score': true, 'search-stats': true, 'search-channels': true, 'search-related': true, 'search-tags': true, ...FILTERS, ...CHANNEL, panel: true, notice: true, 'youtube-links': false, 'site-links': true });
});

test('the search finds settings by every word in their name, text or category', () => {
  const found = (typed: string) => findSettings(typed).flatMap(({ title, ids }) => ids.map((id) => `${title}: ${SETTINGS[id].label}`));
  assert.deepEqual(found(''), ['At the top of YouTube: Live numbers', 'At the top of YouTube: youtubeIQ menu', "Links in YouTube's menus: Feed on the left", "Links in YouTube's menus: Daily Ideas on the left", "Links in YouTube's menus: Keywords on the left", "Links in YouTube's menus: Competitors on the left", "Links in YouTube's menus: Most Viewed on the left", "Links in YouTube's menus: Channel Audit on the left", "Links in YouTube's menus: AI Coach on the left", "Links in YouTube's menus: Links under Create", 'Badges: Badges on videos', 'Badges: Views per hour', 'Badges: Outlier score', 'Badges: Subscribers', 'Badges: Date on Shorts', 'On search results: Search Companion', 'On search results: Keyword score', 'On search results: Search term statistics', 'On search results: Top channels', 'On search results: Related keywords', 'On search results: Keywords under results', 'Filters above videos: Filters', 'Filters above videos: On the home page', 'Filters above videos: On search', 'Filters above videos: On subscriptions', 'Filters above videos: On channel pages', 'Filters above videos: On playlists', 'Filters above videos: Hide Shorts', 'On channel pages: Channel numbers', 'On channel pages: Total views', 'On channel pages: Views gained', 'On channel pages: Subscribers of the channel', 'On channel pages: Number of videos', 'On channel pages: Average length', 'On channel pages: Upload frequency', 'On channel pages: Country', 'On channel pages: Earnings, a guess', 'On channel pages: Card at channel names', 'On YouTube: Panel next to a video', 'On YouTube: Notice at the top', 'In the popup: YouTube shortcuts', 'In the popup: youtubeIQ shortcuts']);
  assert.deepEqual(found('  Studio LINKS '), ['In the popup: YouTube shortcuts']);
  assert.deepEqual(found('popup'), ['In the popup: YouTube shortcuts', 'In the popup: youtubeIQ shortcuts']);
  assert.deepEqual(found('score'), ['Badges: Outlier score', 'On search results: Keyword score', 'On YouTube: Panel next to a video']);
  assert.deepEqual(found('transcript'), []);
});

test('what happens to videos made with AI is saved too; anything unknown counts as Show', async () => {
  const store = fakeStorage('sync');
  let told = 0;
  onSettings(() => { told++; }, store);
  assert.equal(await readAiMode(store), 'show');
  await saveAiMode('blur', store);
  assert.deepEqual([await readAiMode(store), told], ['blur', 1]);
  await saveAiMode('toString' as AiMode, store);
  assert.equal(await readAiMode(store), 'show');
});
