import { test } from 'node:test';
import http from 'node:http';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { createHourlyHandler, createVercelHandler } from '../server/vercel.ts';
import { fakeClock, fakeFetch, startPostgresServer, startTestApp, TEST_ENV } from './harness.ts';
import { AUTH_ENV } from './fake-google.ts';
import { fakeChannel, fakeVideo, fakeYouTube } from './fake-youtube.ts';

const MINUTE = 60_000, HOUR = 60 * MINUTE;
const NOW = '2026-12-18T12:00:00Z';
const hoursBefore = (h: number) => new Date(Date.parse(NOW) - h * HOUR).toISOString();

type Runs = { runs: { name: string; status: string }[] };
const texts = (telegram: unknown[]) => (telegram as { text: string }[]).map((m) => m.text);

/** An app following one channel with one fresh video. */
async function following() {
  const ch = fakeChannel(1, '@a');
  const video = fakeVideo(ch, hoursBefore(5));
  const h = await startTestApp({ now: NOW, fixtures: fakeYouTube([ch], [video]) });
  await h.send('POST', '/api/channels', { input: ch.id });
  const checks = async () => (await h.get(`/api/videos/${video.id}`)).body.snapshots.length as number;
  return { h, checks };
}

/** Vercel's functions on local ports, on one database: the page and API function, and the private hourly one. */
async function startFunctions(fetch = fakeFetch(fakeYouTube([])).fetch) {
  const pg = await startPostgresServer();
  const deps = { env: { ...TEST_ENV, ...AUTH_ENV, VERCEL_ENV: 'production', DATABASE_URL: pg.url }, now: fakeClock(NOW).now, fetch };
  const servers = [http.createServer(createVercelHandler(deps)), http.createServer(createHourlyHandler(deps))];
  const [site, hourly] = await Promise.all(servers.map(async (server) => {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }));
  return {
    pg, site, hourly,
    runs: async () => (await pg.db.query<{ status: string }>('SELECT status FROM job_runs ORDER BY id')).rows.map((r) => r.status),
    close: async () => { for (const s of servers) await new Promise((resolve) => s.close(resolve)); await pg.close(); },
  };
}

test("Vercel's scheduler starts the hourly job; the function answers with the result and gives its connection back", async (t) => {
  const f = await startFunctions();
  t.after(f.close);
  const res = await fetch(f.hourly, { method: 'POST' });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: 'ok', units: 3, detail: null }); // the 3 popular charts
  assert.deepEqual(await f.runs(), ['ok']);
  assert.equal(f.pg.stats().activeConnections, 0);
});

test('a failed hourly job shows as failed in the scheduler too', async (t) => {
  const f = await startFunctions(fakeFetch((url) => (url.hostname === 'api.telegram.org' ? undefined : Response.json({ error: { message: 'backendError' } }, { status: 500 }))).fetch);
  t.after(f.close);
  const res = await fetch(f.hourly, { method: 'POST' });
  assert.equal(res.status, 500);
  assert.equal((await res.json() as { status: string }).status, 'error');
});

test('nobody can start the hourly job from the internet: the request is refused and nothing runs', async (t) => {
  const f = await startFunctions();
  t.after(f.close);
  for (const method of ['GET', 'POST']) {
    const res = await fetch(f.site + '/api/hourly', { method, headers: { 'content-type': 'application/json' }, body: method === 'POST' ? '{}' : undefined });
    assert.ok([401, 403, 404].includes(res.status), `${method}: ${res.status}`);
  }
  assert.deepEqual(await f.runs(), []);
  // On Vercel the function itself is private: only the scheduler's trigger reaches it, and every /api address goes to the site.
  const config = JSON.parse(readFileSync('vercel.json', 'utf8'));
  assert.deepEqual(config.functions['api/hourly.ts'].experimentalTriggers, [{ type: 'schedule/v1beta' }]);
  assert.deepEqual(config.schedules.hourly, { schedule: '0 * * * *', function: 'api/hourly' });
  assert.deepEqual(config.routes[0], { src: '/(api|auth|shared)/.*', dest: '/api/index' });
});

test('two starts at once: one runs, the other is skipped, and every video is checked once', async (t) => {
  const { h, checks } = await following();
  t.after(h.close);
  const results = await Promise.all([h.app.jobs.startHourly(), h.app.jobs.startHourly()]);
  assert.deepEqual(results.map((r) => r.status).sort(), ['ok', 'skipped']);
  assert.equal(await checks(), 1);
});

