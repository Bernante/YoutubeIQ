import type http from 'node:http';
import { ACCESS_SECONDS, InvalidGrantError, makeClient, mayGoTo, readClient, receiver, SCOPE, type AppAccess, type Client, type Tokens } from './app-access.ts';
import { cookie, readCookies, type Someone } from './auth.ts';
import { sendPage } from './shared-page.ts';
import { escapeHtml } from './sign-in-tools.ts';

/*
 * The sign-in for apps that read youtubeIQ's data over /mcp (DECISIONS #62): OAuth 2.1 as the MCP specification of 2026-07-28 asks for
 * it. An app registers itself (RFC 7591), sends the person here to say yes, and swaps the code it gets for tokens (PKCE, S256 only).
 * shortcut: only registration, not the newer Client ID Metadata Documents, because every app we have steps for can register and it
 * needs no request to somebody else's address; add them when an app stops registering.
 */
const WAITING = 'yiq_app'; // what to go on with once the person has signed in
const WAITING_SECONDS = 600, MAX_WAITING = 3_500; // a browser keeps cookies up to 4 KB
/** Kept from the app's request until the person said yes. */
const FIELDS = ['response_type', 'client_id', 'redirect_uri', 'state', 'scope', 'code_challenge', 'code_challenge_method', 'resource'];

export function json(res: http.ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
}

const CSS = `dl{display:grid;gap:12px;margin:0}dt{color:var(--muted);font-size:14px;line-height:21px}dd{margin:0}form{display:flex;flex-wrap:wrap;gap:12px}
button{min-height:44px;padding:0 24px;border:1px solid var(--line);border-radius:999px;background:none;color:var(--ink);font:600 16px/25px Inter,sans-serif;cursor:pointer}
button[value=yes]{border-color:var(--accent);background:var(--accent);color:var(--ground)}:focus-visible{outline:2px solid var(--accent);outline-offset:2px}.warn{padding:12px 16px;border:1px solid var(--line);border-radius:12px}`;
const head = (title: string, text: string) => `<header><div class="logo" aria-hidden="true">IQ</div><h1>${escapeHtml(title)}</h1><p class="muted">${escapeHtml(text)}</p></header>`;
const refuse = (res: http.ServerResponse, title: string, text: string) => sendPage(res, 400, title, head(title, text));

