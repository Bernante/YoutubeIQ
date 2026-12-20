import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, type Responder } from './harness.ts';
import { connect, ENV, fakeVidiq, type FakeState } from './fake-vidiq.ts';

// Shapes as vidIQ answered them live on 2026-12-20; people and texts are made up (the repo is public).
const COURSE = '11111111-1111-4111-8111-111111111111', PAID = '22222222-2222-4222-8222-222222222222';
const L1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', L2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const image = (hash: string) => ({ _type: 'image', asset: { _ref: `image-${hash}-1280x720-jpg`, _type: 'reference' } });
const author = { id: 'a1', name: 'Ann Example', bio: 'x', image: image('face') };
const growth = { id: 'c1', name: 'Growth & Strategy', order: 0 };
const listed = (id: string, name: string, paid: boolean[]) => ({
  data: { id, name, description: null, duration: 5976.2, order: 1, created_date: '2025-05-12T20:53:24Z', authors: [author], categories: [growth], thumbnail: image('thumb'), poster: image('poster'),
    sections: paid.map((_, i) => [L1, L2][i]), sectionDetails: paid.map((isPaid, i) => ({ id: [L1, L2][i], isPaid, name: `Lesson ${i}` })) },
  progress_per_section: { [L1]: 95 },
});
const section = (id: string, name: string, isPaid: boolean, duration: number) => ({
  id, name, isPaid, description: 'About it', video: { thumbnail: null, video: { asset: { data: { duration, playback_ids: [{ id: 'play-' + name, policy: 'signed' }], static_renditions: { files: [{ name: 'low.mp4', height: 360 }, { name: 'high.mp4', height: 1080 }] } } } } },
});
const ACTIVE = { plan: { id: 'free', name: 'free', type: 'free' }, subscription: null };
const LEARN = {
  '/subscriptions/active': ACTIVE,
  '/learn/masterclasses': [listed(COURSE, 'Open course', [false, true]), listed(PAID, 'Paid course', [true, true])],
  ['/learn/masterclasses/' + COURSE]: { data: { ...listed(COURSE, 'Open course', [false, true]).data, sections: [section(L1, 'one', false, 67.7), section(L2, 'two', true, 130)] }, progress_per_section: { [L1]: 95 } },
  [`/learn/masterclasses/${COURSE}/sections/${L1}/signatures`]: { video: 'video-token', thumbnail: 'thumb-token', storyboard: 's' },
};

async function setup(web: FakeState['web'], opts: { connected?: boolean; tools?: FakeState['tools'] } = {}) {
  const vidiq = fakeVidiq({ web, tools: opts.tools });
  const h = await startTestApp({ env: ENV, fixtures: vidiq.responder as Responder });
  if (opts.connected !== false) assert.equal((await connect(h, vidiq)).status, 302);
  return { h, vidiq };
}

test('Learn lists the courses in vidIQ\'s order, with the ones the plan does not open marked as locked', async (t) => {
  const { h } = await setup(LEARN);
  t.after(h.close);
  const { status, body } = await h.get('/api/learn');
  assert.equal(status, 200);
  assert.deepEqual(body.courses[0], {
    id: COURSE, name: 'Open course', authors: ['Ann Example'], categories: ['Growth & Strategy'], durationSec: 5976.2, lessons: 2, firstLesson: L1,
    thumbnail: 'https://cdn.sanity.io/images/edzka1di/production/thumb-1280x720.jpg?w=375&q=90', locked: false, watching: true,
  });
  assert.deepEqual(body.courses.map((c: any) => [c.name, c.locked]), [['Open course', false], ['Paid course', true]]);
});

test('a paid plan unlocks every course', async (t) => {
  const { h } = await setup({ ...LEARN, '/subscriptions/active': { plan: { type: 'boost' } } });
  t.after(h.close);
  assert.deepEqual((await h.get('/api/learn')).body.courses.map((c: any) => c.locked), [false, false]);
});

test('a course gives its lessons with their length, progress and lock', async (t) => {
  const { h } = await setup(LEARN);
  t.after(h.close);
  const { body } = await h.get('/api/learn/' + COURSE);
  assert.equal(body.name, 'Open course');
  assert.deepEqual(body.authors, [{ name: 'Ann Example', image: 'https://cdn.sanity.io/images/edzka1di/production/face-1280x720.jpg?w=55&q=90' }]);
  assert.deepEqual(body.lessons, [
    { id: L1, name: 'one', description: 'About it', durationSec: 67.7, progress: 95, locked: false },
    { id: L2, name: 'two', description: 'About it', durationSec: 130, progress: 0, locked: true },
  ]);
});

test('a lesson is streamed from vidIQ\'s own signed links, which are asked for on each visit and never stored', async (t) => {
  const { h, vidiq } = await setup(LEARN);
  t.after(h.close);
  const lesson = `/api/learn/${COURSE}/lessons/${L1}`;
  const { body } = await h.get(lesson);
  assert.deepEqual(body, {
    hls: 'https://stream.mux.com/play-one.m3u8?token=video-token', mp4: 'https://stream.mux.com/play-one/high.mp4?token=video-token',
    poster: 'https://image.mux.com/play-one/thumbnail.jpg?token=thumb-token',
  });
  await h.get(lesson);
  assert.equal(vidiq.state.webCalls.filter((c) => c.url.endsWith('/signatures')).length, 2);
});

test('a lesson the plan does not open is refused without asking vidIQ for a link', async (t) => {
  const { h, vidiq } = await setup(LEARN);
  t.after(h.close);
  assert.equal((await h.get(`/api/learn/${COURSE}/lessons/${L2}`)).status, 400);
  assert.ok(!vidiq.state.webCalls.some((c) => c.url.endsWith('/signatures')));
});

