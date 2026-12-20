import { readFile } from 'node:fs/promises';
import http from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { ChannelNotFoundError, createChannels, InputError } from './channels.ts';
import { createAlerts, createTelegram } from './alerts.ts';
import { createAnalytics } from './analytics.ts';
import { DEFAULT_PERIOD, PERIODS } from './analytics-periods.ts';
import { createAuth, sendPage } from './auth.ts';
import { databaseUrl, loadConfig, LOCAL_HOSTS, previewHosts, quotaWarnLevel, serverSettings } from './config.ts';
import { toCsv } from './csv.ts';
import { createForYou } from './for-you.ts';
import { createGroq } from './groq.ts';
import { createJobs } from './jobs.ts';
import { createKeywords, NOT_CONNECTED } from './keywords.ts';
import { createMostViewed, parseMostViewedQuery } from './most-viewed.ts';
import { listOutliers, parseFilters } from './outliers.ts';
import { createOutlierSearch } from './outlier-search.ts';
import { createRising, parseRisingQuery } from './rising.ts';
import { createQuotaLedger, QuotaExceededError } from './quota.ts';
import { createSearches, SearchLimitError } from './searches.ts';
import { databaseBytes, openStore } from './store.ts';
import { createTags, parseVideoInput, VideoNotFoundError } from './tags.ts';
import { createTracker } from './tracker.ts';
import { createVidiq, VidiqError } from './vidiq.ts';
import { createVidiqChannels } from './vidiq-channels.ts';
import { createVidiqHistory } from './vidiq-history.ts';
import { createMyChannel } from './vidiq-my-channel.ts';
import { createVidiqAi } from './vidiq-ai.ts';
import { createVidiqAccount } from './vidiq-account.ts';
import { createVidiqPages } from './vidiq-pages.ts';
import { createVidiqTopics } from './vidiq-topics.ts';
import { createVidiqVideos } from './vidiq-videos.ts';
import { createYouTube, YouTubeError } from './youtube.ts';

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
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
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

class BadRequestError extends Error {}

class ForbiddenError extends Error {}
class UnauthorizedError extends Error {}
class UnsupportedMediaError extends Error {}

/**
 * Routes that change what the whole team tracks. Only OWNER_EMAIL may call them; members view and search
 * (vidIQ's team model: an admin plus members). Later settings routes belong in this list too.
 */
