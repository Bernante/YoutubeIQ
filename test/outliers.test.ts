import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { startTestApp } from './harness.ts';
import { fakeChannel, fakeVideo, fakeYouTube, type FakeChannel, type FakeVideo } from './fake-youtube.ts';

const HOUR = 3_600_000;
const NOW = '2026-12-18T12:00:00Z';
const hoursBefore = (h: number) => new Date(Date.parse(NOW) - h * HOUR).toISOString();

/** Videos on `ch` with these view counts, newest first, a normal 2% like rate. */
function uploads(ch: FakeChannel, views: number[], extra: Partial<FakeVideo> = {}) {
  return views.map((v, i) => fakeVideo(ch, hoursBefore(24 * (i + 1)), { views: v, likes: Math.round(v * 0.02), ...extra }));
}

async function setup(channels: FakeChannel[], videos: FakeVideo[]) {
  const h = await startTestApp({ now: NOW, fixtures: fakeYouTube(channels, videos) });
  for (const c of channels) await h.send('POST', '/api/channels', { input: c.id });
  await h.app.jobs.run('hourly');
  return h;
}

const scores = async (h: Awaited<ReturnType<typeof setup>>, query = '') =>
  (await h.get('/api/outliers' + query)).body.videos.map((v: any) => [v.id, v.outlierScore]);

test('outlier score is views divided by the median of the channel\'s videos, highest first', async (t) => {
  const ch = fakeChannel(1, '@a');
  // Median of 1,000 2,000 3,000 4,000 10,000 = 3,000.
  const vids = uploads(ch, [1_000, 10_000, 2_000, 4_000, 3_000]);
  const h = await setup([ch], vids);
  t.after(h.close);
  assert.deepEqual(await scores(h), [
    [vids[1].id, 3.33], [vids[3].id, 1.33], [vids[4].id, 1], [vids[2].id, 0.67], [vids[0].id, 0.33],
  ]);
});

test('minScore keeps only videos scored at least that high; unscored videos drop out', async (t) => {
  const ch = fakeChannel(1, '@a');
  const vids = uploads(ch, [1_000, 10_000, 2_000, 4_000, 3_000]); // scores 0.33 3.33 0.67 1.33 1
  const h = await setup([ch], vids);
  t.after(h.close);
  assert.deepEqual(await scores(h, '?minScore=1'), [[vids[1].id, 3.33], [vids[3].id, 1.33], [vids[4].id, 1]]);
});

test('Shorts are scored only against the channel\'s Shorts, videos only against videos', async (t) => {
  const ch = fakeChannel(1, '@a');
  const longs = uploads(ch, [1_000, 1_000, 1_000, 1_000, 5_000]); // median 1,000
  const shorts = uploads(ch, [50_000, 50_000, 50_000, 50_000, 100_000], { durationSec: 45 }); // median 50,000
  const h = await setup([ch], [...longs, ...shorts]);
  t.after(h.close);
  const byId = new Map(await scores(h));
  assert.equal(byId.get(longs[4].id), 5);
  assert.equal(byId.get(shorts[4].id), 2);
});

test('no score when the channel has fewer than 5 videos of that kind', async (t) => {
  const ch = fakeChannel(1, '@a');
  const longs = uploads(ch, [1_000, 2_000, 3_000, 4_000, 5_000]);
  const shorts = uploads(ch, [100, 200, 300, 400_000], { durationSec: 30 });
  const h = await setup([ch], [...longs, ...shorts]);
  t.after(h.close);
  const byId = new Map(await scores(h));
  assert.deepEqual(shorts.map((v) => byId.get(v.id)), [null, null, null, null]);
  assert.equal(byId.get(longs[4].id), 1.67); // 5,000 / 3,000
  // Unscored videos come after every scored one.
  assert.deepEqual((await scores(h)).slice(-4).map(([, s]: any) => s), [null, null, null, null]);
});

test('the median uses only the channel\'s last 30 videos of that kind', async (t) => {
  const ch = fakeChannel(1, '@a');
  // Last 30: 16 at 1,000 + 14 at 100,000, median 1,000. All 50 would give a median of 100,000.
  const vids = uploads(ch, [...Array(16).fill(1_000), ...Array(34).fill(100_000)]);
  const h = await setup([ch], vids);
  t.after(h.close);
  const byId = new Map(await scores(h));
  assert.equal(byId.get(vids[49].id), 100);
  assert.equal(byId.get(vids[0].id), 1);
});