const LESSON_PROGRESS = `/learn/masterclasses/${COURSE}/sections/${L1}/progress`;
const save = (h: Awaited<ReturnType<typeof setup>>['h'], progress: unknown) =>
  h.raw(`/api/learn/${COURSE}/lessons/${L1}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ progress }) });

test('how far a lesson was watched is kept at vidIQ, as its own player does', async (t) => {
  const { h, vidiq } = await setup({ ...LEARN, [LESSON_PROGRESS]: () => new Response(null, { status: 204 }) });
  t.after(h.close);
  assert.equal((await save(h, 42.6)).status, 204);
  assert.deepEqual(vidiq.state.webCalls.filter((c) => c.url === LESSON_PROGRESS).map((c) => [c.method, c.body]), [['PUT', { progress: 43 }]]);
  for (const wrong of [-1, 101, '50', null]) assert.equal((await save(h, wrong)).status, 400, String(wrong));
  assert.equal(vidiq.state.webCalls.filter((c) => c.url === LESSON_PROGRESS).length, 1);
});

test('the coach directory never passes on a coach\'s email or booking link, and stores nothing', async (t) => {
  const coach = {
    coach_id: COURSE, display_name: 'Cee', email: 'cee@example.com', calendly_link: 'https://calendly.com/cee', has_capacity: true, chat_openings: 3, vip_openings: 1,
    profile_image: 'https://human-coach-cdn.s3.us-east-1.amazonaws.com/public/x', secondary_image: null, strength: ['Storytelling', 'Partnership', 'Relationships'], intro_video: null, vip_intro_video: null,
    bio: { loves: ['Tea'], real_results: { success_story_1: 'One', success_story_2: 'Two' }, coaching_style: 'Kind', preferred_niches: ['Tech', '& Finance'], what_makes_great: 'Ten years', areas_of_expertise: ['Editing'], standout_qualities: ['Patient'] },
  };
  const { h, vidiq } = await setup({ '/coach-approach/coaches': { coaches: [coach] } });
  t.after(h.close);
  const { body } = await h.get('/api/coaches');
  assert.deepEqual(body, { coaches: [{
    id: COURSE, name: 'Cee', image: coach.profile_image, skills: ['Storytelling', 'Partnership'], quote: 'Ten years', niches: ['Tech', '& Finance'],
    goodFit: ['Patient'], expertise: ['Editing'], loves: ['Tea'], results: ['One', 'Two'],
  }] });
  await h.get('/api/coaches');
  assert.equal(vidiq.state.webCalls.length, 2);
});

const price = (id: string, human_amount: number) => ({ id, plan_price: { base: { amount: human_amount * 100, currency: 'USD', human_amount } } });
const BALANCE = { structuredContent: { totalCredits: 60, renewableCredits: 20, maxRenewableCredits: 150, addOnCredits: 40, maxAddOnCredits: 120, renewableResetsAt: '2027-01-03T12:00:00Z' } };
const MONEY = {
  '/subscriptions/active': ACTIVE,
  '/subscriptions/plans/available/authed-smart': { plans: [
    price('boost-lite-1', 49), price('boost-lite-v4-1', 19), price('boost-v4-2', 199), price('boost-2-v4-1', 29), price('boost-2-v4-2', 276), price('boost-v4-3-1', 39),
    price('max-1-new', 49), price('max-2-new', 468),
  ] },
  '/quota/events': { data: [
    { featureName: 'mcp-keyword-research-v2', createdAt: '2026-12-10T00:00:00Z', debitAmount: 15 },
    { featureName: 'mcp-outlier-videos-v2', createdAt: '2026-12-10T00:00:00Z', debitAmount: 5 },
    { featureName: 'mcp-outlier-videos-v2', createdAt: '2026-12-11T00:00:00Z', debitAmount: 5 },
    { featureName: 'mcp-trending-videos-v2', createdAt: '2026-11-11T00:00:00Z', debitAmount: 5 },
    { featureName: 'mcp-similar-thumbnails', createdAt: '2026-12-11T00:00:00Z', debitAmount: 5 },
  ], nextCursor: null },
};

test('Plans shows this month\'s use by kind, and vidIQ\'s live prices for each credit size', async (t) => {
  const { h } = await setup(MONEY, { tools: { vidiq_balance: BALANCE } }); // the test clock stands at 2026-12-18 12:00, 15 days into the period
  t.after(h.close);
  const { body } = await h.get('/api/plans');
  assert.deepEqual(body.usage, { used: 130, of: 150, perMonth: 260, kinds: [{ name: 'Keyword research', credits: 15 }, { name: 'Outlier videos', credits: 10 }, { name: 'Other', credits: 105 }] });
  assert.equal(body.free, true);
  assert.equal(body.currency, 'USD');
  assert.deepEqual(body.plans, [
    // 3,000 credits has no yearly price in this reply, so that size is left out.
    { name: 'Boost', sizes: [{ credits: 2000, month: 19, year: 199 }, { credits: 2500, month: 29, year: 276 }] },
    { name: 'MAX', sizes: [{ credits: 6000, month: 49, year: 468 }] },
  ]);
});

test('the pages say to connect vidIQ when it is not connected', async (t) => {
  const { h, vidiq } = await setup(LEARN, { connected: false });
  t.after(h.close);
  for (const path of ['/api/learn', '/api/coaches', '/api/plans']) {
    const { status, body } = await h.get(path);
    assert.deepEqual([status, body.error], [400, 'Connect vidIQ in Settings first.'], path);
  }
  assert.equal(vidiq.state.webCalls.length, 0);
});
