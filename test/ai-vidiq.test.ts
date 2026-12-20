import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp } from './harness.ts';
import { connect, ENV, fakeVidiq, vidiqFixture, type FakeState } from './fake-vidiq.ts';

// Replies in the shape vidIQ's tools publish (tools_list.json): no real reply of these tools has been saved yet.
const MINE = 'UCpbgloPu2UqmfGUVGLj4VXQ'; // the channel in fixtures/vidiq/vidiq_user_channels.json
const VIDEO = 'aaaaaaaaaaa';
const ONLY_VIDIQ = 'Connect vidIQ in Settings to see this.';

async function app(tools: FakeState['tools'] = {}, opts: { connected?: boolean } = {}) {
  const vidiq = fakeVidiq({ tools });
  const h = await startTestApp({ env: ENV, now: '2026-12-20T20:00:00Z', fixtures: async (url, init) => await vidiq.responder(url, init) });
  if (opts.connected !== false) await connect(h, vidiq);
  const calls = (name: string) => vidiq.state.calls.filter((c) => c.name === name).map((c) => c.args);
  const used = async () => (await h.app.vidiq.spend()).used;
  return { h, calls, used, post: (path: string, body: object = {}) => h.send('POST', '/api/ai/' + path, body) };
}

test('a title is scored by vidIQ for my channel, and the same title is not paid for twice a day', async (t) => {
  const { h, post, calls, used } = await app({ vidiq_score_title: { structuredContent: { score: 90 } } });
  t.after(h.close);
  for (let i = 0; i < 2; i++) {
    const { status, body } = await post('title-score', { title: ' 10 Free Skills ', video: 'https://youtu.be/' + VIDEO });
    assert.deepEqual([status, body], [200, { source: 'vidiq', score: 90 }]);
  }
  await post('title-score', { title: 'Short one', type: 'short' });
  assert.deepEqual(calls('vidiq_score_title'), [
    { title: '10 Free Skills', type: 'long', videoId: VIDEO, channelId: MINE }, { title: 'Short one', type: 'short', channelId: MINE },
  ]);
  assert.equal(await used(), 10);
  assert.equal((await post('title-score', { title: '  ' })).status, 400);
  assert.equal((await post('title-score', { title: 'x', type: 'live' })).status, 400);
});

const fix = (message: string) => ({ feature: 'face', message, contribution: -2, tip: 'Tip for ' + message });
const THUMBNAIL_SCORE = { structuredContent: { score: 22, feedback: { summary: 'Weak.', strengths: [fix('Good colour')], improvements: [fix('Unclear'), fix('Small text'), fix('Busy')] } } };

test("vidIQ's Free plan shows the thumbnail score and one fix without its tip; a paid plan shows all feedback", async (t) => {
  const balance = vidiqFixture('vidiq_balance');
  const free = await app({ vidiq_score_thumbnail: THUMBNAIL_SCORE, vidiq_balance: balance });
  t.after(free.h.close);
  assert.deepEqual((await free.post('thumbnail-score', { video: VIDEO })).body, {
    source: 'vidiq', score: 22, feedback: { summary: null, strengths: [], improvements: [{ feature: 'face', message: 'Unclear' }] }, more: '2 more fixes for this thumbnail',
  });
  assert.deepEqual(free.calls('vidiq_score_thumbnail'), [{ videoId: VIDEO }]);

  const paid = await app({ vidiq_score_thumbnail: THUMBNAIL_SCORE, vidiq_balance: { ...balance, _meta: { widgetData: { planName: 'Boost' } } } });
  t.after(paid.h.close);
  const { body } = await paid.post('thumbnail-score', { video: VIDEO, title: 'New title', image: 'https://example.com/new.png' });
  assert.deepEqual([body.feedback, body.more], [THUMBNAIL_SCORE.structuredContent.feedback, null]);
  assert.deepEqual(paid.calls('vidiq_score_thumbnail'), [{ videoId: VIDEO, title: 'New title', image: 'https://example.com/new.png' }]);
  assert.equal((await paid.post('thumbnail-score', { video: VIDEO, image: 'http://localhost/x.png' })).status, 400);
});