test('likely ads (very few likes per view, or #...Partner / #ad tags) are flagged and left out of scores', async (t) => {
  const ch = fakeChannel(1, '@a');
  const normal = uploads(ch, [1_000, 1_000, 1_000, 1_000, 3_000]); // median 1,000 without the ads
  const ads = [
    fakeVideo(ch, hoursBefore(1), { views: 1_430_000, likes: 3_000 }), // 0.21% likes per view: paid views
    fakeVideo(ch, hoursBefore(2), { views: 50_000, likes: 1_000, title: 'Gemini for business is agentic #GoogleCloudPartner' }),
    fakeVideo(ch, hoursBefore(3), { views: 50_000, likes: 1_000, tags: ['openai', 'ChatGPT_Partner'] }),
    fakeVideo(ch, hoursBefore(4), { views: 50_000, likes: 1_000, description: 'Try it free.\n#ad #ai' }),
    fakeVideo(ch, hoursBefore(5), { views: 50_000, likes: 1_000, title: 'My new setup #sponsored' }),
  ];
  const h = await setup([ch], [...normal, ...ads]);
  t.after(h.close);
  const { body } = await h.get('/api/outliers');
  const byId = new Map(body.videos.map((v: any) => [v.id, v]));
  assert.deepEqual(ads.map((v) => [(byId.get(v.id) as any).likelyAd, (byId.get(v.id) as any).outlierScore]), Array(5).fill([true, null]));
  // With the ads in the median it would be 3,000 and this would score 1x.
  assert.deepEqual([(byId.get(normal[4].id) as any).likelyAd, (byId.get(normal[4].id) as any).outlierScore], [false, 3]);
  // The flag shows on the top-videos list and the video page too.
  assert.equal((await h.get('/api/videos')).body.videos.find((v: any) => v.id === ads[0].id).likelyAd, true);
  assert.equal((await h.get(`/api/videos/${ads[1].id}`)).body.likelyAd, true);
});

test('small videos, hidden likes and look-alike hashtags are not flagged as ads', async (t) => {
  const ch = fakeChannel(1, '@a');
  const vids = [
    fakeVideo(ch, hoursBefore(1), { views: 5_000, likes: 5 }), // too few views to judge the like rate
    fakeVideo(ch, hoursBefore(2), { views: 500_000, likes: null }), // likes hidden
    fakeVideo(ch, hoursBefore(3), { views: 20_000, likes: 400, title: 'Coding #adventure #partnership', tags: ['ad agency', 'partner program'] }),
  ];
  const h = await setup([ch], vids);
  t.after(h.close);
  const { body } = await h.get('/api/outliers');
  assert.deepEqual(body.videos.map((v: any) => v.likelyAd), [false, false, false]);
});

test('filters: minimum VPH, channel subscribers, publish dates, length and Shorts vs videos', async (t) => {
  const small = fakeChannel(1, '@small'); // 1,000 subscribers
  const big = fakeChannel(50, '@big'); // 50,000 subscribers
  const slow = fakeVideo(small, hoursBefore(100), { views: 1_000, likes: 20, durationSec: 600 }); // 10 VPH, Dec 14
  const fast = fakeVideo(small, hoursBefore(2), { views: 4_000, likes: 80, durationSec: 1_500 }); // 2,000 VPH, Dec 18
  const short = fakeVideo(big, hoursBefore(30), { views: 3_000, likes: 60, durationSec: 40 }); // 100 VPH, Dec 17
  const h = await setup([small, big], [slow, fast, short]);
  t.after(h.close);
  const ids = async (q: string) => (await h.get('/api/outliers' + q)).body.videos.map((v: any) => v.id).sort();
  const sorted = (...vs: FakeVideo[]) => vs.map((v) => v.id).sort();
  assert.deepEqual(await ids(''), sorted(slow, fast, short));
  assert.deepEqual(await ids('?minVph=100'), sorted(fast, short));
  assert.deepEqual(await ids('?minSubs=10000'), sorted(short));
  assert.deepEqual(await ids('?maxSubs=10000'), sorted(slow, fast));
  assert.deepEqual(await ids('?from=2026-12-17'), sorted(fast, short));
  assert.deepEqual(await ids('?to=2026-12-17'), sorted(slow, short)); // the whole "to" day counts
  assert.deepEqual(await ids('?minSec=300&maxSec=1200'), sorted(slow));
  assert.deepEqual(await ids('?kind=short'), sorted(short));
  assert.deepEqual(await ids('?kind=video'), sorted(slow, fast));
  assert.deepEqual(await ids('?kind=video&minVph=100'), sorted(fast));
  assert.deepEqual(await ids('?minViews=3000'), sorted(fast, short));
  for (const bad of ['?minViews=x', '?minScore=-1', '?minVph=abc', '?minVph=%20', '?kind=live', '?from=yesterday', '?from=2026-02-31', '?minSubs=-5']) {
    assert.equal((await h.get('/api/outliers' + bad)).status, 400, bad);
  }
});

