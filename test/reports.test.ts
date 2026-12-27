import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Ask } from '../server/ai-jobs.ts';
import { checked } from '../server/coach-rules.ts';
import type { Report } from '../server/reports.ts';
import { MAX_REPORTS, nextRun, scheduleOf, scheduleText, TEMPLATES, type ReportForm } from '../server/report-rules.ts';
import { createYouTubeNews } from '../server/youtube-news.ts';
import { app as coachApp, hit, own } from './coach-app.ts';
import { startPostgresServer } from './harness.ts';

const HOUR = 3_600_000;
const FORM: ReportForm = { name: 'Breakouts', prompt: 'Which videos do better than usual?', sources: ['outliers'], mode: 'regular', schedule: { every: 'day', hour: 8 }, endsOn: null, telegram: false };
const part = (text: string, from = [1], about: string[] = [], kind = 'point') => ({ kind, text, from, about });
const GOOD = part('“I Let Agents Run My Inbox” has 40,000 views, 40 times the usual.', [1], [hit.id]);

// 2026-12-20 20:00 UTC is Monday the 21st, 4:00 in Manila.
async function app(...[t, opts]: Parameters<typeof coachApp>) {
  const { h, searches } = await coachApp(t, opts);
  /** Claude answers the report that waits; gives what it was asked. */
  async function answer(with_: { parts: object[] }) {
    let asked: Parameters<Ask>[0] | undefined;
    assert.ok(await h.app.ai.work(async (q) => { asked = q; return with_; }), 'a question waits');
    return { ...asked!, data: JSON.parse(asked!.user) };
  }
  const add = async (extra: Partial<ReportForm> = {}): Promise<Report> => {
    const res = await h.send('POST', '/api/ai/reports', { ...FORM, ...extra });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body;
  };
  const read = async (id: number, query = ''): Promise<Report> => (await h.get(`/api/ai/reports/${id}${query}`)).body;
  const run = (id: number) => h.send('POST', `/api/ai/reports/${id}/run`, {});
  const hourly = async (hours: number) => { h.clock.advance(hours * HOUR); assert.equal((await h.app.jobs.run('hourly')).status, 'ok'); };
  const fail = () => h.app.ai.work(async () => { throw new Error('The plan has ended.'); });
  const waiting = async () => (await h.app.store.all("SELECT id FROM ai_jobs WHERE kind = 'report' AND state = 'waiting'")).length;
  const sent = () => (h.telegram as { text: string }[]).map((m) => m.text).filter((text) => text.startsWith('Breakouts'));
  h.telegram.length = 0;
  return { h, answer, searches, add, read, run, hourly, fail, waiting, sent };
}

test('a schedule runs by the clock in Manila, at least an hour apart, until its last day', () => {
  const monday = new Date('2026-12-20T20:07:00Z'); // 4:07 there
  const next = (schedule: object, endsOn: string | null = null, from = monday) => nextRun(scheduleOf(schedule)!, endsOn, from);
  assert.equal(next({ every: 'hours', hours: 1 }), '2026-12-20T21:00:00.000Z');
  assert.equal(next({ every: 'hours', hours: 6 }), '2026-12-21T02:00:00.000Z');
  assert.equal(next({ every: 'day', hour: 8 }), '2026-12-21T00:00:00.000Z');
  assert.equal(next({ every: 'day', hour: 4 }), '2026-12-21T20:00:00.000Z', 'its hour has begun: tomorrow');
  assert.equal(next({ every: 'weekday', hour: 8 }, null, new Date('2026-12-25T01:00:00Z')), '2026-12-28T00:00:00.000Z', 'after Friday comes Monday');
  assert.equal(next({ every: 'week', day: 0, hour: 0 }), '2026-12-26T16:00:00.000Z', 'Sunday at midnight there');
  assert.equal(next({ every: 'month', date: 21, hour: 3 }), '2027-01-20T19:00:00.000Z');
  assert.equal(next({ every: 'day', hour: 8 }, '2026-12-21'), '2026-12-21T00:00:00.000Z', 'the last day counts');
  assert.equal(next({ every: 'day', hour: 3 }, '2026-12-21'), null);
  for (const wrong of [null, {}, { every: 'hours', hours: 0 }, { every: 'hours', hours: 0.5 }, { every: 'hours', hours: 25 }, { every: 'day' }, { every: 'day', hour: 24 }, { every: 'week', hour: 8 }, { every: 'month', date: 31, hour: 8 }, { every: 'minute', hour: 8 }]) assert.equal(scheduleOf(wrong), null, JSON.stringify(wrong));
  assert.equal(scheduleText({ every: 'week', day: 1, hour: 20 }), 'Every Monday at 8:00 PM');
});