test('title ideas come from an idea or a video, best score first, and every click makes new ones', async (t) => {
  const { h, post, calls, used } = await app({ vidiq_generate_titles: { structuredContent: { titles: [{ title: 'B', score: 60 }, { title: 'A', score: 91 }], nextStep: 'Offer a preview' } } });
  t.after(h.close);
  const { status, body } = await post('titles', { title: 'claude skills', type: 'short', count: 10, previousTitles: ['Old one'], language: 'en' });
  assert.deepEqual([status, body], [200, { source: 'vidiq', titles: [{ title: 'A', score: 91 }, { title: 'B', score: 60 }] }]);
  await post('titles', { video: VIDEO });
  await post('titles', { video: VIDEO });
  assert.deepEqual(calls('vidiq_generate_titles'), [
    { title: 'claude skills', type: 'short', numTitles: 10, previousTitles: ['Old one'], language: 'en' },
    { videoId: VIDEO, numTitles: 5 }, { videoId: VIDEO, numTitles: 5 },
  ]);
  assert.equal(await used(), 15);
  for (const wrong of [{}, { title: 'x', count: 11 }, { title: 'x', previousTitles: 'Old' }]) assert.equal((await post('titles', wrong)).status, 400);
});

test('comment replies are drafts, one per tone, for 1 credit', async (t) => {
  const replies = [{ tone: 'Witty', reply: 'Ha!' }, { tone: 'Thankful', reply: 'Thanks!' }, { tone: 'General', reply: 'Yes.' }];
  const { h, post, calls, used } = await app({ vidiq_generate_comment_replies: { structuredContent: { title: 'T', comment: 'Which tool?', replies } } });
  t.after(h.close);
  assert.deepEqual((await post('comment-replies', { title: 'T', comment: 'Which tool?', tones: ['Witty', 'Thankful', 'General'] })).body, { source: 'vidiq', replies });
  await post('comment-replies', { title: 'T', comment: 'Which tool?' });
  assert.deepEqual(calls('vidiq_generate_comment_replies'), [
    { title: 'T', comment: 'Which tool?', tones: ['Witty', 'Thankful', 'General'] }, { title: 'T', comment: 'Which tool?' },
  ]);
  assert.equal(await used(), 2);
  assert.equal((await post('comment-replies', { title: 'T', comment: 'x', tones: ['Witty'] })).status, 400);
  assert.equal((await post('comment-replies', { title: 'T' })).status, 400);
});

const started = (id: string) => ({ structuredContent: { mcpJobId: id, status: 'inprogress', message: 'Poll vidiq_job_poll' } });
const poll = (status: string, over: object = {}) => ({ structuredContent: { mcpJobId: 'x', toolName: 't', status, result: null, refunded: false, message: null, ...over } });

test('chapters are a vidIQ job: paid at the start, asked for free until they are ready', async (t) => {
  const chapters = { chapters: [{ startSeconds: 0, titles: ['Start', 'Intro', 'Why'] }] };
  let answer: object = poll('inprogress', { message: 'Generating chapters' });
  const { h, post, calls, used } = await app({ vidiq_generate_video_chapters: started('job-1'), vidiq_job_poll: () => answer });
  t.after(h.close);
  assert.deepEqual((await post('chapters', { video: VIDEO, count: 6 })).body, { source: 'vidiq', job: 'job-1' });
  assert.deepEqual((await h.get('/api/ai/jobs/job-1')).body, { status: 'pending', message: 'Generating chapters', result: null });
  answer = poll('completed', { result: chapters });
  for (let i = 0; i < 2; i++) assert.deepEqual((await h.get('/api/ai/jobs/job-1')).body, { status: 'ready', message: null, result: chapters });
  assert.deepEqual(calls('vidiq_generate_video_chapters'), [{ videoId: VIDEO, chapterCount: 6 }]);
  assert.deepEqual(calls('vidiq_job_poll')[0], { mcpJobId: 'job-1' });
  assert.equal(await used(), 5);
  assert.equal((await post('chapters', { video: VIDEO, count: 3 })).status, 400);
});

test("a failed job says why and its credits come back once; a job youtubeIQ didn't start is never asked for", async (t) => {
  let refunded = false;
  const { h, post, calls, used } = await app({ vidiq_generate_video_chapters: started('job-1'), vidiq_job_poll: () => poll('failed', { refunded, message: 'No captions' }) });
  t.after(h.close);
  await post('chapters', { video: VIDEO });
  const failed = { status: 'failed', message: 'No captions', result: null };
  assert.deepEqual((await h.get('/api/ai/jobs/job-1')).body, failed);
  assert.equal(await used(), 5, 'vidIQ has not refunded it yet');
  refunded = true;
  await Promise.all([h.get('/api/ai/jobs/job-1'), h.get('/api/ai/jobs/job-1')]);
  assert.deepEqual((await h.get('/api/ai/jobs/job-1')).status, 200);
  assert.equal(await used(), 0);
  const asked = calls('vidiq_job_poll').length;
  assert.equal((await h.get('/api/ai/jobs/someone-elses')).status, 400);
  assert.equal(calls('vidiq_job_poll').length, asked);
});