const OWNER_ONLY: ReadonlyArray<readonly [method: string, path: RegExp]> = [
  ['POST', /^\/api\/channels$/],
  ['POST', /^\/api\/channels\/bulk$/],
  ['DELETE', /^\/api\/channels\/[^/]+$/],
  ['GET', /^\/api\/analytics\/(connect|callback)$/],
  ['DELETE', /^\/api\/analytics\/connection$/],
  ['GET', /^\/api\/vidiq\/(connect|callback)$/],
  ['DELETE', /^\/api\/vidiq\/connection$/],
  ['POST', /^\/api\/vidiq\/connect-channel$/],
  ['POST', /^\/api\/settings\//],
  ['GET', /^\/api\/account(\/|$)/], // the vidIQ account belongs to the owner: its sign-ins and addresses are not the team's
  ['POST', /^\/api\/account\//],
  ['POST', /^\/api\/keywords\/for-you\/run$/],
];

/**
 * Only our own page may call the API: on localhost, or at the public address (PUBLIC_URL) on the server. A foreign
 * Host means DNS rebinding; a non-JSON POST is what a hidden form on another website can send without a CORS
 * preflight (and we never answer preflights).
 */
function guardApi(req: http.IncomingMessage, allowedHosts: string[]) {
  const host = (req.headers.host ?? '').replace(/:\d+$/, '').toLowerCase();
  if (!allowedHosts.includes(host)) throw new ForbiddenError('Forbidden host');
  const type = (req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  if (req.method === 'POST' && type !== 'application/json') throw new UnsupportedMediaError('Send JSON (content-type: application/json)');
}

/** Reads a JSON object body (max 64 KB); anything else is a 400. */
async function readJson(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new BadRequestError('Request body too large');
    chunks.push(chunk);
  }
  let body: unknown;
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new BadRequestError('Body must be JSON'); }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new BadRequestError('Body must be a JSON object');
  return body as Record<string, unknown>;
}

/** Maps known errors to HTTP answers; anything else is a 500. */
function sendError(res: http.ServerResponse, err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  if (err instanceof InputError || err instanceof BadRequestError) return sendJson(res, 400, { error: message });
  if (err instanceof UnauthorizedError) return sendJson(res, 401, { error: message });
  if (err instanceof ForbiddenError) return sendJson(res, 403, { error: message });
  if (err instanceof UnsupportedMediaError) return sendJson(res, 415, { error: message });
  if (err instanceof ChannelNotFoundError || err instanceof VideoNotFoundError) return sendJson(res, 404, { error: message });
  if (err instanceof QuotaExceededError || err instanceof SearchLimitError) return sendJson(res, 429, { error: message });
  if (err instanceof YouTubeError || err instanceof VidiqError) return sendJson(res, 502, { error: message });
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

export function createApp(deps: AppDeps) {
  const config = loadConfig(deps.env);
  const allowedHosts = [...new Set([...LOCAL_HOSTS, new URL(serverSettings(deps.env).publicUrl).hostname, ...previewHosts(deps.env)])];
  const store = openStore(deps.dataDir, databaseUrl(deps.env));
  const auth = createAuth({ store, env: deps.env, now: deps.now, fetch: deps.fetch });
  const quota = createQuotaLedger(store, deps.now);
  const youtube = createYouTube({ fetch: deps.fetch, apiKey: config.YOUTUBE_API_KEY, quota });
  const searches = createSearches({ store, now: deps.now });
  const channels = createChannels({ store, youtube, searches, now: deps.now, myHandle: config.AGENT_DESK_HANDLE });
  const tracker = createTracker({ store, youtube, now: deps.now });
  const outlierSearch = createOutlierSearch({ youtube, searches, tracker, now: deps.now });
  const mostViewed = createMostViewed({ store, youtube, tracker, now: deps.now });
  const telegram = createTelegram({ fetch: deps.fetch, token: config.TELEGRAM_BOT_TOKEN, chatId: config.TELEGRAM_CHAT_ID });
  const alerts = createAlerts({ store, tracker, quota, telegram, now: deps.now, warnAt: quotaWarnLevel(deps.env) });

  const vidiq = createVidiq({ store, env: deps.env, now: deps.now, fetch: deps.fetch, telegram });
  const keywords = createKeywords({ store, youtube, searches, vidiq, fetch: deps.fetch, now: deps.now });
  const analytics = createAnalytics({ store, env: deps.env, now: deps.now, fetch: deps.fetch, telegram });
  const myChannel = createMyChannel({ vidiq, analytics, channels, tracker, now: deps.now });
  const vidiqTopics = createVidiqTopics({ vidiq, myChannelId: myChannel.channelId });
  const forYou = createForYou({ store, youtube, keywords, groq: createGroq(deps), vidiqTopics, now: deps.now, myHandle: config.AGENT_DESK_HANDLE });
  const vidiqVideos = createVidiqVideos({ vidiq, tracker, topics: forYou.searchTopics, now: deps.now });
  const vidiqChannels = createVidiqChannels({ store, vidiq, channels, youtube, searches, topics: forYou.searchTopics, now: deps.now });
  const vidiqHistory = createVidiqHistory({ vidiq, tracker, youtube, store, now: deps.now });
  const tags = createTags({ youtube, keywords });
  const rising = createRising({ store, youtube, now: deps.now });
  const ai = createVidiqAi({ vidiq, myChannelId: myChannel.channelId });
  const pages = createVidiqPages({ vidiq, now: deps.now });
  const account = createVidiqAccount({ vidiq });
  const jobs = createJobs({
    store, youtube, channels, tracker, mostViewed, forYou, rising, alerts, analytics, vidiq, vidiqChannels, telegram, now: deps.now,
    databaseBytes: deps.databaseBytes ?? (() => databaseBytes(store)),
  });

  /** Outliers of the tracked channels; costs nothing. */
  const trackedOutliers = async (q: URLSearchParams) => listOutliers(await vidiqVideos.withVidiqScores(await tracker.videos()), parseFilters(q));

  async function api(req: http.IncomingMessage, res: http.ServerResponse, url: URL) {
    guardApi(req, allowedHosts);
    // On the laptop (no public address) there is no sign-in: the one person at the keyboard is the owner.
    const user = auth.enabled ? await auth.user(req, res) : { email: null, role: 'owner' as const };
    if (!user) throw new UnauthorizedError('Sign in first.');
    const path = url.pathname;
    if (user.role !== 'owner' && OWNER_ONLY.some(([method, route]) => method === req.method && route.test(path))) {
      throw new ForbiddenError('Only the owner can do this.');
    }
    if (req.method === 'GET' && path === '/api/me') return sendJson(res, 200, user);
    if (req.method === 'POST' && path === '/api/logout') {
      await auth.logout(req, res);
      res.writeHead(204).end();
      return;
    }
    if (req.method === 'GET' && path === '/api/quota') return sendJson(res, 200, await quota.status());
    if (req.method === 'GET' && path === '/api/channels') return sendJson(res, 200, await channels.list());
    if (req.method === 'GET' && path === '/api/competitors') return sendJson(res, 200, await vidiqChannels.competitors(url.searchParams));
    if (req.method === 'GET' && path === '/api/channels/search') return sendJson(res, 200, await channels.searchByName(url.searchParams.get('q') ?? ''));
    if (req.method === 'GET' && path === '/api/channels/discover') return sendJson(res, 200, await vidiqChannels.discover(url.searchParams));
    if (req.method === 'GET' && path === '/api/channels/suggested') return sendJson(res, 200, await vidiqChannels.suggested());
    if (req.method === 'GET' && path === '/api/videos') {
      const sort = url.searchParams.get('sort') ?? 'views';
      if (sort !== 'views' && sort !== 'vph' && sort !== 'newest') throw new BadRequestError('sort must be views, vph or newest');
      const days = url.searchParams.get('days');
      if (days && !/^\d{1,4}$/.test(days)) throw new BadRequestError('days must be a whole number');
      const videos = await tracker.listVideos({
        sort, channelId: url.searchParams.get('channel') ?? undefined, channelIds: url.searchParams.get('channels')?.split(','),
        since: days ? new Date(deps.now().getTime() - Number(days) * 86_400_000).toISOString() : undefined,
      });
      return sendJson(res, 200, { videos: await vidiqVideos.withVidiqScores(videos) });
    }
    if (req.method === 'GET' && path === '/api/outliers') return sendJson(res, 200, await trackedOutliers(url.searchParams));
    if (req.method === 'GET' && path === '/api/outliers/search') {
      const q = url.searchParams;
      const phrase = q.get('q');
      const filters = parseFilters(q);
      if (!filters.kind) throw new BadRequestError('kind must be video or short');
      if (await vidiq.connected()) return sendJson(res, 200, await vidiqVideos.outliers(phrase, q, filters.kind, filters));
      const own = phrase === null ? await trackedOutliers(q) : await outlierSearch.search(phrase, filters, q.get('exact') === '1');
      return sendJson(res, 200, { ...own, notice: NOT_CONNECTED });
    }
    if (req.method === 'GET' && path === '/api/outliers/similar') return sendJson(res, 200, await vidiqVideos.similar(parseVideoInput(url.searchParams.get('video') ?? '')));
    if (req.method === 'GET' && path === '/api/trending') return sendJson(res, 200, await vidiqVideos.trending(url.searchParams));
    if (req.method === 'GET' && path === '/api/most-viewed') return sendJson(res, 200, await mostViewed.list(parseMostViewedQuery(url.searchParams)));
    if (path === '/api/settings/niche-keywords' && req.method === 'GET') return sendJson(res, 200, { keywords: await mostViewed.nicheKeywords() });
    if (path === '/api/settings/niche-keywords' && req.method === 'POST') {
      return sendJson(res, 200, { keywords: await mostViewed.setNicheKeywords((await readJson(req)).keywords) });
    }
    if (req.method === 'GET' && path === '/api/videos/details') return sendJson(res, 200, await vidiqHistory.details(url.searchParams.get('ids') ?? ''));
    const aboutVideo = req.method === 'GET' && path.match(/^\/api\/videos\/([\w-]{11})\/(history|changes|earnings|transcript)$/);
    if (aboutVideo) {
      const [, id, what] = aboutVideo;
      if (what === 'history') return sendJson(res, 200, await vidiqHistory.history(id, url.searchParams.get('period') ?? 'all'));
      if (what === 'transcript') return sendJson(res, 200, await myChannel.transcript(id));
      return sendJson(res, 200, await (what === 'changes' ? vidiqHistory.changes(id) : vidiqHistory.earnings(id)));
    }
    const aboutMe = req.method === 'GET' && path.match(/^\/api\/my-channel\/(analytics|traffic|videos|comments|curve|audience)$/);
    if (aboutMe) return sendJson(res, 200, await myChannel[aboutMe[1] as 'analytics' | 'traffic' | 'videos' | 'comments' | 'curve' | 'audience'](url.searchParams));
    if (req.method === 'GET' && path === '/api/comment-insights') return sendJson(res, 200, await myChannel.commentInsights(url.searchParams));
    const aiTool = req.method === 'POST' && path.match(/^\/api\/ai\/([\w-]+)$/);
    if (aiTool && Object.hasOwn(ai.tools, aiTool[1])) return sendJson(res, 200, await ai.tools[aiTool[1]].run(await readJson(req)));
    if (req.method === 'GET' && path === '/api/ai/costs') return sendJson(res, 200, { costs: ai.costs });
    const aiJob = req.method === 'GET' && path.match(/^\/api\/ai\/jobs\/([\w.:-]+)$/);
    if (aiJob) return sendJson(res, 200, await vidiq.pollJob(aiJob[1]));
    if (req.method === 'GET' && path === '/api/learn') return sendJson(res, 200, await pages.courses());
    if (req.method === 'GET' && path === '/api/coaches') return sendJson(res, 200, await pages.coaches());
    if (req.method === 'GET' && path === '/api/account') return sendJson(res, 200, await account.account());
    if (req.method === 'GET' && path === '/api/account/emails') return sendJson(res, 200, await account.emails());
    if (req.method === 'POST' && path === '/api/account/emails') return sendJson(res, 200, await account.saveEmails((await readJson(req)).changes));
    if (req.method === 'GET' && path === '/api/plans') return sendJson(res, 200, await pages.plans());
    const learn = path.match(/^\/api\/learn\/([\da-f-]{36})(?:\/lessons\/([\da-f-]{36}))?$/);
    if (learn && req.method === 'GET') return sendJson(res, 200, await (learn[2] ? pages.lesson(learn[1], learn[2]) : pages.course(learn[1])));
    if (learn?.[2] && req.method === 'POST') {
      await pages.saveProgress(learn[1], learn[2], (await readJson(req)).progress);
      res.writeHead(204).end();
      return;
    }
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
      const { status, detail } = await jobs.run('for-you');
      return sendJson(res, 200, { status, detail, ...(await forYou.page()) });
    }
    if (req.method === 'POST' && path === '/api/settings/topics') return sendJson(res, 200, await forYou.setTopics((await readJson(req)).topics));
    if (req.method === 'GET' && path === '/api/keywords/rising') {
      return sendJson(res, 200, await rising.page(parseRisingQuery(url.searchParams)));
    }
    if (req.method === 'GET' && path === '/api/keywords/list') {
      const q = url.searchParams.get('q') ?? '';
      if (!q.trim()) throw new BadRequestError('Type a keyword (?q=...)');
      return sendJson(res, 200, await keywords.list(q, url.searchParams.get('tab') ?? ''));
    }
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
    if (req.method === 'GET' && path === '/api/tags.csv') {
      const found = await tags.extract(parseVideoInput(url.searchParams.get('video') ?? ''));
      return sendCsv(res, `${found.videoId}-tags.csv`, [['tag', 'overall score'], ...found.tags.map((t) => [t.tag, String(t.score ?? '')])]);
    }
    if (req.method === 'GET' && path === '/api/analytics/connect') return analytics.connect(res);
    if (req.method === 'GET' && path === '/api/analytics/callback') return analytics.callback(req, res, url);
    if (req.method === 'DELETE' && path === '/api/analytics/connection') {
      await analytics.disconnect();
      res.writeHead(204).end();
      return;
    }
    if (req.method === 'GET' && path === '/api/vidiq') return sendJson(res, 200, await vidiq.status());
    if (req.method === 'GET' && path === '/api/vidiq/credits') return sendJson(res, 200, await vidiq.credits());
    if (req.method === 'GET' && path === '/api/vidiq/activity') return sendJson(res, 200, await account.activity(url.searchParams.get('cursor')));
    if (req.method === 'POST' && path === '/api/settings/vidiq-limit') return sendJson(res, 200, await vidiq.setDailyLimit((await readJson(req)).limit));
    if (req.method === 'GET' && path === '/api/vidiq/connect') return vidiq.connect(res);
    if (req.method === 'POST' && path === '/api/vidiq/connect-channel') return sendJson(res, 200, await vidiq.connectChannel());
    if (req.method === 'GET' && path === '/api/vidiq/callback') return vidiq.callback(req, res, url, user.email);
    if (req.method === 'DELETE' && path === '/api/vidiq/connection') {
      await vidiq.disconnect();
      res.writeHead(204).end();
      return;
    }
    if (req.method === 'GET' && path === '/api/keywords/top-search-terms') {
      const days = Number(url.searchParams.get('days') ?? DEFAULT_PERIOD);
      if (!(PERIODS as readonly number[]).includes(days)) throw new BadRequestError('days must be 7, 28 or 90');
      return sendJson(res, 200, await myChannel.topSearchTerms(days));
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
      const vidiqSays = result.status === 'added' ? await vidiqChannels.mirror('follow', [result.channel.id]) : null;
      return sendJson(res, result.status === 'added' ? 201 : 200, { ...result, ...(vidiqSays ? { vidiq: vidiqSays } : {}) });
    }
    if (req.method === 'POST' && path === '/api/channels/bulk') {
      const { text } = await readJson(req);
      if (typeof text !== 'string') throw new BadRequestError('Send { "text": "<one channel per line>" }');
      const { addedIds, ...report } = await channels.addMany(text);
      const vidiqSays = await vidiqChannels.mirror('follow', addedIds);
      return sendJson(res, 200, { ...report, ...(vidiqSays ? { vidiq: vidiqSays } : {}) });
    }
    const removeMatch = req.method === 'DELETE' && path.match(/^\/api\/channels\/([\w-]+)$/);
    if (removeMatch) {
      if (!(await channels.remove(removeMatch[1]))) return notFound(res);
      const vidiqSays = await vidiqChannels.mirror('unfollow', [removeMatch[1]]);
      if (vidiqSays) return sendJson(res, 200, { vidiq: vidiqSays });
      res.writeHead(204).end();
      return;
    }
    notFound(res);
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
    if (path.startsWith('/api/')) return void api(req, res, new URL(req.url ?? '/', 'http://localhost')).catch((err) => sendError(res, err));
    const webRoot = deps.webRoot;
    if (req.method === 'GET' && webRoot) {
      return void (async () => {
        // The sign-in page's font is public, like every static file on Vercel.
        if (auth.enabled && path !== '/fonts/satoshi-variable.woff2' && !(await auth.user(req, res))) {
          if (path === '/' || path === '/index.html') return auth.signInPage(res);
          return sendJson(res, 401, { error: 'Sign in first.' });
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
    jobs,
    store,
    vidiq,
    close: () => new Promise<void>((resolve) => server.close(() => resolve(store.close()))),
  };
}