test('the 8 templates are reports that can be saved as they are', async (t) => {
  const { h, add } = await app(t);
  assert.equal(TEMPLATES.length, 8);
  for (const { about, ...template } of TEMPLATES) {
    const { name, sources, nextAt } = await add(template);
    assert.deepEqual([name, sources], [template.name, template.sources]);
    assert.ok(about && nextAt);
  }
  for (const [body, why] of [[{ name: ' ' }, /name/], [{ prompt: '' }, /want to read/], [{ sources: [] }, /Pick 1 to/], [{ sources: ['search-videos'] }, /Pick 1 to/], [{ sources: ['constructor'] }, /Pick 1 to/], [{ mode: 'max' }, /mode/], [{ schedule: { every: 'hours', hours: 0 } }, /once an hour/], [{ endsOn: '2026-02-31' }, /a day like/], [{ endsOn: '2026-12-01' }, /before the next run/], [{ telegram: 'yes' }, /telegram/]] as const) {
    const res = await h.send('POST', '/api/ai/reports', { ...FORM, ...body });
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.match(res.body.error, why);
  }
  for (let i = TEMPLATES.length; i < MAX_REPORTS; i++) await add();
  assert.match((await h.send('POST', '/api/ai/reports', FORM)).body.error, /20 reports/);
});

test('a report runs when it is due: its sources are read, the answer is checked, and facts link to their video', async (t) => {
  const { h, add, read, hourly, answer, waiting, searches, sent } = await app(t);
  const { id, nextAt } = await add({ telegram: true }), before = searches();
  assert.equal(nextAt, '2026-12-21T00:00:00.000Z');
  await hourly(1);
  assert.equal(await waiting(), 0, 'not yet');
  await hourly(3);
  assert.equal(await waiting(), 1);
  assert.equal((await read(id)).nextAt, '2026-12-22T00:00:00.000Z');
  const { data, system, model } = await answer({ parts: [GOOD, part('Its channel made $9,000 with it.'), part('Rival is the channel to watch.', [1], ['UC' + 'x'.repeat(22), 'nothere-abc'])] });
  assert.deepEqual([data.wish, data.today, data.lookups.length, model], [FORM.prompt, '2026-12-21', 1, 'small']);
  assert.ok(!system.includes(FORM.prompt), 'my words are data too');
  await h.app.live(); // the 15-minute check brings it
  const [run] = (await read(id)).runs;
  assert.deepEqual([run.state, run.byHand, run.answer!.left, run.used], ['done', false, 1, [{ n: 1, title: 'Outliers of my competitors', page: '#/research/videos', ok: true }]]);
  assert.deepEqual(run.answer!.parts.map((p) => [p.text, p.links]), [
    [GOOD.text, [{ title: hit.title, url: 'https://www.youtube.com/watch?v=' + hit.id }]], ['Rival is the channel to watch.', []],
  ], 'an ID the source does not have is no link, and a number it does not have goes');
  assert.equal(sent().length, 1);
  assert.ok(sent()[0].includes(GOOD.text) && sent()[0].includes('watch?v=' + hit.id) && sent()[0].includes(`#/reports?report=${id}`));
  await read(id);
  await hourly(1);
  assert.deepEqual([sent().length, searches()], [1, before], 'sent once, and no YouTube search');

  await hourly(23);
  const second = await answer({ parts: [part('Nothing new.', [])] });
  assert.deepEqual(second.data.previous, { day: '2026-12-21', report: `• ${GOOD.text}\n• Rival is the channel to watch.` });
  assert.deepEqual((await read(id)).runs.map((r) => r.answer?.parts.length), [1, 2], 'the history, newest first');
  const short = await read(id, '?show=1');
  assert.deepEqual([short.runs.length, short.more], [1, true]);
});