test('a thumbnail is made or changed as a job of 22 credits, and only when the daily limit has room for it', async (t) => {
  const { h, post, calls, used } = await app({ vidiq_generate_thumbnail: started('new-1'), vidiq_refine_thumbnail: started('fix-1') });
  t.after(h.close);
  const refused = await post('thumbnails', { prompt: 'A robot' });
  assert.deepEqual([refused.status, refused.body.error], [400, 'This costs 22 vidIQ credits, more than the daily limit of 20. Raise the limit in Settings.']);
  await h.send('POST', '/api/settings/vidiq-limit', { limit: 50 });
  assert.deepEqual((await post('thumbnails', { video: VIDEO, prompt: 'A robot', orientation: 'portrait', references: ['https://example.com/a.png'] })).body, { source: 'vidiq', job: 'new-1' });
  assert.deepEqual((await post('thumbnail-edit', { image: 'https://example.com/a.png', instructions: 'Bigger text', title: 'T' })).body, { source: 'vidiq', job: 'fix-1' });
  assert.deepEqual(calls('vidiq_generate_thumbnail'), [{ purpose: 'thumbnail', videoId: VIDEO, userQuery: 'A robot', orientation: 'portrait', referenceImages: ['https://example.com/a.png'] }]);
  assert.deepEqual(calls('vidiq_refine_thumbnail'), [{ sourceThumbnail: 'https://example.com/a.png', instructions: 'Bigger text', title: 'T', orientation: 'landscape' }]);
  assert.equal(await used(), 44);
  assert.equal((await post('thumbnails', {})).status, 400);
  assert.equal((await post('thumbnail-edit', { image: 'https://example.com/a.png' })).status, 400);
});

test('every button can show its price before the click, without vidIQ or credits', async (t) => {
  const { h, calls } = await app({}, { connected: false });
  t.after(h.close);
  assert.deepEqual((await h.get('/api/ai/costs')).body, { costs: {
    'title-score': 5, 'thumbnail-score': 5, titles: 5, 'comment-replies': 1, chapters: 5, thumbnails: 22, 'thumbnail-edit': 22,
  } });
  assert.equal(calls('vidiq_score_title').length, 0);
});

test('without vidIQ nothing is made and the reply says what to connect', async (t) => {
  const { h, post } = await app({}, { connected: false });
  t.after(h.close);
  const own = { source: 'own', notice: ONLY_VIDIQ };
  assert.deepEqual((await post('title-score', { title: 'x' })).body, { ...own, score: null });
  assert.deepEqual((await post('thumbnail-score', { video: VIDEO })).body, { ...own, score: null, feedback: null, more: null });
  assert.deepEqual((await post('titles', { title: 'x' })).body, { ...own, titles: [] });
  assert.deepEqual((await post('comment-replies', { title: 'x', comment: 'y' })).body, { ...own, replies: [] });
  assert.deepEqual((await post('chapters', { video: VIDEO })).body, { ...own, job: null });
  assert.equal((await post('constructor')).status, 404);
});

test("what vidIQ's tools would refuse is refused before anything is paid, and language codes are sent the way they take them", async (t) => {
  const { h, post, calls, used } = await app({ vidiq_generate_titles: { structuredContent: { titles: [] } } });
  t.after(h.close);
  const long = (n: number) => 'x'.repeat(n);
  const wrong: [string, object][] = [
    ['title-score', { title: long(201) }], ['titles', { title: long(501) }], ['titles', { title: 'x', language: 'English' }],
    ['comment-replies', { title: 'T', comment: long(5001) }], ['comment-replies', { title: 'T', comment: 'x', tones: ['a', 'b', long(51)] }],
    ['thumbnails', { prompt: long(2001) }], ['thumbnail-edit', { image: 'https://example.com/a.png', instructions: long(2001) }],
  ];
  for (const [path, body] of wrong) assert.equal((await post(path, body)).status, 400, path + ' ' + Object.keys(body));
  assert.equal(await used(), 0);
  assert.equal((await post('titles', { title: long(500), language: 'pt-BR' })).status, 200);
  assert.equal(calls('vidiq_generate_titles')[0].language, 'pt-br');
});