export function createAppSignIn(deps: { publicUrl: string; access: AppAccess; who: (req: http.IncomingMessage, res: http.ServerResponse) => Promise<Someone | null> }) {
  const { publicUrl, access } = deps;
  const resource = publicUrl + '/mcp', about = publicUrl + '/.well-known/oauth-protected-resource/mcp';

  /** The addresses an app looks at first: who guards /mcp, and how to sign in there. */
  function wellKnown(res: http.ServerResponse, path: string): boolean {
    if (path === '/.well-known/oauth-protected-resource/mcp' || path === '/.well-known/oauth-protected-resource') {
      json(res, 200, { resource, authorization_servers: [publicUrl], scopes_supported: [SCOPE], bearer_methods_supported: ['header'], resource_name: 'youtubeIQ' });
      return true;
    }
    if (path !== '/.well-known/oauth-authorization-server') return false;
    json(res, 200, {
      issuer: publicUrl, authorization_endpoint: publicUrl + '/oauth/authorize', token_endpoint: publicUrl + '/oauth/token', registration_endpoint: publicUrl + '/oauth/register', revocation_endpoint: publicUrl + '/oauth/revoke',
      response_types_supported: ['code'], response_modes_supported: ['query'], grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'], revocation_endpoint_auth_methods_supported: ['none'], scopes_supported: [SCOPE, 'offline_access'], authorization_response_iss_parameter_supported: true,
    });
    return true;
  }

  function register(res: http.ServerResponse, body: unknown) {
    const { client_name, redirect_uris, application_type } = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
    const client = makeClient(client_name, redirect_uris);
    if (!client) return json(res, 400, { error: 'invalid_redirect_uri', error_description: 'youtubeIQ only answers Claude, ChatGPT and programs on your own computer (http://localhost or http://127.0.0.1).' });
    json(res, 201, {
      client_id: client.id, client_name: client.name, redirect_uris: client.redirectUris, token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], scope: `${SCOPE} offline_access`,
      ...(application_type === 'native' || application_type === 'web' ? { application_type } : {}),
    });
  }

  /** The app's request, checked; null: refused with a page, because nothing may be sent to an address we don't trust. */
  function asked(res: http.ServerResponse, params: URLSearchParams): { client: Client; to: string; challenge: string } | null {
    const client = readClient(params.get('client_id') ?? ''), to = params.get('redirect_uri') ?? '';
    if (!client) return refuse(res, 'This app is not known', 'Remove youtubeIQ in the app and add it again.'), null;
    if (!mayGoTo(client, to)) return refuse(res, 'Wrong return address', 'The app asked to send the answer to an address it did not register. Nothing was allowed.'), null;
    const challenge = params.get('code_challenge') ?? '', wrong = (error: string, why: string) => (answer(res, to, params, { error, error_description: why }), null);
    if (params.get('response_type') !== 'code') return wrong('unsupported_response_type', 'Only response_type=code');
    if (params.get('code_challenge_method') !== 'S256' || !/^[\w-]{43}$/.test(challenge)) return wrong('invalid_request', 'PKCE with S256 is needed');
    if (!forUs(params)) return wrong('invalid_target', `Only ${resource}`);
    return { client, to, challenge };
  }
  /** Older apps don't say what the token is for; whoever says it must mean us. */
  const forUs = (params: URLSearchParams) => params.getAll('resource').every((r) => URL.canParse(r) && new URL(r).href === resource);

  /** Sends the person back to the app. `iss`: so that it knows the answer is ours (RFC 9207). */
  function answer(res: http.ServerResponse, to: string, params: URLSearchParams, words: Record<string, string>) {
    const url = new URL(to), state = params.get('state');
    for (const [key, value] of Object.entries({ ...words, ...(state === null ? {} : { state }), iss: publicUrl })) url.searchParams.set(key, value);
    res.writeHead(302, { location: url.href, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' }).end();
  }

  async function ask(req: http.IncomingMessage, res: http.ServerResponse, params: URLSearchParams) {
    const request = asked(res, params);
    if (!request) return;
    const user = await deps.who(req, res);
    if (!user) {
      const kept = Buffer.from(keep(params).toString()).toString('base64url');
      if (kept.length > MAX_WAITING) return refuse(res, 'Sign in first', `Open ${publicUrl}, sign in, and start again in the app.`);
      res.writeHead(302, { location: '/', 'set-cookie': cookie(WAITING, kept, WAITING_SECONDS), 'cache-control': 'no-store' }).end();
      return;
    }
    const web = receiver(request.to)!.app, name = web ?? (request.client.name || 'An app');
    sendPage(res, 200, `Allow ${name}`, `${head(`Let ${name} read your youtubeIQ?`, user.email ? `You are signed in as ${user.email}. For another account, log out of youtubeIQ first.` : 'No sign-in is needed here.')}
<dl><div><dt>It can read</dt><dd>What you see here about your channel: your videos (private and scheduled ones too), YouTube Analytics, calendar, competitors, outliers, keywords${user.role === 'owner' ? ' and daily ideas' : ''}. Some questions use one of the day's YouTube searches.</dd></div>
<div><dt>It can't</dt><dd>Change, post or delete anything.</dd></div>
<div><dt>The answer goes to</dt><dd>${escapeHtml(new URL(request.to).host)}${web ? '' : ', a program on this computer'}</dd></div>
<div><dt>How long</dt><dd>Until you remove it in youtubeIQ (Claude &amp; ChatGPT), or 30 days after it was last used.</dd></div></dl>
<p class="warn">Only allow this if you started it yourself just now${web ? ` in ${name}. If somebody sent you a link to this page, click Cancel.` : `, in a program on this computer. It calls itself “${escapeHtml(name)}”, and youtubeIQ can't check that.`}</p>
<form method="post" action="/oauth/authorize">${[...keep(params), ['account', user.email ?? '']].map(([key, value]) => `<input type="hidden" name="${key}" value="${escapeHtml(value)}">`).join('')}
<button name="answer" value="yes">Allow</button><button name="answer" value="no">Cancel</button></form>`, { css: CSS, form: '*', referrer: 'same-origin' }); // form '*': browsers apply it to the way back to the app too
  }
  const keep = (params: URLSearchParams) => new URLSearchParams(FIELDS.flatMap((f) => params.getAll(f).map((value) => [f, value])));

  /** The click on that page. Only from that page itself: another site can neither send it nor show it in a frame. */
  async function decide(req: http.IncomingMessage, res: http.ServerResponse, params: URLSearchParams) {
    const { origin = '', host } = req.headers;
    if (!URL.canParse(origin) || new URL(origin).host !== host) return refuse(res, 'Not allowed', 'This did not come from the page of youtubeIQ. Start again in the app.');
    const request = asked(res, params);
    if (!request) return;
    const user = await deps.who(req, res);
    if (!user || (user.email ?? '') !== params.get('account')) return refuse(res, 'Sign-in changed', 'You signed out or changed the account meanwhile. Start again in the app.');
    if (params.get('answer') !== 'yes') return answer(res, request.to, params, { error: 'access_denied' });
    answer(res, request.to, params, { code: await access.allow(user.email ?? '', request.client, request.to, request.challenge) });
  }

  async function token(res: http.ServerResponse, form: URLSearchParams) {
    const no = (error: string) => json(res, 400, { error }), grant = form.get('grant_type'), client = form.get('client_id') ?? '';
    if (grant !== 'authorization_code' && grant !== 'refresh_token') return no('unsupported_grant_type');
    if (!forUs(form)) return no('invalid_target');
    let tokens: Tokens;
    try {
      tokens = grant === 'refresh_token' ? await access.byRefresh(client, form.get('refresh_token') ?? '') : await access.byCode(client, form.get('code') ?? '', form.get('code_verifier') ?? '', form.get('redirect_uri'));
    } catch (err) {
      if (err instanceof InvalidGrantError) return no('invalid_grant');
      throw err;
    }
    json(res, 200, { access_token: tokens.access, token_type: 'Bearer', expires_in: ACCESS_SECONDS, refresh_token: tokens.refresh, scope: `${SCOPE} offline_access` });
  }

  /** Handles /oauth/* and /.well-known/oauth-*; false when it is none of them. */
  async function handle(req: http.IncomingMessage, res: http.ServerResponse, url: URL, readBody: () => Promise<string>): Promise<boolean> {
    const path = url.pathname, type = (req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
    if (req.method === 'GET') return path === '/oauth/authorize' ? (await ask(req, res, url.searchParams), true) : wellKnown(res, path);
    if (req.method !== 'POST') return false;
    if (path === '/oauth/register') {
      let body: unknown = null;
      try { body = JSON.parse(await readBody()); } catch (err) { if (!(err instanceof SyntaxError)) throw err; }
      return register(res, body), true;
    }
    if (!['/oauth/authorize', '/oauth/token', '/oauth/revoke'].includes(path)) return false;
    if (type !== 'application/x-www-form-urlencoded') return json(res, 415, { error: 'invalid_request', error_description: 'Send application/x-www-form-urlencoded' }), true;
    const form = new URLSearchParams(await readBody());
    if (path === '/oauth/authorize') await decide(req, res, form);
    else if (path === '/oauth/token') await token(res, form);
    else {
      await access.revoke(form.get('client_id'), form.get('token') ?? '');
      json(res, 200, {});
    }
    return true;
  }

  /** On the first page after signing in: back to the app's question, if one waits in this browser. */
  function goOn(req: http.IncomingMessage, res: http.ServerResponse): boolean {
    const kept = readCookies(req).get(WAITING);
    if (!kept) return false;
    res.writeHead(302, { location: '/oauth/authorize?' + keep(new URLSearchParams(Buffer.from(kept, 'base64url').toString('utf8'))), 'set-cookie': cookie(WAITING, '', 0), 'cache-control': 'no-store' }).end();
    return true;
  }

  return { handle, goOn, about, resource };
}
export type AppSignIn = ReturnType<typeof createAppSignIn>;