test('questions never pile up while the laptop is off, and a missed time is not made up for', async (t) => {
  const { h, add, read, run, hourly, answer, waiting } = await app(t);
  const { id } = await add({ schedule: { every: 'hours', hours: 1 } });
  for (let i = 0; i < 4; i++) await hourly(1);
  assert.deepEqual([await waiting(), (await read(id)).runs.length], [1, 1]);
  assert.match((await run(id)).body.error, /being written already/);
  await answer({ parts: [GOOD] });
  await hourly(5);
  assert.equal(await waiting(), 1);
  assert.equal((await read(id)).nextAt, new Date(h.clock.now().getTime() + HOUR).toISOString());
});

test('two starts at once make one question', async (t) => {
  const { add, run, waiting } = await app(t), { id } = await add();
  assert.deepEqual((await Promise.all([run(id), run(id)])).map((r) => r.status).sort(), [200, 400]);
  assert.equal(await waiting(), 1);
});

test('a failed report says so once, runs again next time, and never fails the job', async (t) => {
  const { add, read, hourly, fail, answer, sent } = await app(t);
  const { id } = await add({ telegram: true, schedule: { every: 'hours', hours: 1 } });
  for (let i = 0; i < 3; i++) { await hourly(1); await fail(); }
  await hourly(1);
  const { runs } = await read(id);
  assert.deepEqual(runs.map((r) => r.state), ['waiting', 'failed', 'failed', 'failed']);
  assert.equal(runs[1].error, 'The plan has ended.');
  assert.deepEqual([sent().length, /failed: The plan has ended/.test(sent()[0])], [1, true]);
  await answer({ parts: [GOOD] });
  await hourly(1);
  await fail();
  await read(id);
  assert.equal(sent().length, 3, 'one that works, then a new failure is news again');
});

test('a report without anything to read fails without asking the AI', async (t) => {
  const { add, run, waiting } = await app(t), { id } = await add({ sources: ['my-analytics'] });
  const { body } = await run(id);
  assert.deepEqual([body.runs[0].state, await waiting()], ['failed', 0]);
  assert.match(body.runs[0].error, /Nothing could be read/);
});

test('run now, pause, edit and delete', async (t) => {
  const { h, add, read, run, hourly, answer, waiting } = await app(t);
  const { id } = await add({ mode: 'deep' });
  assert.equal((await run(id)).body.runs[0].byHand, true);
  assert.equal((await answer({ parts: [GOOD] })).model, 'large');
  const pause = async (paused: boolean): Promise<Report> => (await h.send('POST', `/api/ai/reports/${id}/pause`, { paused })).body;
  assert.equal((await pause(true)).paused, true);
  await hourly(28);
  assert.equal(await waiting(), 0);
  assert.deepEqual([(await pause(false)).nextAt, await waiting()], ['2026-12-23T00:00:00.000Z', 0]);
  const changed = (await h.send('POST', `/api/ai/reports/${id}`, { ...FORM, name: 'Other', schedule: { every: 'day', hour: 9 }, endsOn: '2026-12-22' })).body as Report;
  assert.deepEqual([changed.name, changed.nextAt, changed.runs.length], ['Other', '2026-12-22T01:00:00.000Z', 1]);
  await hourly(1);
  assert.deepEqual([await waiting(), (await read(id)).nextAt], [1, null], 'its last day is over');
  assert.equal((await h.send('DELETE', `/api/ai/reports/${id}`)).status, 204);
  assert.deepEqual([await waiting(), (await h.get('/api/ai/reports')).body.reports], [0, []]);
  for (const [method, path] of [['GET', ''], ['DELETE', ''], ['POST', '/run'], ['POST', '/pause']] as const) assert.equal((await h.send(method, `/api/ai/reports/${id}${path}`, method === 'POST' ? { paused: true } : undefined)).status, 404, method + path);
});

