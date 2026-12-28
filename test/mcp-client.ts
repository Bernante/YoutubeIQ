import { createHash, randomBytes } from 'node:crypto';
import type { startTestApp } from './harness.ts';

type App = Pick<Awaited<ReturnType<typeof startTestApp>>, 'raw'>;
export const CLAUDE = 'https://claude.ai/api/mcp/auth_callback';
const FORM = { 'content-type': 'application/x-www-form-urlencoded' };

/** What Claude, ChatGPT and the others do to sign in and read. `origin`: the address of the page the person clicks on. */
export function appClient(h: App, { cookie = '', to = CLAUDE, name = 'Claude', base = 'https://yiq.example', origin = 'http://127.0.0.1' }: { cookie?: string; to?: string; name?: string; base?: string; origin?: string } = {}) {
  const verifier = randomBytes(32).toString('base64url'), resource = base + '/mcp';
  const register = async (uris: unknown = [to]) => {
    const res = await h.raw('/oauth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: name, redirect_uris: uris, token_endpoint_auth_method: 'none' }) });
    return { status: res.status, body: JSON.parse(await res.text()) };
  };
  const question = (clientId: string, extra: Record<string, string> = {}) => new URLSearchParams({
    response_type: 'code', client_id: clientId, redirect_uri: to, state: 'st-1', scope: 'read', resource,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', ...extra,
  });
  const ask = (query: URLSearchParams, as = cookie) => h.raw('/oauth/authorize?' + query, { headers: as ? { cookie: as } : {} });
  /** Clicks Allow (or Cancel) on the page `ask` gave, with the fields that stand on it. */
  async function click(page: string, answer: 'yes' | 'no' = 'yes', headers: Record<string, string> = {}) {
    const text = (s: string) => s.replace(/&#(\d+);/g, (_, c) => String.fromCharCode(Number(c)));
    const fields = [...page.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g)].map(([, key, value]) => [key, text(value)]);
    const res = await h.raw('/oauth/authorize', { method: 'POST', headers: { ...FORM, origin, host: new URL(origin).host, ...(cookie ? { cookie } : {}), ...headers }, body: String(new URLSearchParams([...fields, ['answer', answer]])) });
    return { status: res.status, text: await res.text(), back: res.headers.get('location') ? new URL(res.headers.get('location')!) : null };
  }
  const post = async (path: string, form: Record<string, string>) => {
    const res = await h.raw(path, { method: 'POST', headers: FORM, body: String(new URLSearchParams(form)) });
    return { status: res.status, body: JSON.parse(await res.text()) };
  };
  const swap = (clientId: string, code: string, extra: Record<string, string> = {}) => post('/oauth/token', { grant_type: 'authorization_code', client_id: clientId, code, code_verifier: verifier, redirect_uri: to, resource, ...extra });
  const refresh = (clientId: string, token: string) => post('/oauth/token', { grant_type: 'refresh_token', client_id: clientId, refresh_token: token, resource });
  const code = async () => {
    const id = (await register()).body.client_id as string, { back } = await click(await (await ask(question(id))).text());
    return { id, code: back!.searchParams.get('code')! };
  };
  /** The whole sign-in. */
  async function connect() {
    const got = await code(), { body } = await swap(got.id, got.code);
    return { id: got.id, access: body.access_token as string, refresh: body.refresh_token as string };
  }

  /** One request in the older dialect; `raw` for the status and headers. */
  const raw = (token: string | null, body: unknown, headers: Record<string, string> = {}) => h.raw('/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(token ? { authorization: 'Bearer ' + token } : {}), ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  const rpc = async (token: string, method: string, params: object = {}, headers: Record<string, string> = {}) => {
    const res = await raw(token, { jsonrpc: '2.0', id: 1, method, params }, headers), text = await res.text();
    return { status: res.status, ...(text ? JSON.parse(text) : {}) } as { status: number; result?: any; error?: { code: number; message: string; data?: any } };
  };
  const tool = async (token: string, tool: string, args: object = {}) => {
    const { result, error } = await rpc(token, 'tools/call', { name: tool, arguments: args });
    return error ? { error } : { failed: result.isError as boolean, data: JSON.parse(result.content[0].text) };
  };
  return { register, question, ask, click, post, swap, refresh, code, connect, raw, rpc, tool, verifier, resource };
}
