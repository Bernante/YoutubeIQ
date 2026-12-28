import type http from 'node:http';
import { actAs, type Account } from './accounts.ts';
import { SCOPE } from './app-access.ts';
import { json, type AppSignIn } from './app-sign-in.ts';
import { INSTRUCTIONS, type McpTools } from './mcp-tools.ts';

/*
 * youtubeIQ as an MCP server at /mcp, for Claude, ChatGPT and others (ai-tools ticket 15, DECISIONS #62): Streamable HTTP without sessions,
 * every answer plain JSON. Two dialects: the specification of 2026-07-28 (no handshake, everything in each request) and the older
 * ones that begin with `initialize`.
 */
const NEWEST = '2026-07-28', OLDER = ['2025-11-25', '2025-06-18'];
const ASSUMED = '2025-03-26'; // what a request without a version means; its only difference for us, several calls at once, no app uses
const KEEP_LIST = 5 * 60_000;
const META = 'io.modelcontextprotocol/';
const SERVER = { name: 'youtubeiq', title: 'youtubeIQ', version: '1.0.0' };

type Obj = Record<string, unknown>;
const isObject = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const headerOf = (req: http.IncomingMessage, name: string) => { const value = req.headers[name]; return typeof value === 'string' ? value : undefined; };
/** A name that doesn't fit into a header comes as "=?base64?...?=". */
const plain = (value: string | undefined) => { const packed = value?.match(/^=\?base64\?(.*)\?=$/)?.[1]; return packed === undefined ? value : Buffer.from(packed, 'base64').toString('utf8'); };

export function createMcp(deps: { signIn: AppSignIn; tools: McpTools; /** Whose token this is; null: it doesn't work. */ account: (token: string) => Promise<Account | null> }) {
  const { signIn, tools } = deps;

  /** Handles one request to /mcp. Without a working token nobody learns more than where to sign in. */
  return async function handle(req: http.IncomingMessage, res: http.ServerResponse, readBody: () => Promise<string>) {
    const { origin, host } = req.headers;
    if (origin !== undefined && !(URL.canParse(origin) && new URL(origin).host === host)) return json(res, 403, { error: 'Forbidden origin' });
    const token = req.headers.authorization?.match(/^Bearer +([\w-]+) *$/i)?.[1], who = token ? await deps.account(token) : null;
    if (!who) {
      const challenge = `Bearer resource_metadata="${signIn.about}", scope="${SCOPE}"` + (token ? ', error="invalid_token", error_description="The access is over or was removed"' : '');
      return json(res, 401, { error: token ? 'invalid_token' : 'Sign in first.' }, { 'www-authenticate': challenge });
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'Only POST' }, { allow: 'POST' });
    if ((req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase() !== 'application/json') return json(res, 415, { error: 'Send JSON (content-type: application/json)' });

    let id: string | number | null = null;
    const fail = (status: number, code: number, message: string, data?: unknown) => json(res, status, { jsonrpc: '2.0', id, error: { code, message, ...(data ? { data } : {}) } });
    let body: unknown;
    try { body = JSON.parse(await readBody()); } catch (err) {
      if (err instanceof SyntaxError) return fail(400, -32700, 'This is no JSON');
      throw err;
    }
    if (!isObject(body) || body.jsonrpc !== '2.0') return fail(400, -32600, 'Send one JSON-RPC request');
    if (body.id === undefined || typeof body.method !== 'string') return void res.writeHead(202).end(); // a notice or an answer: nothing here waits for one
    if (typeof body.id !== 'string' && typeof body.id !== 'number') return fail(400, -32600, 'The id must be text or a number');
    id = body.id;
    const { method } = body, params = isObject(body.params) ? body.params : {}, meta = isObject(params._meta) ? params._meta : {};

    const said = headerOf(req, 'mcp-protocol-version'), inBody = meta[META + 'protocolVersion'];
    const newest = inBody !== undefined || (said !== undefined && said !== ASSUMED && !OLDER.includes(said));
    if (newest) {
      const version = inBody ?? said;
      if (version !== NEWEST) return fail(400, -32022, 'Unsupported protocol version', { supported: [NEWEST, ...OLDER], requested: String(version).slice(0, 40) });
      if (inBody === undefined || !isObject(meta[META + 'clientCapabilities'])) return fail(400, -32602, 'protocolVersion and clientCapabilities are needed in _meta');
      if (said !== inBody || headerOf(req, 'mcp-method') !== method) return fail(400, -32020, 'The headers MCP-Protocol-Version and Mcp-Method must say the same as the body');
      if (method === 'tools/call' && plain(headerOf(req, 'mcp-name')) !== params.name) return fail(400, -32020, 'The header Mcp-Name must say the same as the body');
    }
    const done = (result: Obj) => json(res, 200, { jsonrpc: '2.0', id, result: newest ? { resultType: 'complete', ...result, _meta: { [META + 'serverInfo']: SERVER } } : result });
    // What an account sees depends on it, so nobody may keep the list for others.
    const kept = newest ? { ttlMs: KEEP_LIST, cacheScope: 'private' } : {};

    if (method === 'tools/list') return done({ tools: tools.list(who), ...kept });
    if (method === 'tools/call') {
      const { name, arguments: args = {} } = params;
      if (typeof name !== 'string' || !isObject(args)) return fail(newest ? 400 : 200, -32602, 'A tool needs a name and its arguments');
      const answer = await actAs(who, () => tools.run(name, args));
      if (!answer) return fail(newest ? 400 : 200, -32602, 'Unknown tool: ' + name.slice(0, 60));
      return done({ content: [{ type: 'text', text: JSON.stringify(answer.data) }], isError: !answer.ok });
    }
    if (newest && method === 'server/discover') return done({ supportedVersions: [NEWEST, ...OLDER], capabilities: { tools: {} }, instructions: INSTRUCTIONS, ...kept });
    if (!newest && method === 'initialize') return done({ protocolVersion: OLDER.find((v) => v === params.protocolVersion) ?? OLDER[0], capabilities: { tools: {} }, serverInfo: SERVER, instructions: INSTRUCTIONS });
    if (!newest && method === 'ping') return done({});
    fail(newest ? 404 : 200, -32601, 'Unknown method');
  };
}