test('results with my Analytics go with the connection, all results after 30 days; the report stays', async (t) => {
  const { h, add, read, run, answer } = await app(t, { connected: true });
  const { id } = await add({ sources: ['my-videos', 'comments'] }), { id: open } = await add();
  await run(id);
  const { data } = await answer({ parts: [part('“How do I connect it?” is asked under your video.', [2], [own.id])] });
  assert.equal(data.lookups[1].data.newest[0].videoId, own.id);
  assert.deepEqual((await read(id)).runs[0].answer!.parts[0].links, [{ title: own.title, url: 'https://www.youtube.com/watch?v=' + own.id }]);
  assert.equal((await h.app.store.get<{ private: number }>("SELECT private FROM ai_jobs WHERE kind = 'report'"))!.private, 1);
  await run(open);
  await answer({ parts: [GOOD] });
  await h.send('DELETE', '/api/analytics/connection');
  assert.deepEqual([(await read(id)).runs, (await read(open)).runs.length], [[], 1]);
  h.clock.advance(31 * 24 * HOUR);
  await h.app.jobs.run('daily');
  assert.deepEqual([(await read(open)).runs, (await read(open)).name], [[], 'Breakouts']);
});

test('while the connection is lost, results with my Analytics are hidden and go into no new question', async (t) => {
  const { h, add, read, run, answer } = await app(t, { connected: true }), { id } = await add({ sources: ['my-videos', 'outliers'] });
  await run(id);
  await answer({ parts: [part('A secret of my Analytics.', [])] });
  assert.deepEqual([(await read(id)).runs.length, (await read(id)).hidden], [1, false]);
  await h.app.store.run("UPDATE accounts SET status = 'revoked'");
  assert.deepEqual([(await read(id)).runs.length, (await read(id)).hidden], [0, true]);
  await run(id);
  const { data } = await answer({ parts: [GOOD] });
  assert.ok(!JSON.stringify(data).includes('secret'), 'this question may go to Groq');
});

test('a failure Telegram did not get is said the next time', async (t) => {
  let refused = true;
  const { add, read, hourly, fail, sent } = await app(t, { telegram: (text) => (refused && text.startsWith('Breakouts') ? { ok: false, description: 'down' } : undefined) }), { id } = await add({ telegram: true, schedule: { every: 'hours', hours: 1 } });
  for (let i = 0; i < 3; i++) { await hourly(1); await fail(); await read(id); refused = false; }
  assert.equal(sent().length, 2, 'the refused one and one more');
});

test('a report deleted while it reads its sources leaves no question behind', async (t) => {
  const { h, add, run } = await app(t), { id } = await add();
  const add_ = h.app.ai.add;
  h.app.ai.add = async (...args) => { await h.send('DELETE', `/api/ai/reports/${id}`); return add_(...args); };
  await run(id);
  assert.equal((await h.app.store.all("SELECT id FROM ai_jobs WHERE kind = 'report'")).length, 0);
});

test('a number in the name of a content gap proves nothing', () => {
  const lookup = { topics: [{ topic: '750 prompts challenge', channels: ['A'] }] };
  const text = (t: string) => checked([{ kind: 'text', text: t, from: [1] }], [lookup], []).left;
  assert.deepEqual([text('You need 750 prompts.'), text('They cover “750 prompts challenge”.')], [1, 0]);
});

test('a long report ends with a link in Telegram; one that Telegram refuses says so on the page', async (t) => {
  let refused = false;
  const { add, run, read, answer, sent } = await app(t, { telegram: () => (refused ? { ok: false, description: 'chat not found' } : undefined) }), { id } = await add({ telegram: true });
  await run(id);
  await answer({ parts: Array.from({ length: 6 }, (_, i) => part(`Look at “${hit.title}”. ` + 'word '.repeat(200) + 'abcdef'[i])) });
  const [first] = (await read(id)).runs;
  assert.deepEqual([first.answer!.parts.length, first.notSent], [6, null]);
  assert.ok(sent()[0].length < 4_096);
  assert.match(sent()[0], /\d more on the page: http/);
  refused = true;
  await run(id);
  await answer({ parts: [GOOD] });
  const [second] = (await read(id)).runs;
  assert.deepEqual([second.state, second.notSent], ['done', 'Telegram refused the message: chat not found']);
});

