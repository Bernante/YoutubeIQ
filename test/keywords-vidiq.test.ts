import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp } from './harness.ts';
import { connect, ENV, fakeVidiq, vidiqFixture } from './fake-vidiq.ts';

// Real vidIQ replies for "claude code" (2026-12-19). vidIQ's own page showed the same numbers that day:
// overall 71 High, monthly searches 38,763,400, competition 73 High; Matching and Questions (Free: 3 rows)
// code claude 82 / claude code how to 80 / how to claude code 81 and how to claude code 81 / how to code claude 79 / how use claude code 76.
const RESEARCH = vidiqFixture('vidiq_keyword_research');
const MATCHING = vidiqFixture('vidiq_keyword_research_matching_terms');
const QUESTIONS = vidiqFixture('vidiq_keyword_research_questions');
const BALANCE = vidiqFixture('vidiq_balance'); // Free plan

const replies = (args: { mode?: string }) =>
  args.mode === 'matching_terms' ? MATCHING : args.mode === 'questions' ? QUESTIONS : RESEARCH;

const row = (r: { keyword: string; score: { overall: number; demand: number; competition: number } | null }) =>
  [r.keyword, r.score && Math.round(r.score.overall), r.score?.demand, r.score && Math.round(r.score.competition)];

async function connectedApp() {
  const vidiq = fakeVidiq({ tools: { vidiq_balance: BALANCE } });
  vidiq.state.tools.vidiq_keyword_research = replies; // answered by mode
  const h = await startTestApp({ env: ENV, fixtures: vidiq.responder });
  await connect(h, vidiq);
  return { h, vidiq, paidCalls: () => vidiq.state.calls.filter((c) => c.name === 'vidiq_keyword_research').length };
}

test('with vidIQ connected, a keyword search shows vidIQ\'s own numbers and spends no YouTube search', async (t) => {
  const { h, paidCalls } = await connectedApp();
  t.after(h.close);
  const { status, body } = await h.get('/api/keywords?q=Claude%20Code');
  assert.equal(status, 200);
  assert.deepEqual(body.keyword, {
    keyword: 'claude code', words: 2, source: 'vidiq', demand: 38_763_400, volume: 100, competition: 73, overall: 70.8,
    rare: false, results: null, topViews: null, updatedAt: '2026-12-18T09:23:22.000Z',
  });
  assert.equal(body.notice, undefined);
  assert.deepEqual(body.ideas.map(row), [ // the MCP research reply's related rows (not the list vidIQ's page shows: ticket 03 notes)
    ['claude code tutorial', 72, 1_449_686, 59], ['claude code skills', 75, 1_597_420, 50], ['claude code for beginners', 66, 314_712, 58],
  ]);
  assert.equal(body.more, "Don't miss out on 2 more related keywords");
  assert.equal(paidCalls(), 1);
  assert.ok(!h.calls.some((c) => c.url.includes('googleapis.com')), 'no YouTube search');
});

test('Matching and Questions show vidIQ\'s rows under the searched keyword; Free sees 3 and vidIQ\'s upsell line', async (t) => {
  const { h, vidiq } = await connectedApp();
  t.after(h.close);
  const matching = (await h.get('/api/keywords/list?q=claude%20code&tab=matching')).body;
  assert.deepEqual(matching.rows.map(row), [
    ['claude code', 71, 38_763_400, 73],
    ['code claude', 82, 38_763_400, 45],
    ['claude code how to', 80, 8_381_883, 51],
    ['how to claude code', 81, 8_381_883, 47],
  ]);
  assert.equal(matching.more, "Don't miss out on 17 more matching terms"); // the recorded reply has 20 rows
  const questions = (await h.get('/api/keywords/list?q=claude%20code&tab=questions')).body;
  assert.deepEqual(questions.rows.map(row).slice(1), [
    ['how to claude code', 81, 8_381_883, 47],
    ['how to code claude', 79, 8_381_883, 53],
    ['how use claude code', 76, 2_683_889, 53],
  ]);
  assert.equal(questions.more, "Don't miss out on 17 more questions");
  // One research call for the searched keyword, then one per list, each asking for vidIQ's longest list.
  assert.deepEqual(vidiq.state.calls.filter((c) => c.name === 'vidiq_keyword_research').map((c) => c.args), [
    { mode: 'research', keyword: 'claude code' },
    { mode: 'matching_terms', keyword: 'claude code', limit: 100 },
    { mode: 'questions', keyword: 'claude code', limit: 100 },
  ]);
});

test('a full list (vidIQ\'s 100-row maximum) says 297 more, as vidIQ\'s page does for its 300-row list', async (t) => {
  const { h, vidiq } = await connectedApp();
  t.after(h.close);
  const full = structuredClone(MATCHING);
  full._meta.widgetData.matchingTerms = Array.from({ length: 100 }, (_, i) => ({ ...MATCHING._meta.widgetData.matchingTerms[0], keyword: `claude code ${i}` }));
  vidiq.state.tools.vidiq_keyword_research = (args: { mode?: string }) => args.mode === 'matching_terms' ? full : RESEARCH;
  assert.equal((await h.get('/api/keywords/list?q=claude%20code&tab=matching')).body.more, "Don't miss out on 297 more matching terms");
});

test('Related lists the research reply\'s related keywords, at no extra cost', async (t) => {
  const { h, paidCalls } = await connectedApp();
  t.after(h.close);
  await h.get('/api/keywords?q=claude%20code');
  const related = (await h.get('/api/keywords/list?q=claude%20code&tab=related')).body;
  assert.deepEqual(related.rows.map(row), [
    ['claude code', 71, 38_763_400, 73],
    ['claude code tutorial', 72, 1_449_686, 59],
    ['claude code skills', 75, 1_597_420, 50],
    ['claude code for beginners', 66, 314_712, 58],
  ]);
  assert.equal(related.more, "Don't miss out on 2 more related keywords");
  assert.equal(paidCalls(), 1);
});

test('without vidIQ the lists are empty and say why', async (t) => {
  const h = await startTestApp({ env: ENV, fixtures: () => undefined });
  t.after(h.close);
  const list = (await h.get('/api/keywords/list?q=claude%20code&tab=matching')).body;
  assert.deepEqual(list, { rows: [], more: null, notice: "vidIQ not connected: numbers are youtubeIQ's own" });
});

test('saved keywords show vidIQ\'s numbers once searched, keep them after the cache ends, and never call vidIQ themselves', async (t) => {
  const { h, paidCalls } = await connectedApp();
  t.after(h.close);
  await h.send('POST', '/api/keywords/saved', { keyword: 'never searched' });
  await h.get('/api/keywords?q=claude%20code');
  await h.send('POST', '/api/keywords/saved', { keyword: 'claude code' });
  const scores = async () => Object.fromEntries((await h.get('/api/keywords/saved')).body.keywords.map((k: any) => [k.keyword, k.score && [k.score.source, k.score.overall]]));
  assert.deepEqual(await scores(), { 'claude code': ['vidiq', 70.8], 'never searched': null });
  h.clock.advance(25 * 3_600_000);
  assert.deepEqual(await scores(), { 'claude code': ['vidiq', 70.8], 'never searched': null });
  assert.equal(paidCalls(), 1);
});

test('a list with no keyword is refused before any paid vidIQ call', async (t) => {
  const { h, paidCalls } = await connectedApp();
  t.after(h.close);
  assert.equal((await h.get('/api/keywords/list?q=%20&tab=matching')).status, 400);
  assert.equal(paidCalls(), 0);
});
