import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findSettings, onSettings, readSettings, saveSetting, SETTINGS } from '../src/settings.ts';
import { fakeStorage } from './fake-chrome.ts';

test('a switch is saved in the storage Chrome syncs, and tells everybody who listens', async () => {
  const store = fakeStorage('sync');
  let told = 0;
  const stop = onSettings(() => { told++; }, store);
  assert.deepEqual(await readSettings(store), { badges: true, 'badge-vph': true, 'badge-outlier': true, 'badge-subscribers': true, 'badge-date': true, companion: true, 'search-score': true, 'search-stats': true, 'search-channels': true, 'search-related': true, 'search-tags': true, panel: true, notice: true, 'youtube-links': true, 'site-links': true });
  await saveSetting('site-links', false, store);
  assert.deepEqual(await readSettings(store), { badges: true, 'badge-vph': true, 'badge-outlier': true, 'badge-subscribers': true, 'badge-date': true, companion: true, 'search-score': true, 'search-stats': true, 'search-channels': true, 'search-related': true, 'search-tags': true, panel: true, notice: true, 'youtube-links': true, 'site-links': false });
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
  assert.deepEqual(await readSettings(store), { badges: true, 'badge-vph': true, 'badge-outlier': true, 'badge-subscribers': true, 'badge-date': true, companion: true, 'search-score': true, 'search-stats': true, 'search-channels': true, 'search-related': true, 'search-tags': true, panel: true, notice: true, 'youtube-links': false, 'site-links': true });
});

test('the search finds settings by every word in their name, text or category', () => {
  const found = (typed: string) => findSettings(typed).flatMap(({ title, ids }) => ids.map((id) => `${title}: ${SETTINGS[id].label}`));
  assert.deepEqual(found(''), ['Badges: Badges on videos', 'Badges: Views per hour', 'Badges: Outlier score', 'Badges: Subscribers', 'Badges: Date on Shorts', 'On search results: Search Companion', 'On search results: Keyword score', 'On search results: Search term statistics', 'On search results: Top channels', 'On search results: Related keywords', 'On search results: Keywords under results', 'On YouTube: Panel next to a video', 'On YouTube: Notice at the top', 'In the popup: YouTube shortcuts', 'In the popup: youtubeIQ shortcuts']);
  assert.deepEqual(found('  Studio LINKS '), ['In the popup: YouTube shortcuts']);
  assert.deepEqual(found('popup'), ['In the popup: YouTube shortcuts', 'In the popup: youtubeIQ shortcuts']);
  assert.deepEqual(found('score'), ['Badges: Outlier score', 'On search results: Keyword score', 'On YouTube: Panel next to a video']);
  assert.deepEqual(found('transcript'), []);
});