test('the outliers list says when its data was last checked', async (t) => {
  const ch = fakeChannel(1, '@a');
  const h = await setup([ch], [fakeVideo(ch, hoursBefore(3), { views: 100 })]);
  t.after(h.close);
  assert.equal((await h.get('/api/outliers')).body.updatedAt, new Date(NOW).toISOString());
  await h.send('DELETE', `/api/channels/${ch.id}`);
  assert.deepEqual((await h.get('/api/outliers')).body, { videos: [], updatedAt: null });
});

test('a database from before likely-ad flags gets them for the videos it already holds', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'youtubeiq-'));
  const dbPath = join(dir, 'old.db');
  const old = new DatabaseSync(dbPath); // the layout tickets 01-04 created
  old.exec(`
    CREATE TABLE channels (id TEXT PRIMARY KEY, title TEXT NOT NULL, handle TEXT NOT NULL, thumbnail TEXT, uploads_playlist TEXT NOT NULL,
      subscribers INTEGER, views INTEGER NOT NULL, video_count INTEGER NOT NULL, added_at TEXT NOT NULL, stats_at TEXT NOT NULL);
    CREATE TABLE videos (id TEXT PRIMARY KEY, channel_id TEXT NOT NULL REFERENCES channels (id) ON DELETE CASCADE, title TEXT NOT NULL,
      published_at TEXT NOT NULL, duration_sec INTEGER NOT NULL, is_short INTEGER NOT NULL, tags TEXT NOT NULL, thumbnail TEXT,
      first_seen_at TEXT NOT NULL);
    CREATE TABLE video_snapshots (video_id TEXT NOT NULL REFERENCES videos (id) ON DELETE CASCADE, taken_at TEXT NOT NULL,
      views INTEGER NOT NULL, likes INTEGER, comments INTEGER, PRIMARY KEY (video_id, taken_at));
    INSERT INTO channels VALUES ('UCold', 'Old', '@old', NULL, 'UUold', 1000, 1, 3, '${NOW}', '${NOW}');
    INSERT INTO videos VALUES ('paid', 'UCold', 'Big trend #ManychatPartner', '${NOW}', 40, 1, '[]', NULL, '${NOW}'),
                              ('tagged', 'UCold', 'Plain title', '${NOW}', 40, 1, '["ChatGPT_Partner"]', NULL, '${NOW}'),
                              ('plain', 'UCold', 'Plain title', '${NOW}', 40, 1, '["claude"]', NULL, '${NOW}');
    INSERT INTO video_snapshots VALUES ('paid', '${NOW}', 100, 5, 0), ('tagged', '${NOW}', 100, 5, 0), ('plain', '${NOW}', 100, 5, 0);`);
  old.close();
  const h = await startTestApp({ now: NOW, dbPath });
  t.after(async () => { await h.close(); rmSync(dir, { recursive: true, force: true }); }); // Windows can't delete an open DB
  const flags = Object.fromEntries((await h.get('/api/outliers')).body.videos.map((v: any) => [v.id, v.likelyAd]));
  assert.deepEqual(flags, { paid: true, tagged: true, plain: false });
});
