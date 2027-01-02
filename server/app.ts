import { readFile } from 'node:fs/promises';
import http from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { actAs, createAccounts, myChannel as mustHaveChannel, NoChannelError, type Account } from './accounts.ts';
import { createAiJobs } from './ai-jobs.ts';
import { createAiTools, SHAPES } from './ai-tools.ts';
import { ChannelNotFoundError, createChannels, InputError } from './channels.ts';
import { createAlerts, createTelegram } from './alerts.ts';
import { createAnalytics } from './analytics.ts';
import { createAppAccess } from './app-access.ts';
import { createAppSignIn } from './app-sign-in.ts';
import { DEFAULT_PERIOD, PERIODS } from './analytics-periods.ts';
import { createAuth, type Someone } from './auth.ts';
import { createBlueprints } from './blueprints.ts';
import { createBreakout } from './breakout.ts';
import { createChannelAnalysis } from './channel-analysis.ts';
import { createChannelAudit } from './channel-audit.ts';
import { createCoach } from './coach.ts';
import { createCoachFiles } from './coach-files.ts';
import { createCoachLookups } from './coach-lookups.ts';
import { createCoachProposals } from './coach-proposals.ts';
import { createCoachShelf } from './coach-shelf.ts';
import { createCoachSkills } from './coach-skills.ts';
import { createCommentInsights } from './comment-insights.ts';
import { COMMENT_ID, createComments } from './comments.ts';
import { createCompetitors } from './competitors.ts';
import { databaseUrl, loadConfig, LOCAL_HOSTS, previewHosts, quotaWarnLevel, serverSettings } from './config.ts';
import { createHub } from './create-hub.ts';
import { toCsv } from './csv.ts';
import { createDrafts } from './drafts.ts';
import { VERSION } from '../extension/src/about.ts';
import { createExtensionChannel } from './extension-channel.ts';
import { createExtensionBadges } from './extension-badges.ts';
import { createExtensionKeys } from './extension-keys.ts';
import { createExtensionPanel } from './extension-panel.ts';
import { createExtensionSearch } from './extension-search.ts';
import { createExtensionUnits } from './extension-units.ts';
import { createFeed } from './feed.ts';
import { createForYou } from './for-you.ts';
import { createIdeas } from './ideas.ts';
import { createGroq } from './groq.ts';
import { createJobs } from './jobs.ts';
import { createKeywords } from './keywords.ts';
import { createFrameNotes, TooManyNotesError } from './frame-notes.ts';
import { sendSharedChat, sendSharedReview } from './shared-page.ts';
import { createLiveStats, type Toolbar } from './live-stats.ts';
import { createLife } from './life.ts';
import { createMcp } from './mcp.ts';
import { createMcpTools } from './mcp-tools.ts';
import { createMilestones } from './milestones.ts';
import { createYearInReview } from './year.ts';
import { createMyChannel } from './my-channel.ts';
import { createMostViewed, parseMostViewedQuery } from './most-viewed.ts';
import { createOptimize } from './optimize.ts';
import { listOutliers, parseFilters } from './outliers.ts';
import { createOutlierSearch } from './outlier-search.ts';
import { createPostingTimes } from './posting-times.ts';
import { createReports } from './reports.ts';
import { createRising, parseRisingQuery } from './rising.ts';
import { createQuotaLedger, QuotaExceededError } from './quota.ts';
import { createScripts } from './scripts.ts';
import { createSearches, SearchLimitError } from './searches.ts';
import { databaseBytes, openStore, type Queries } from './store.ts';
import { createTags, parseVideoInput, VideoNotFoundError } from './tags.ts';
import { createTitleRuns } from './title-runs.ts';
import { createTracker } from './tracker.ts';
import { createVideoEditor } from './video-editor.ts';
import { createVideoHistory } from './video-history.ts';
import { createVideoLooks } from './video-looks.ts';
import { createYouTube, NoAccessError, YouTubeError, type Picture } from './youtube.ts';
import { createYouTubeNews } from './youtube-news.ts';

export type AppDeps = {
  env: Record<string, string | undefined>;
  /** The PGlite database folder; omitted: a fresh in-memory database (tests). */
  dataDir?: string;
  now: () => Date;
  fetch: typeof globalThis.fetch;
  /** Folder with the built page (Vite output). Omitted: only the API is served. */
  webRoot?: string;
  /** The database's size in bytes; omitted: asked from the database (tests pass a fake size). */
  databaseBytes?: () => Promise<number>;
};

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.zip': 'application/zip',
};

function notFound(res: http.ServerResponse) {
  sendJson(res, 404, { error: 'not found' });
}

async function sendStatic(res: http.ServerResponse, webRoot: string, urlPath: string) {
  let file: string;
  try {
    file = resolve(webRoot, '.' + decodeURIComponent(urlPath === '/' ? '/index.html' : urlPath));
  } catch {
    return notFound(res); // malformed %-escape
  }
  const root = resolve(webRoot);
  if (!file.startsWith(root + sep)) return notFound(res);
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': CONTENT_TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    notFound(res);
  }
}

const MAX_BODY = 64 * 1024;
const MAX_AI_BODY = 1024 * 1024; // a long video's transcript
const MAX_FILE_BODY = 2_200_000; // a file for the coach: its text, or a small copy of a picture
const MAX_PICTURE_BODY = 4_300_000; // a thumbnail of 3 MB as text, under Vercel's 4.5 MB

class BadRequestError extends Error {}

class ForbiddenError extends Error {}
class UnauthorizedError extends Error {}
class UnsupportedMediaError extends Error {}