test('nothing is started for a channel that is not the owner\'s', async (t) => {
  const { h, add, hourly, waiting } = await app(t);
  await add({ schedule: { every: 'hours', hours: 1 } });
  await h.app.store.run('UPDATE accounts SET is_owner = 0, email = $1', ['member@example.com']);
  await hourly(1);
  assert.equal(await waiting(), 0);
});

test('new uploads and content gaps are read from what is stored', async (t) => {
  const { add, run, answer } = await app(t), { id } = await add({ sources: ['new-uploads', 'content-gaps'], schedule: { every: 'week', day: 1, hour: 8 } });
  await run(id);
  const { data: { lookups: [uploads, gaps] } } = await answer({ parts: [GOOD] });
  assert.deepEqual([uploads.what, uploads.data.lastDays, uploads.data.videos.map((v: { id: string }) => v.id)], ['New uploads of competitors, last 7 days', 7, [hit.id]]);
  assert.deepEqual([gaps.data.atLeastChannels, gaps.data.topics], [3, []]);
});

const POLICY = `<h2>Latest updates</h2><ul><li><strong>[December 2026] Labels for AI voices:</strong> As of December 16, 2026, you must label them &amp; say so. <a href="/youtube/answer/123" rel="noopener">Learn more</a>.</li></ul>
<ul><li><strong>[June 2025] Old one:</strong> Gone.</li></ul><h2>Previous updates</h2><ul><li>[December 2026] Never read</li></ul>`;
const BLOG = '<rss><channel><title>YouTube Insider</title><item><title>New tools</title><link>https://evil.example/x</link><description/><pubDate>Thu, 17 Dec 2026 19:00:00 +0000</pubDate></item></channel></rss>';
const FEED = '<feed><title>YouTube Creators</title><entry><yt:videoId>GARb8OeA_vo</yt:videoId><title>Studio &#39;news&#39;</title><published>2026-12-18T15:18:35+00:00</published><media:group><media:description>What is new. https://goo.gl/x</media:description></media:group></entry></feed>';

test("YouTube's news come from its own pages only; a page that can't be read is named", async (t) => {
  t.mock.method(console, 'error', () => {});
  const now = () => new Date('2026-12-20T20:00:00Z'), asked: string[] = [];
  const news = (pages: Record<string, string>) => createYouTubeNews({ now, fetch: (async (url: string) => { asked.push(new URL(url).hostname); const body = Object.entries(pages).find(([host]) => url.includes(host))?.[1]; return new Response(body ?? 'no', { status: body ? 200 : 404 }); }) as typeof fetch });
  const all = await news({ support: POLICY, blog: BLOG, feeds: FEED })();
  assert.deepEqual(all.news.map((n) => [n.title, n.published, n.says, n.url]), [
    ['Labels for AI voices', 'December 2026', 'Labels for AI voices: As of December 16, 2026, you must label them & say so.', 'https://support.google.com/youtube/answer/123'],
    ['New tools', '2026-12-17', '', 'https://blog.youtube/'],
    ["Studio 'news'", '2026-12-18', 'What is new.', 'https://www.youtube.com/watch?v=GARb8OeA_vo'],
  ]);
  assert.deepEqual([...new Set(asked)].sort(), ['blog.youtube', 'support.google.com', 'www.youtube.com']);
  assert.deepEqual((await news({ support: '<p>built anew</p>', feeds: FEED })()).couldNotRead, ['YouTube policy updates', "YouTube's blog"]);
  await assert.rejects(news({})(), /None of YouTube's official pages/);
});

test('reports work over the network driver of the live database', async (t) => {
  const pg = await startPostgresServer();
  t.after(pg.close);
  const { add, run, read, answer } = await app(t, { env: { DATABASE_URL: pg.url } }), { id } = await add();
  await run(id);
  await answer({ parts: [GOOD] });
  assert.equal((await read(id)).runs[0].answer!.parts[0].links.length, 1);
});