test('starts that come up to 15 minutes late still check fresh videos every time', async (t) => {
  const { h, checks } = await following();
  t.after(h.close);
  for (const [hour, late] of [14, 0, 15, 1, 8].entries()) { // the shortest time between two starts is 46 minutes
    h.clock.set(new Date(Date.parse(NOW) + hour * HOUR + late * MINUTE));
    await h.app.jobs.startHourly();
  }
  assert.equal(await checks(), 5);
});

test("GitHub's backup start only runs when no hourly run started for 80 minutes", async (t) => {
  const { h } = await following();
  t.after(h.close);
  assert.equal((await h.app.jobs.startHourly({ ifLate: true })).status, 'ok'); // never ran before
  h.clock.advance(75 * MINUTE); // the longest normal wait between two starts by Vercel
  assert.equal((await h.app.jobs.startHourly({ ifLate: true })).status, 'skipped');
  assert.equal((await h.get('/api/jobs')).body.runs.length, 1); // not needed: not worth a line in the job log
  h.clock.advance(6 * MINUTE);
  assert.equal((await h.app.jobs.startHourly({ ifLate: true })).status, 'ok');
});

test('3 hours without an hourly run send one Telegram message, and the next only after the runs were hourly again', async (t) => {
  const { h } = await following();
  t.after(h.close);
  const start = async (after: number, ifLate = false) => { h.clock.advance(after); await h.app.jobs.startHourly({ ifLate }); return texts(h.telegram); };
  assert.deepEqual(await start(0), []); // the very first run: nothing was missed
  assert.deepEqual(await start(2.9 * HOUR), []);
  const [message, ...more] = await start(7 * HOUR, true);
  assert.match(message, /no hourly run for 7 hours.*2026-12-18 14:54 UTC/);
  assert.deepEqual(more, []);
  assert.equal((await start(6 * HOUR, true)).length, 1); // the same outage, still only the backup's rare starts
  assert.equal((await start(2 * HOUR, true)).length, 1);
  assert.equal((await start(4 * HOUR, true)).length, 1);
  await start(HOUR); // hourly again
  assert.equal((await start(4 * HOUR)).length, 2); // a new outage
});

test('a message about missed runs that Telegram did not take is sent at the next late start', async (t) => {
  let down = true;
  const yt = fakeYouTube([]);
  const h = await startTestApp({ now: NOW, fixtures: (url, init) => (url.hostname !== 'api.telegram.org' ? yt(url, init) : down ? Response.json({ ok: false }, { status: 500 }) : undefined) });
  t.after(h.close);
  await h.app.jobs.startHourly();
  h.clock.advance(4 * HOUR);
  assert.equal((await h.app.jobs.startHourly()).status, 'ok');
  down = false;
  h.clock.advance(5 * HOUR);
  await h.app.jobs.startHourly();
  assert.match(texts(h.telegram).at(-1)!, /no hourly run for 5 hours/);
  assert.equal(h.telegram.length, 2); // the refused one and this one
});

test('a run that Vercel cut off does not block the next start, does not count as a run, and is reported once', async (t) => {
  const ch = fakeChannel(1, '@a');
  const yt = fakeYouTube([ch], [fakeVideo(ch, hoursBefore(5))]);
  let hung: (() => void) | null = null;
  const h = await startTestApp({
    now: NOW,
    fixtures: (url, init) => {
      if (!hung || url.hostname === 'api.telegram.org') return yt(url, init);
      hung();
      hung = null;
      return new Promise(() => {});
    },
  });
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: ch.id });
  await h.app.jobs.startHourly();
  for (let i = 0; i < 3; i++) {
    h.clock.advance(45 * MINUTE); // the shortest wait between two starts
    const stuck = new Promise<void>((resolve) => { hung = resolve; });
    void h.app.jobs.startHourly(); // never finishes, like a function stopped by its time limit
    await stuck;
  }
  h.clock.advance(45 * MINUTE);
  assert.equal((await h.app.jobs.startHourly({ ifLate: true })).status, 'ok'); // 3 hours since a run that finished: the backup helps
  assert.deepEqual(((await h.get('/api/jobs')).body as Runs).runs.map((r) => r.status), ['ok', 'error', 'error', 'error', 'ok']);
  assert.deepEqual(texts(h.telegram).map((text) => /did not finish/.test(text) ? 'cut off' : /no hourly run/.test(text) ? 'gap' : text), ['cut off', 'gap']);
});