/** Routes only OWNER_EMAIL may call. Everything else is about the caller's own channel (server/accounts.ts) or shared by all. */
const OWNER_ONLY: ReadonlyArray<readonly [method: string, path: RegExp]> = [
  ['GET', /^\/api\/team$/], // people's email addresses
  // The Claude plan is personal.
  ['POST', /^\/api\/ai\//],
  ['GET', /^\/api\/ai\//],
  ['DELETE', /^\/api\/ai\//],
  ['POST', /^\/api\/extension\/limit$/], // YouTube's units are everybody's
];

/** All that a key of the Chrome extension opens; every other route refuses it (DECISIONS #64). What a feature of the extension reads goes here. */
const EXTENSION_MAY: ReadonlyArray<readonly [method: string, path: RegExp]> = [
  ['GET', /^\/api\/extension\/(me|toolbar)$/],
  ['POST', /^\/api\/extension\/(videos|video|score|results|search|search\/score|channel|channel\/videos|channel\/similar)$/], // cost YouTube units and searches, within the extension's own daily limits
];

/**
 * Only our own page may call the API: on localhost, or at the public address (PUBLIC_URL) on the server. A foreign
 * Host means DNS rebinding; a non-JSON POST is what a hidden form on another website can send without a CORS
 * preflight (and we never answer preflights).
 */
function guardApi(req: http.IncomingMessage, allowedHosts: string[]) {
  guardHost(req, allowedHosts);
  const type = (req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  if (req.method === 'POST' && type !== 'application/json') throw new UnsupportedMediaError('Send JSON (content-type: application/json)');
}

function guardHost(req: http.IncomingMessage, allowedHosts: string[]) {
  const host = (req.headers.host ?? '').replace(/:\d+$/, '').toLowerCase();
  if (!allowedHosts.includes(host)) throw new ForbiddenError('Forbidden host');
}

async function readText(req: http.IncomingMessage, max = MAX_BODY): Promise<string> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > max) throw new BadRequestError('Request body too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** Reads a JSON object body (`max` bytes at most); anything else is a 400. */
async function readJson(req: http.IncomingMessage, max = MAX_BODY): Promise<Record<string, unknown>> {
  const text = await readText(req, max);
  let body: unknown;
  try { body = JSON.parse(text); } catch { throw new BadRequestError('Body must be JSON'); }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new BadRequestError('Body must be a JSON object');
  return body as Record<string, unknown>;
}

/** Maps known errors to HTTP answers; anything else is a 500. */
function sendError(res: http.ServerResponse, err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  if (err instanceof InputError || err instanceof BadRequestError) return sendJson(res, 400, { error: message });
  if (err instanceof NoAccessError) return sendJson(res, 403, { error: message || 'The Google connection of your channel is needed: see Channel Settings.' });
  if (err instanceof UnauthorizedError) return sendJson(res, 401, { error: message });
  if (err instanceof ForbiddenError) return sendJson(res, 403, { error: message });
  if (err instanceof UnsupportedMediaError) return sendJson(res, 415, { error: message });
  if (err instanceof ChannelNotFoundError || err instanceof VideoNotFoundError) return sendJson(res, 404, { error: message });
  if (err instanceof NoChannelError) return sendJson(res, 409, { error: message });
  if (err instanceof QuotaExceededError || err instanceof SearchLimitError || err instanceof TooManyNotesError) return sendJson(res, 429, { error: message });
  if (err instanceof YouTubeError) return sendJson(res, 502, { error: message });
  console.error(err);
  sendJson(res, 500, { error: 'Something went wrong. See the server log.' });
}

function sendCsv(res: http.ServerResponse, filename: string, rows: string[][]) {
  res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${filename}"` });
  res.end(toCsv(rows));
}

function sendJson(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

function sendPicture(res: http.ServerResponse, { type, bytes }: Picture) {
  res.writeHead(200, { 'content-type': type, 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-cache' });
  res.end(bytes);
}

export function createApp(deps: AppDeps) {
  const config = loadConfig(deps.env);
  const { publicUrl } = serverSettings(deps.env);
  const allowedHosts = [...new Set([...LOCAL_HOSTS, new URL(publicUrl).hostname, ...previewHosts(deps.env)])];
  /** The address our page has in this browser: YouTube takes a file only from the page its upload was opened for. */
  const pageOrigin = ({ headers: { origin, host } }: http.IncomingMessage) => (origin && URL.canParse(origin) && new URL(origin).host === host ? origin : publicUrl);
  const store = openStore(deps.dataDir, databaseUrl(deps.env));
  const auth = createAuth({ store, env: deps.env, now: deps.now, fetch: deps.fetch });
  const quota = createQuotaLedger(store, deps.now);
  const youtube = createYouTube({ fetch: deps.fetch, apiKey: config.YOUTUBE_API_KEY, quota });
  const searches = createSearches({ store, now: deps.now });
  const channels = createChannels({ store, youtube, searches, now: deps.now });
  const accounts = createAccounts({ store, now: deps.now, oldHandle: deps.env.AGENT_DESK_HANDLE?.trim(), mayUse: auth.enabled ? auth.mayUse : undefined }); // GitHub's daily job knows no list
  const looks = createVideoLooks({ store, fetch: deps.fetch, now: deps.now });
  const tracker = createTracker({ store, youtube, looks, now: deps.now });
  const outlierSearch = createOutlierSearch({ youtube, searches, tracker, now: deps.now });
  const breakout = createBreakout({ outlierSearch, channels });
  const mostViewed = createMostViewed({ store, youtube, tracker, searches, outlierSearch, topics: () => forYou.topics(), now: deps.now });
  const telegram = createTelegram({ fetch: deps.fetch, token: config.TELEGRAM_BOT_TOKEN, chatId: config.TELEGRAM_CHAT_ID });
  const alerts = createAlerts({ store, channels, tracker, quota, telegram, now: deps.now, warnAt: quotaWarnLevel(deps.env) });

  const keywords = createKeywords({ store, youtube, searches, fetch: deps.fetch, now: deps.now });
  const analytics = createAnalytics({ store, env: deps.env, now: deps.now, fetch: deps.fetch, telegram, channels, accounts, quota });
  const myYoutube = createYouTube({ fetch: analytics.fetchAsMe, quota });
  const myChannel = createMyChannel({ analytics, channels, tracker, searches, youtube, myYoutube, now: deps.now });
  const optimize = createOptimize({ store, searches, channels, analytics, myChannel, now: deps.now });
  const audit = createChannelAudit({ store, youtube, channels, searches, analytics, myChannel, now: deps.now });
  const postingTimes = createPostingTimes({ store, channels, tracker, searches, analytics, myChannel, now: deps.now });
  const liveStats = createLiveStats({ store, youtube, channels, searches, analytics, myChannel, quota, stopAt: quotaWarnLevel(deps.env), everyChannel: accounts.everyChannel, now: deps.now });
  const life = createLife({ youtube, searches, analytics, optimize, now: deps.now });
  const milestones = createMilestones({ life, channels, liveStats, now: deps.now });
  const yearInReview = createYearInReview({ life, milestones, now: deps.now });
  const videoEditor = createVideoEditor({ store, analytics, myChannel, myYoutube, optimize, audit, fetch: deps.fetch, now: deps.now });
  const comments = createComments({ store, channels, analytics, myChannel, searches, youtube, myYoutube, now: deps.now });
  const drafts = createDrafts({ store, env: deps.env, analytics, channels, myYoutube, optimize, now: deps.now });
  const ai = createAiJobs({ store, now: deps.now, telegram, groq: createGroq(deps), shapes: SHAPES });
  const titleRuns = createTitleRuns({ store, ai, now: deps.now });
  const scripts = createScripts({ store, ai, now: deps.now });
  const ideas = createIdeas({ store, ai, tracker, now: deps.now });
  const analysis = createChannelAnalysis({ store, ai, channels, myChannel, analytics, now: deps.now });
  const forYou = createForYou({ store, youtube, keywords, ai, now: deps.now, channels });
  const competitors = createCompetitors({ store, channels, topics: forYou.topics });
  const videoHistory = createVideoHistory({ tracker, looks });
  const tags = createTags({ youtube, keywords });
  const rising = createRising({ store, youtube, now: deps.now });
  const blueprints = createBlueprints({ store, ai, now: deps.now });
  const hub = createHub({ ideas, rising, tracker, myChannel, analytics, channels, forYou, blueprints, now: deps.now });
  const coachFiles = createCoachFiles({ store, now: deps.now });
  const aiTools = createAiTools({ drafts, files: coachFiles, ai, titleRuns, scripts, ideas, analysis, blueprints, hub, forYou, youtube, channels, comments, myChannel, outlierSearch, tracker, keywords });
  const commentInsights = createCommentInsights({ store, ai, comments, youtube, channels, now: deps.now });
  const coachLookups = createCoachLookups({ analysis, audit, optimize, myChannel, analytics, tracker, outlierSearch, channels, forYou, competitors, keywords, rising, drafts, postingTimes, milestones, news: createYouTubeNews({ fetch: deps.fetch, now: deps.now }), now: deps.now });
  const frameNotes = createFrameNotes({ store, youtube, now: deps.now });
  const reports = createReports({ store, ai, lookups: coachLookups, analytics, channels, telegram, publicUrl, now: deps.now });
  const coachSkills = createCoachSkills({ store, now: deps.now }), coachShelf = createCoachShelf({ store, now: deps.now, isConnected: accounts.isConnected });
  /** The one way a video's texts change on YouTube: from its own page, or from a proposal I accepted. */
  async function publish(id: string, body: Record<string, unknown>) {
    const answer = await videoEditor.publish(id, body);
    if (answer.published) await feed.changed(id, answer.now).catch((err) => console.error(err)); // it is published all the same
    return answer;
  }
  const coachProposals = createCoachProposals({ store, myChannel, channels, drafts, scripts, publish, now: deps.now });
  const coach = createCoach({ store, analysis, proposals: coachProposals, ai, lookups: coachLookups, analytics, channels, optimize, tracker, searches, files: coachFiles, skills: coachSkills, shelf: coachShelf, now: deps.now });
  const appAccess = createAppAccess({ store, now: deps.now, mayUse: (email) => auth.userOf(email) !== null });
  const extensionKeys = createExtensionKeys({ store, now: deps.now, mayUse: (email) => auth.userOf(email) !== null });
  const extensionUnits = createExtensionUnits({ store, quota, youtube: (its) => createYouTube({ fetch: deps.fetch, apiKey: config.YOUTUBE_API_KEY, quota: its }), stopAt: quotaWarnLevel(deps.env), now: deps.now });
  const extensionBadges = createExtensionBadges({ store, searches, tracker, units: extensionUnits, now: deps.now });
  const extensionPanel = createExtensionPanel({ searches, tracker, keywords, badges: extensionBadges, units: extensionUnits, looks, now: deps.now });
  const extensionChannel = createExtensionChannel({ searches, tracker, channels, competitors, badges: extensionBadges, panel: extensionPanel, units: extensionUnits, now: deps.now });
  const extensionSearch = createExtensionSearch({
    searches, badges: extensionBadges, units: extensionUnits, now: deps.now,
    keywords: createKeywords({ store, youtube: extensionUnits.youtube, searches, fetch: deps.fetch, now: deps.now }), // its own, so that a score is paid from the extension's units
  });
  const appSignIn = createAppSignIn({ publicUrl, access: appAccess, who });
  const mcp = createMcp({
    signIn: appSignIn, tools: createMcpTools({ lookups: coachLookups, competitors, channels, ideas }),
    account: async (token) => { const email = await appAccess.emailOf(token), user = email === null ? null : auth.userOf(email); return user && accountOf(user); },
  });
  const feed = createFeed({ store, channels, tracker, competitors, rising, audit, analytics, milestones, youtube, now: deps.now });
  const jobs = createJobs({
    store, unitsSpent: () => youtube.unitsSpent() + myYoutube.unitsSpent(), channels, everyChannel: accounts.everyChannel, tracker, mostViewed, forYou, rising, optimize, ai, titleRuns, scripts, blueprints, analysis, commentInsights, dailyIdeas: () => ideas.nightly(() => aiTools.ideas({}, null)), alerts, analytics, feed, reports, telegram, now: deps.now,
    databaseBytes: deps.databaseBytes ?? (() => databaseBytes(store)),
  });

  const running = new Set<Promise<unknown>>();
  /** Goes on after the answer is sent; `close` and the Vercel function (server/vercel.ts) wait for it. */
  function later(work: Promise<unknown>) {
    const going: Promise<unknown> = work.catch((err) => console.error(err)).finally(() => running.delete(going));
    running.add(going);
  }
  const settled = async () => { while (running.size) await Promise.all(running); };

  /** Before a connection goes: takes over what YouTube and the AI have finished. */
  const beforeForget = async () => { await drafts.settle(); await blueprints.settle(); await analysis.settle(); await ideas.settle(); };
  /** What only a channel's connection gave goes with it. */
  async function forgetPrivate(tx: Queries, channelId: string) {
    for (const part of [ai, coach, reports, blueprints, analysis, videoEditor, drafts, feed]) await part.forgetPrivate(tx, channelId);
  }
  /** A channel somebody just connected has something to show at once: its videos and their counts, then its topics and ideas; and its analysis, when it has none yet. */
  const connected = (who: Account, isNew: boolean) => actAs(who, async () => {
    later(analysis.first());
    if (!isNew) return;
    const errors = await tracker.pollUploads(who.channel!.id).catch((err) => [String(err)]);
    if (errors.length) console.error(errors.join('\n')); // the hourly job reads them
    later(jobs.run('for-you'));
  });

  /** Outliers of the tracked channels; costs nothing. */
  const trackedOutliers = async (q: URLSearchParams) => listOutliers(await tracker.videos(), parseFilters(q));

  /** The Channels tab: channels for a phrase, else for my own topics. */
  async function discoverChannels(phrase: string) {
    const topics = phrase.trim() ? [] : (await forYou.topics()).topics;
    const query = phrase.trim() || topics.join('|');
    return { topics, ...(query ? await channels.searchByName(query) : { channels: [], searchesLeft: (await searches.limit()).left }) };
  }

  /** Who is signed in. On the laptop (no public address) there is no sign-in: the one person at the keyboard is the owner. */
  async function who(req: http.IncomingMessage, res: http.ServerResponse) {
    return auth.enabled ? auth.user(req, res) : { email: null, role: 'owner' as const };
  }
  const accountOf = (user: Someone) => (user.email === null ? accounts.here() : accounts.of(user.email, user.role === 'owner'));

  async function api(req: http.IncomingMessage, res: http.ServerResponse, url: URL) {
    guardApi(req, allowedHosts);
    if (req.method === 'POST' && url.pathname === '/api/extension/key') {
      res.setHeader('cache-control', 'no-store');
      return sendJson(res, 201, { key: await extensionKeys.finish(await readJson(req)) });
    }
    if (req.headers.authorization !== undefined) return forExtension(req, res, url, req.headers.authorization);
    const user = await who(req, res);
    if (!user) throw new UnauthorizedError('Sign in first.');
    return actAs(await accountOf(user), () => route(req, res, url, user));
  }

  /** A request with a key of the Chrome extension. Only the key counts: a sign-in sent along changes nothing. */
  async function forExtension(req: http.IncomingMessage, res: http.ServerResponse, url: URL, authorization: string) {
    const key = authorization.match(/^Bearer ([\w-]{43})$/)?.[1] ?? '', email = await extensionKeys.emailOf(key), user = email === null ? null : auth.userOf(email);
    if (!user) throw new UnauthorizedError('This extension is not connected any more.');
    if (req.method === 'DELETE' && url.pathname === '/api/extension/key') {
      await extensionKeys.end(key);
      return void res.writeHead(204).end();
    }
    if (!EXTENSION_MAY.some(([method, route]) => method === req.method && route.test(url.pathname))) throw new ForbiddenError('The extension may not do this.');
    return actAs(await accountOf(user), () => route(req, res, url, user));
  }

  /** Apps such as Claude and ChatGPT: signing in, and reading. */
  async function forApps(req: http.IncomingMessage, res: http.ServerResponse, url: URL) {
    guardHost(req, allowedHosts);
    if (url.pathname === '/mcp') return mcp(req, res, () => readText(req));
    if (!await appSignIn.handle(req, res, url, () => readText(req))) notFound(res);
  }

  /** One request to the API, for the account in `me()`: all it reads and changes is of that account's channel, or shared. */
  async function route(req: http.IncomingMessage, res: http.ServerResponse, url: URL, user: Someone) {
    const path = url.pathname;
    if (user.role !== 'owner' && OWNER_ONLY.some(([method, route]) => method === req.method && route.test(path))) {
      throw new ForbiddenError('Only the owner can do this.');
    }
    if (req.method === 'GET' && path === '/api/me') return sendJson(res, 200, { ...user, channel: await channels.shown() });
    if (req.method === 'GET' && path === '/api/team') return sendJson(res, 200, auth.team);
    if (req.method === 'POST' && path === '/api/ai/topics') return sendJson(res, 202, await forYou.askTopics(user.email));
    const aiTool = req.method === 'POST' && path.match(/^\/api\/ai\/([a-z-]+)$/)?.[1];
    if (aiTool && Object.hasOwn(aiTools, aiTool)) {
      return sendJson(res, 202, await aiTools[aiTool as keyof typeof aiTools](await readJson(req, MAX_AI_BODY), user.email));
    }
    const askedAbout = req.method === 'GET' && path.match(/^\/api\/ai\/(titles|description|tags|chapters)$/)?.[1];
    if (askedAbout) return sendJson(res, 200, { jobs: await ai.about(askedAbout, parseVideoInput(url.searchParams.get('video') ?? '')) });
    if (req.method === 'GET' && path === '/api/ai/video-review') {
      const draft = url.searchParams.get('draft');
      if (draft !== null && !/^\d{1,15}$/.test(draft)) throw new BadRequestError('draft must be the ID of a draft');
      return sendJson(res, 200, { jobs: draft === null ? await ai.about('video-review', parseVideoInput(url.searchParams.get('video') ?? '')) : await ai.about('video-review', draft, 'draft') });
    }
    if (req.method === 'GET' && path === '/api/ai/comment-replies') {
      const id = url.searchParams.get('id') ?? '';
      if (!COMMENT_ID.test(id)) throw new BadRequestError('id must be a comment');
      return sendJson(res, 200, { jobs: await ai.about('comment-replies', id, 'comment') });
    }
    if (req.method === 'GET' && path === '/api/ai/comment-scans') return sendJson(res, 200, await commentInsights.read(url.searchParams));
    if (req.method === 'POST' && path === '/api/ai/comment-scans') return sendJson(res, 202, await commentInsights.start(await readJson(req), user.email));
    if (req.method === 'POST' && path === '/api/ai/comment-labels') return await commentInsights.correct(await readJson(req)) ? void res.writeHead(204).end() : notFound(res);
    if (req.method === 'GET' && path === '/api/ai/title-runs') return sendJson(res, 200, await titleRuns.list(url.searchParams));
    const titleRun = req.method === 'POST' && path.match(/^\/api\/ai\/title-runs\/(\d{1,15})\/favourites$/);
    if (titleRun) {
      if (!(await titleRuns.favour(Number(titleRun[1]), await readJson(req)))) return notFound(res);
      res.writeHead(204).end();
      return;
    }
    if (req.method === 'GET' && path === '/api/ai/chats') return sendJson(res, 200, await coachShelf.chats(url.searchParams));
    if (req.method === 'POST' && path === '/api/ai/chats') return sendJson(res, 202, await coach.say(null, await readJson(req), user.email));
    if (req.method === 'GET' && path === '/api/ai/chats/picks') return sendJson(res, 200, await coach.find(url.searchParams));
    const chat = path.match(/^\/api\/ai\/chats\/(\d{1,15})(\/stop|\/again|\/searches|\/proposals|\/details|\/share)?$/);
    if (chat) {
      const id = Number(chat[1]), route = `${req.method} ${chat[2] ?? ''}`;
      const did = route === 'DELETE ' ? await coach.remove(id) : route === 'POST /details' ? await coachShelf.change(id, await readJson(req))
        : route === 'POST /share' ? await coachShelf.share(id, await readJson(req)) : route === 'DELETE /share' ? await coachShelf.unshare(id) : null;
      if (did) return void res.writeHead(204).end();
      const found = route === 'GET ' ? await coach.read(id) : route === 'POST ' ? await coach.say(id, await readJson(req), user.email) : route === 'POST /stop' ? await coach.stop(id)
        : route === 'POST /again' ? await coach.again(id) : route === 'POST /searches' ? await coach.allow(id, await readJson(req))
        : route === 'POST /proposals' ? await coach.decide(id, await readJson(req)) : null;
      return found ? sendJson(res, 200, found) : notFound(res);
    }
    if (req.method === 'POST' && path === '/api/ai/chat-files') return sendJson(res, 201, await coachFiles.add(await readJson(req, MAX_FILE_BODY)));
    if (path === '/api/ai/chat-projects' && req.method === 'GET') return sendJson(res, 200, await coachShelf.projects());
    if (path === '/api/ai/chat-projects' && req.method === 'POST') return sendJson(res, 201, await coachShelf.addProject(await readJson(req)));
    if (path === '/api/ai/chat-skills' && req.method === 'GET') return sendJson(res, 200, await coachSkills.list());
    if (path === '/api/ai/chat-skills' && req.method === 'POST') return sendJson(res, 201, await coachSkills.add(await readJson(req)));
    const shelf = path.match(/^\/api\/ai\/chat-(files|projects|skills)\/(\d{1,15})(\/versions)?$/);
    if (shelf) {
      const id = Number(shelf[2]), route = `${req.method} ${shelf[1]}${shelf[3] ?? ''}`;
      if (route === 'GET skills/versions') return sendJson(res, 200, await coachSkills.versions(id));
      if (route === 'POST skills') {
        const skill = await coachSkills.change(id, await readJson(req));
        return skill ? sendJson(res, 200, skill) : notFound(res);
      }
      const did = route === 'DELETE files' ? await coachFiles.remove(id) : route === 'POST projects' ? await coachShelf.renameProject(id, await readJson(req))
        : route === 'DELETE projects' ? await coachShelf.removeProject(id) : route === 'DELETE skills' ? await coachSkills.remove(id) : false;
      return did ? void res.writeHead(204).end() : notFound(res);
    }
    if (req.method === 'GET' && path === '/api/ai/ideas') return sendJson(res, 200, await ideas.list(url.searchParams));
    const idea = req.method === 'POST' && path.match(/^\/api\/ai\/ideas\/(\d{1,15})$/);
    if (idea) {
      if (!(await ideas.mark(Number(idea[1]), await readJson(req)))) return notFound(res);
      res.writeHead(204).end();
      return;
    }
    if (req.method === 'GET' && path === '/api/ai/analysis') return sendJson(res, 200, await analysis.read());
    if (req.method === 'POST' && path === '/api/ai/analysis') return sendJson(res, 202, await analysis.start(user.email));
    if (req.method === 'POST' && path === '/api/ai/analysis/lines') return sendJson(res, 201, await analysis.add(await readJson(req)));
    const analysisLine = req.method === 'POST' && path.match(/^\/api\/ai\/analysis\/lines\/(\d{1,15})$/);
    if (analysisLine) {
      const found = await analysis.change(Number(analysisLine[1]), await readJson(req));
      return found ? sendJson(res, 200, found) : notFound(res);
    }
    if (req.method === 'GET' && path === '/api/ai/reports') return sendJson(res, 200, await reports.all());
    if (req.method === 'POST' && path === '/api/ai/reports') return sendJson(res, 201, await reports.add(await readJson(req), user.email));
    const report = path.match(/^\/api\/ai\/reports\/(\d{1,15})(\/run|\/pause)?$/);
    if (report) {
      const id = Number(report[1]), route = `${req.method} ${report[2] ?? ''}`;
      if (route === 'DELETE ' && await reports.remove(id)) return void res.writeHead(204).end();
      const found = route === 'GET ' ? await reports.read(id, url.searchParams) : route === 'POST ' ? await reports.change(id, await readJson(req))
        : route === 'POST /run' ? await reports.runNow(id, user.email) : route === 'POST /pause' ? await reports.pause(id, await readJson(req)) : null;
      return found ? sendJson(res, 200, found) : notFound(res);
    }
    if (req.method === 'GET' && path === '/api/ai/create') return sendJson(res, 200, await hub.read());
    if (req.method === 'GET' && path === '/api/ai/blueprints') return sendJson(res, 200, await blueprints.list(url.searchParams));
    const blueprint = path.match(/^\/api\/ai\/blueprints\/(\d{1,15})$/);
    if (blueprint) {
      const id = Number(blueprint[1]);
      if (req.method === 'DELETE' && await blueprints.remove(id)) {
        res.writeHead(204).end();
        return;
      }
      const found = req.method === 'GET' ? await blueprints.read(id) : req.method === 'POST' ? await blueprints.save(id, await readJson(req, MAX_AI_BODY)) : null;
      return found ? sendJson(res, 200, found) : notFound(res);
    }
    if (req.method === 'GET' && path === '/api/ai/scripts') return sendJson(res, 200, await scripts.list(url.searchParams));
    const script = path.match(/^\/api\/ai\/scripts\/(\d{1,15})(?:\/(change|versions)(?:\/(\d{1,9}))?)?$/);
    if (script) {
      const id = Number(script[1]), route = `${req.method} ${script[2] ?? ''}${script[3] ? '/n' : ''}`;
      if (route === 'DELETE ' || route === 'DELETE change') {
        if (!(await (script[2] ? scripts.dropChange(id) : scripts.remove(id)))) return notFound(res);
        res.writeHead(204).end();
        return;
      }
      const found = route === 'GET ' ? await scripts.read(id) : route === 'POST versions' ? await scripts.save(id, await readJson(req, MAX_AI_BODY)) : null;
      if (found) return sendJson(res, 200, found);
      const old = route === 'GET versions/n' ? await scripts.textOf(id, Number(script[3])) : null;
      return old === null ? notFound(res) : sendJson(res, 200, { text: old });
    }
    const style = path.match(/^\/api\/ai\/styles(?:\/(\d{1,15}))?$/);
    if (style) {
      const id = style[1] ? Number(style[1]) : null;
      if (req.method === 'GET' && id === null) return sendJson(res, 200, { styles: await scripts.profiles() });
      if (req.method === 'POST') {
        const saved = await scripts.setProfile(id, await readJson(req));
        return saved ? sendJson(res, id === null ? 201 : 200, saved) : notFound(res);
      }
      if (req.method === 'DELETE' && id !== null && await scripts.removeProfile(id)) {
        res.writeHead(204).end();
        return;
      }
      return notFound(res);
    }
    if (req.method === 'GET' && path === '/api/ai/worker') return sendJson(res, 200, await ai.worker());
    const aiJob = req.method === 'GET' && path.match(/^\/api\/ai\/jobs\/(\d{1,15})$/);
    if (aiJob) {
      const job = await ai.read(Number(aiJob[1]));
      return job ? sendJson(res, 200, job) : notFound(res);
    }
    if (req.method === 'GET' && path === '/api/reviews') return sendJson(res, 200, await frameNotes.list());
    if (req.method === 'POST' && path === '/api/reviews') return sendJson(res, 201, await frameNotes.add(await readJson(req)));
    const review = path.match(/^\/api\/reviews\/(\d{1,15})(?:\/(share|versions|notes)(?:\/(\d{1,15})(\/picture)?)?)?$/);
    if (review) {
      const id = Number(review[1]), part = Number(review[3]), route = `${req.method} ${review[2] ?? ''}${review[3] ? '/n' : ''}${review[4] ?? ''}`;
      if (route === 'DELETE ') return await frameNotes.remove(id) ? void res.writeHead(204).end() : notFound(res);
      if (route === 'GET notes/n/picture') {
        const picture = await frameNotes.pictureOf(id, part);
        return picture ? sendPicture(res, picture) : notFound(res);
      }
      const added = route === 'POST versions' ? await frameNotes.addVersion(id, await readJson(req)) : route === 'POST notes' ? await frameNotes.addNote(id, await readJson(req, MAX_AI_BODY)) : null;
      if (added) return sendJson(res, 201, added);
      const found = route === 'GET ' ? await frameNotes.read(id) : route === 'POST ' ? await frameNotes.rename(id, await readJson(req)) : route === 'DELETE versions/n' ? await frameNotes.removeVersion(id, part)
        : route === 'POST notes/n' ? await frameNotes.changeNote(id, part, await readJson(req)) : route === 'DELETE notes/n' ? await frameNotes.removeNote(id, part)
        : route === 'POST share' ? await frameNotes.share(id, await readJson(req)) : route === 'DELETE share' ? await frameNotes.unshare(id) : null;
      return found ? sendJson(res, 200, found) : notFound(res);
    }
    if (req.method === 'GET' && path === '/api/apps') return sendJson(res, 200, { address: appSignIn.resource, apps: await appAccess.list(user.email ?? '') });
    const app = req.method === 'DELETE' && path.match(/^\/api\/apps\/(\d{1,15})$/);
    if (app) return await appAccess.remove(user.email ?? '', Number(app[1])) ? void res.writeHead(204).end() : notFound(res);
    if (req.method === 'GET' && path === '/api/extension') return sendJson(res, 200, { version: VERSION, keys: await extensionKeys.list(user.email ?? ''), badges: await extensionUnits.units() });
    if (req.method === 'GET' && path === '/api/extension/me') return sendJson(res, 200, { email: user.email, channel: await channels.shown(), version: VERSION, badges: await extensionUnits.units() });
    if (req.method === 'GET' && path === '/api/extension/toolbar') return sendJson(res, 200, { stats: await liveStats.read(), newCards: await feed.newCards() } satisfies Toolbar);
    if (req.method === 'POST' && path === '/api/extension/videos') return sendJson(res, 200, await extensionBadges.videos(await readJson(req)));
    if (req.method === 'POST' && path === '/api/extension/video') return sendJson(res, 200, await extensionPanel.video(await readJson(req)));
    if (req.method === 'POST' && path === '/api/extension/channel') return sendJson(res, 200, await extensionChannel.page(await readJson(req)));
    if (req.method === 'POST' && path === '/api/extension/channel/videos') return sendJson(res, 200, await extensionChannel.batch(await readJson(req)));
    if (req.method === 'POST' && path === '/api/extension/channel/similar') return sendJson(res, 200, await extensionChannel.similar(await readJson(req)));
    if (req.method === 'POST' && path === '/api/extension/score') return sendJson(res, 200, await extensionBadges.score(await readJson(req)));
    if (req.method === 'POST' && path === '/api/extension/results') return sendJson(res, 200, await extensionSearch.results(await readJson(req)));
    if (req.method === 'POST' && path === '/api/extension/search') return sendJson(res, 200, await extensionSearch.look(await readJson(req)));
    if (req.method === 'POST' && path === '/api/extension/search/score') return sendJson(res, 200, await extensionSearch.score(await readJson(req)));
    if (req.method === 'POST' && path === '/api/extension/limit') return sendJson(res, 200, { badges: await extensionUnits.setLimit(await readJson(req)) });
    if (req.method === 'POST' && path === '/api/extension/connect') return sendJson(res, 201, { code: await extensionKeys.begin(user.email ?? '', await readJson(req), req.headers['user-agent'] ?? '') });
    const extensionKey = req.method === 'DELETE' && path.match(/^\/api\/extension\/keys\/(\d{1,15})$/);
    if (extensionKey) return await extensionKeys.remove(user.email ?? '', Number(extensionKey[1])) ? void res.writeHead(204).end() : notFound(res);
    if (req.method === 'POST' && path === '/api/logout') {
      await auth.logout(req, res);
      res.writeHead(204).end();
      return;
    }
    if (req.method === 'GET' && path === '/api/quota') return sendJson(res, 200, await quota.status());
    if (req.method === 'GET' && path === '/api/channels') return sendJson(res, 200, await channels.list());
    if (req.method === 'GET' && path === '/api/competitors') return sendJson(res, 200, await competitors.compared((url.searchParams.get('ids') ?? '').split(',').filter(Boolean)));
    if (req.method === 'GET' && path === '/api/competitors/pair') return sendJson(res, 200, await competitors.pair(url.searchParams.get('with') ?? ''));
    if (req.method === 'GET' && path === '/api/setup') return sendJson(res, 200, await competitors.setup());
    if (req.method === 'POST' && path === '/api/settings/setup') return sendJson(res, 200, await competitors.skipSetup((await readJson(req)).skipped));
    if (req.method === 'GET' && path === '/api/channels/lookup') return sendJson(res, 200, await channels.lookUp(url.searchParams.get('input') ?? ''));
    if (req.method === 'GET' && path === '/api/channels/search') return sendJson(res, 200, await channels.searchByName(url.searchParams.get('q') ?? ''));
    if (req.method === 'GET' && path === '/api/channels/discover') return sendJson(res, 200, await discoverChannels(url.searchParams.get('q') ?? ''));
    if (req.method === 'GET' && path === '/api/channels/breakout') return sendJson(res, 200, await breakout());
    if (req.method === 'GET' && path === '/api/channels/suggested') return sendJson(res, 200, await competitors.suggested());
    if ((req.method === 'POST' || req.method === 'DELETE') && path === '/api/channels/suggested/dismissed') {
      if (req.method === 'POST') await competitors.dismiss((await readJson(req)).id);
      else await competitors.restore(url.searchParams.get('id'));
      res.writeHead(204).end();
      return;
    }
    if (req.method === 'GET' && path === '/api/videos') {
      const sort = url.searchParams.get('sort') ?? 'views';
      if (sort !== 'views' && sort !== 'vph' && sort !== 'newest') throw new BadRequestError('sort must be views, vph or newest');
      const days = url.searchParams.get('days');
      if (days && !/^\d{1,4}$/.test(days)) throw new BadRequestError('days must be a whole number');
      const videos = await tracker.listVideos({
        sort, channelId: url.searchParams.get('channel') ?? undefined, channelIds: url.searchParams.get('channels')?.split(','),
        since: days ? new Date(deps.now().getTime() - Number(days) * 86_400_000).toISOString() : undefined,
      });
      return sendJson(res, 200, { videos });
    }
    if (req.method === 'GET' && path === '/api/outliers') return sendJson(res, 200, await trackedOutliers(url.searchParams));
    if (req.method === 'GET' && path === '/api/outliers/search') {
      const q = url.searchParams;
      const phrase = q.get('q');
      const filters = parseFilters(q);
      if (!filters.kind) throw new BadRequestError('kind must be video or short');
      return sendJson(res, 200, phrase === null ? await trackedOutliers(q) : await outlierSearch.search(phrase, filters, q.get('exact') === '1'));
    }
    if (req.method === 'GET' && path === '/api/outliers/similar') return sendJson(res, 200, await outlierSearch.similar(parseVideoInput(url.searchParams.get('video') ?? '')));
    if (req.method === 'GET' && path === '/api/trending') return sendJson(res, 200, await mostViewed.trending(parseMostViewedQuery(url.searchParams, 'score')));
    if (req.method === 'GET' && path === '/api/most-viewed') return sendJson(res, 200, await mostViewed.list(parseMostViewedQuery(url.searchParams)));
    if (path === '/api/settings/niche-keywords' && req.method === 'GET') return sendJson(res, 200, { keywords: await mostViewed.nicheKeywords() });
    if (path === '/api/settings/niche-keywords' && req.method === 'POST') {
      return sendJson(res, 200, { keywords: await mostViewed.setNicheKeywords((await readJson(req)).keywords) });
    }
    if (req.method === 'GET' && path === '/api/videos/details') return sendJson(res, 200, await videoHistory.details(url.searchParams.get('ids') ?? ''));
    const history = req.method === 'GET' && path.match(/^\/api\/videos\/([\w-]{11})\/history$/);
    if (history) return sendJson(res, 200, await videoHistory.history(history[1], url.searchParams.get('period') ?? 'all'));
    const changed = req.method === 'GET' && path.match(/^\/api\/videos\/([\w-]{11})\/changes$/);
    if (changed) return sendJson(res, 200, await videoHistory.changes(changed[1]));
    const aboutMe = req.method === 'GET' && path.match(/^\/api\/my-channel\/(analytics|traffic|video-numbers|curve|videos|comments|audience)$/);
    if (aboutMe) return sendJson(res, 200, await myChannel[aboutMe[1] as Exclude<keyof typeof myChannel, 'transcript' | 'trafficVideos' | 'publicVideos' | 'allVideos' | 'forEdit' | 'asMe'>](url.searchParams));
    if (req.method === 'GET' && path === '/api/optimize/videos') return sendJson(res, 200, await optimize.list());
    if (req.method === 'POST' && path === '/api/optimize/videos/refresh') return sendJson(res, 200, await optimize.refresh());
    const movedVideo = req.method === 'POST' && path.match(/^\/api\/optimize\/videos\/([\w-]{11})\/type$/);
    if (movedVideo) return sendJson(res, 200, await optimize.move(movedVideo[1], (await readJson(req)).type));
    const myVideo = path.match(/^\/api\/optimize\/videos\/([\w-]{11})(\/publish|\/thumbnail|\/schedule|\/history)?$/);
    if (req.method === 'GET' && myVideo && !myVideo[2]) return sendJson(res, 200, await videoEditor.open(myVideo[1]));
    if (req.method === 'GET' && myVideo?.[2] === '/history') return sendJson(res, 200, await videoEditor.history(myVideo[1]));
    if (req.method === 'POST' && myVideo?.[2] === '/publish') return sendJson(res, 200, await publish(myVideo[1], await readJson(req)));
    if (req.method === 'POST' && myVideo?.[2] === '/thumbnail') return sendJson(res, 200, await videoEditor.publishThumbnail(myVideo[1], await readJson(req, MAX_PICTURE_BODY)));
    if (req.method === 'POST' && myVideo?.[2] === '/schedule') return sendJson(res, 200, await videoEditor.reschedule(myVideo[1], await readJson(req)));
    const oldPicture = req.method === 'GET' && path.match(/^\/api\/optimize\/videos\/([\w-]{11})\/history\/(\d{1,15})\/picture$/);
    if (oldPicture) return sendPicture(res, await videoEditor.oldPicture(oldPicture[1], Number(oldPicture[2])));
    if (req.method === 'GET' && path === '/api/live-stats') return sendJson(res, 200, await liveStats.read());
    if (req.method === 'POST' && path === '/api/settings/live-stats') return sendJson(res, 200, await liveStats.setDisplay(await readJson(req)));
    if (req.method === 'GET' && path === '/api/best-time') return sendJson(res, 200, await postingTimes.read()); // the extension reads it too
    if (req.method === 'GET' && path === '/api/milestones') return sendJson(res, 200, await milestones.read()); // the Feed and the extension read it too
    if (req.method === 'GET' && path === '/api/year') return sendJson(res, 200, await yearInReview.read(url.searchParams));
    if (req.method === 'GET' && path === '/api/feed') return sendJson(res, 200, await feed.read());
    if (req.method === 'POST' && path === '/api/feed/seen') {
      await feed.see(await readJson(req));
      res.writeHead(204).end();
      return;
    }
    const card = (req.method === 'POST' || req.method === 'DELETE') && path.match(/^\/api\/feed\/cards\/(\d{1,15})\/dismissed$/);
    if (card) {
      if (!(await feed.dismiss(Number(card[1]), req.method === 'POST'))) return notFound(res);
      res.writeHead(204).end();
      return;
    }
    if (req.method === 'GET' && path === '/api/audit') return sendJson(res, 200, await audit.read(url.searchParams.get('channel') ?? ''));
    if (req.method === 'POST' && path === '/api/audit/refresh') return sendJson(res, 200, await audit.read(String((await readJson(req)).channel ?? ''), true));
    if (req.method === 'GET' && path === '/api/comments') return sendJson(res, 200, await comments.page(url.searchParams));
    if (req.method === 'GET' && path === '/api/comments/kept') return sendJson(res, 200, await comments.kept()); // the extension reads it too
    if (path === '/api/comments/saved') {
      if (req.method === 'GET') return sendJson(res, 200, await comments.saved());
      if (req.method === 'POST') return sendJson(res, 200, await comments.save(await readJson(req)));
      if (req.method === 'DELETE') return sendJson(res, 200, await comments.unsave(url.searchParams.get('id') ?? ''));
    }
    const template = path.match(/^\/api\/comments\/templates(?:\/(\d{1,15}))?$/);
    if (template && req.method === 'POST') return sendJson(res, 200, await comments.setTemplate(template[1] ? Number(template[1]) : null, await readJson(req)));
    if (template?.[1] && req.method === 'DELETE') return sendJson(res, 200, await comments.removeTemplate(Number(template[1])));
    const oneComment = path.match(/^\/api\/comments\/([\w.-]{1,100})\/(replies|reply)$/);
    if (oneComment?.[2] === 'replies' && req.method === 'GET') return sendJson(res, 200, await comments.replies(oneComment[1]));
    if (oneComment?.[2] === 'reply' && req.method === 'POST') {
      const answer = await comments.reply(oneComment[1], await readJson(req));
      await feed.answered(oneComment[1]).catch((err) => console.error(err)); // it is on YouTube all the same
      return sendJson(res, 200, answer);
    }
    if (req.method === 'GET' && path === '/api/drafts') return sendJson(res, 200, await drafts.list());
    if (req.method === 'POST' && path === '/api/drafts') return sendJson(res, 201, await drafts.save(null, await readJson(req)));
    const draft = path.match(/^\/api\/drafts\/(\d{1,15})(\/picture|\/upload|\/upload\/check|\/upload\/finish|\/upload\/stop)?$/);
    if (draft) {
      const id = Number(draft[1]), route = `${req.method} ${draft[2] ?? ''}`;
      if (route === 'GET /picture') return sendPicture(res, await drafts.picture(id));
      if (route === 'POST ') return sendJson(res, 200, await drafts.save(id, await readJson(req)));
      if (route === 'POST /picture') return sendJson(res, 200, await drafts.setPicture(id, await readJson(req, MAX_PICTURE_BODY)));
      if (route === 'POST /upload') return sendJson(res, 200, await drafts.start(id, await readJson(req), pageOrigin(req)));
      if (route === 'POST /upload/check') return sendJson(res, 200, await drafts.check(id));
      if (route === 'POST /upload/finish') return sendJson(res, 200, await drafts.finish(id));
      if (route === 'POST /upload/stop') return sendJson(res, 200, await drafts.stop(id));
      if (route === 'DELETE ') {
        await drafts.remove(id);
        await ai.forget('video-review', String(id), 'draft');
        res.writeHead(204).end();
        return;
      }
    }
    const captionsOf = req.method === 'GET' && path.match(/^\/api\/videos\/([\w-]{11})\/transcript$/);
    if (captionsOf) return sendJson(res, 200, await myChannel.transcript(captionsOf[1]));
    const videoMatch = req.method === 'GET' && path.match(/^\/api\/videos\/([\w-]+)$/);
    if (videoMatch) {
      const video = await tracker.getVideo(videoMatch[1]);
      return video ? sendJson(res, 200, video) : notFound(res);
    }
    if (req.method === 'GET' && path === '/api/keywords/saved') return sendJson(res, 200, { keywords: await keywords.saved() });
    if (req.method === 'POST' && path === '/api/keywords/saved') {
      const { keyword } = await readJson(req);
      const saved = typeof keyword === 'string' ? await keywords.save(keyword) : null;
      if (!saved) throw new BadRequestError('Send { "keyword": "<the keyword>" }');
      return sendJson(res, 201, { keyword: saved });
    }
    if (req.method === 'DELETE' && path === '/api/keywords/saved') {
      if (!(await keywords.unsave(url.searchParams.get('keyword') ?? ''))) return notFound(res);
      res.writeHead(204).end();
      return;
    }
    if (req.method === 'GET' && path === '/api/keywords/for-you') return sendJson(res, 200, await forYou.page());
    if (req.method === 'POST' && path === '/api/keywords/for-you/run') {
      mustHaveChannel();
      const { status, detail } = await jobs.run('for-you', user.email);
      return sendJson(res, 200, { status, detail, ...(await forYou.page()) });
    }
    if (req.method === 'POST' && path === '/api/settings/topics') return sendJson(res, 200, await forYou.setTopics((await readJson(req)).topics));
    if (req.method === 'GET' && path === '/api/keywords/rising') {
      return sendJson(res, 200, await rising.page(parseRisingQuery(url.searchParams)));
    }
    if (req.method === 'GET' && path === '/api/keywords/trend') {
      const q = url.searchParams.get('q') ?? '';
      if (!q.trim()) throw new BadRequestError('Type a keyword (?q=...)');
      return sendJson(res, 200, await rising.trend(q));
    }
    if (req.method === 'GET' && path === '/api/keywords/trending') return sendJson(res, 200, await rising.trending());
    if (req.method === 'GET' && path === '/api/keywords/list') {
      const q = url.searchParams.get('q') ?? '';
      if (!q.trim()) throw new BadRequestError('Type a keyword (?q=...)');
      return sendJson(res, 200, await keywords.list(q, url.searchParams.get('tab') ?? ''));
    }
    if (req.method === 'GET' && path === '/api/keywords/bulk') return sendJson(res, 200, await keywords.bulk(url.searchParams.getAll('terms')));
    if (req.method === 'POST' && path === '/api/keywords/bulk') return sendJson(res, 200, await keywords.scoreBulk(await readJson(req)));
    if (req.method === 'GET' && path === '/api/keywords/limit') return sendJson(res, 200, await searches.limit());
    if (req.method === 'GET' && path === '/api/keywords') {
      const q = url.searchParams.get('q') ?? '';
      if (!q.trim()) throw new BadRequestError('Type a keyword (?q=...)');
      return sendJson(res, 200, await keywords.search(q));
    }
    if (req.method === 'GET' && path === '/api/rank') {
      const videoId = parseVideoInput(url.searchParams.get('video') ?? '');
      const keyword = url.searchParams.get('keyword') ?? '';
      if (!keyword.trim()) throw new BadRequestError('Type a keyword to check.');
      return sendJson(res, 200, await keywords.rank(videoId, keyword));
    }
    if (req.method === 'GET' && path === '/api/tags') return sendJson(res, 200, await tags.extract(parseVideoInput(url.searchParams.get('video') ?? '')));
    if (req.method === 'POST' && path === '/api/tags/ranked') return sendJson(res, 200, { tags: await keywords.rankTags((await readJson(req)).tags) });
    if (req.method === 'GET' && path === '/api/tags.csv') {
      const found = await tags.extract(parseVideoInput(url.searchParams.get('video') ?? ''));
      return sendCsv(res, `${found.videoId}-tags.csv`, [['tag', 'overall score'], ...found.tags.map((t) => [t.tag, String(t.score ?? '')])]);
    }
    if (req.method === 'GET' && path === '/api/analytics/connect') return analytics.connect(res);
    if (req.method === 'GET' && path === '/api/analytics/callback') return analytics.callback(req, res, url, { prepare: beforeForget, forget: forgetPrivate, connected });
    if (req.method === 'GET' && path === '/api/analytics/connection') return sendJson(res, 200, await analytics.connection());
    if (req.method === 'DELETE' && path === '/api/analytics/connection') {
      await beforeForget();
      await analytics.disconnect(forgetPrivate);
      res.writeHead(204).end();
      return;
    }
    if (req.method === 'GET' && path === '/api/keywords/top-search-terms') {
      const days = Number(url.searchParams.get('days') ?? DEFAULT_PERIOD);
      if (!(PERIODS as readonly number[]).includes(days)) throw new BadRequestError('days must be 7, 28 or 90');
      return sendJson(res, 200, await analytics.topSearchTerms(days));
    }
    if (req.method === 'GET' && path === '/api/jobs') return sendJson(res, 200, { runs: await jobs.recentRuns() });
    const tagsMatch = req.method === 'GET' && path.match(/^\/api\/channels\/([\w-]+)\/tags\.csv$/);
    if (tagsMatch) {
      const channel = (await channels.list()).channels.find((c) => c.id === tagsMatch[1]);
      if (!channel) return notFound(res);
      const name = (channel.handle || channel.id).replace(/[^\w.-]/g, '') + '-tags.csv';
      return sendCsv(res, name, [['tag', 'videos'], ...(await tracker.channelTags(channel.id)).map((t) => [t.tag, String(t.videos)])]);
    }
    if (req.method === 'POST' && path === '/api/channels') {
      const { input } = await readJson(req);
      if (typeof input !== 'string') throw new BadRequestError('Send { "input": "<URL, @handle or channel ID>" }');
      const result = await channels.add(input);
      return sendJson(res, result.status === 'added' ? 201 : 200, result);
    }
    if (req.method === 'POST' && path === '/api/channels/bulk') {
      const { text } = await readJson(req);
      if (typeof text !== 'string') throw new BadRequestError('Send { "text": "<one channel per line>" }');
      return sendJson(res, 200, await channels.addMany(text));
    }
    const removeMatch = req.method === 'DELETE' && path.match(/^\/api\/channels\/([\w-]+)$/);
    if (removeMatch) {
      if (!(await channels.remove(removeMatch[1]))) return notFound(res);
      res.writeHead(204).end();
      return;
    }
    notFound(res);
  }

  /** A review I shared: its page and drawings, and notes of whoever has the link. */
  async function sharedReview(req: http.IncomingMessage, res: http.ServerResponse, path: string) {
    const [, token, part, note] = path.match(/^\/shared\/review\/([\w-]{43})(?:\/(notes|pictures\/(\d{1,15})))?$/) ?? [];
    if (req.method === 'POST' && part === 'notes') {
      guardApi(req, allowedHosts);
      const made = await frameNotes.visitorNote(token, await readJson(req));
      return made ? sendJson(res, 201, made) : sendJson(res, 404, { error: 'This review is no longer shared.' });
    }
    if (req.method !== 'GET' || part === 'notes') return notFound(res);
    if (!note) return sendSharedReview(res, token ? await frameNotes.shared(token) : null);
    const picture = await frameNotes.sharedPicture(token, Number(note));
    return picture ? sendPicture(res, picture) : notFound(res);
  }

  /** Answers one request: the laptop server and the Vercel function (server/vercel.ts) both call it. */
  function handle(req: http.IncomingMessage, res: http.ServerResponse) {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (path.startsWith('/auth/')) {
      if (req.method === 'POST') {
        try { guardApi(req, allowedHosts); } catch (err) { return sendError(res, err); }
      }
      return void auth.handle(req, res, new URL(req.url ?? '/', 'http://localhost'), () => readJson(req))
        .then((handled) => { if (!handled) notFound(res); })
        .catch((err) => sendError(res, err));
    }
    // The pages anybody may open without an account: a chat or a review I shared (server/shared-page.ts).
    const link = req.method === 'GET' && path.match(/^\/shared\/([\w-]{43})$/);
    if (link) return void coachShelf.shared(link[1]).then((chat) => sendSharedChat(res, chat)).catch((err) => sendError(res, err));
    if (path.startsWith('/shared/review/')) return void sharedReview(req, res, path).catch((err) => sendError(res, err));
    if (path.startsWith('/shared/')) return sendSharedChat(res, null);
    if (path === '/mcp' || path.startsWith('/oauth/') || path.startsWith('/.well-known/oauth-')) return void forApps(req, res, new URL(req.url ?? '/', 'http://localhost')).catch((err) => sendError(res, err));
    if (path.startsWith('/api/')) return void api(req, res, new URL(req.url ?? '/', 'http://localhost')).catch((err) => sendError(res, err));
    const webRoot = deps.webRoot;
    if (req.method === 'GET' && webRoot) {
      return void (async () => {
        // The sign-in page's fonts are public, like every static file on Vercel.
        if (auth.enabled && !/^\/fonts\/[\w-]+\.ttf$/.test(path)) {
          const user = await auth.user(req, res), isPage = path === '/' || path === '/index.html';
          if (!user) return isPage ? auth.signInPage(res) : sendJson(res, 401, { error: 'Sign in first.' });
          if (isPage && appSignIn.goOn(req, res)) return;
          // The first visit of an account without a channel goes straight on to Google's permission page.
          const isOwner = user.role === 'owner';
          if (isPage && !analytics.blocked() && await accounts.firstTime(user.email, isOwner)) {
            return actAs({ key: user.email, owner: isOwner, channel: null }, () => analytics.connect(res, { straightOn: true }));
          }
        }
        await sendStatic(res, webRoot, path);
      })().catch((err) => sendError(res, err));
    }
    notFound(res);
  }
  const server = http.createServer(handle);

  return {
    server,
    handle,
    quota,
    ai,
    jobs,
    liveStats,
    /** Every 15 minutes: my videos' views, and reports the AI has finished. */
    live: async () => { await jobs.settleReports(); return liveStats.check(); },
    store,
    settled,
    close: () => new Promise<void>((resolve) => server.close(() => resolve(settled().then(() => store.close())))),
  };
}
