import type http from 'node:http';
import { escapeHtml } from './sign-in-tools.ts';

/*
 * youtubeIQ's sign-in pages, copied from vidIQ's (app.vidiq.com/auth/login and /auth/forgot-password, measured live
 * at 1426x788 on 2026-12-19): Satoshi Variable, dark page, a 435 px card centred top to bottom, Google button, OR,
 * email + password form with a Log in / Sign up switch. Left out: vidIQ's logo and creator quotes (theirs), the
 * ChatGPT button (OpenAI offers it only to selected partners), the terms line (youtubeIQ has no terms pages yet).
 */

/** Google's "G", as on vidIQ's Continue with Google button (inside a 20 px white circle there). */
const GOOGLE_G = '<svg width="12" height="12" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 6.9-10.3 6.9-17.7z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-4.9 2.3-8.2 2.3-6.3 0-11.6-4.1-13.5-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>';

/** Claude's mark, as on vidIQ's Continue with Claude button. */
const CLAUDE_MARK = '<svg width="20" height="20" viewBox="0 0 256 257" aria-hidden="true"><path fill="#D97757" d="m50.228 170.321 50.357-28.257.843-2.463-.843-1.361h-2.462l-8.426-.518-28.775-.778-24.952-1.037-24.175-1.296-6.092-1.297L0 125.796l.583-3.759 5.12-3.434 7.324.648 16.202 1.101 24.304 1.685 17.629 1.037 26.118 2.722h4.148l.583-1.685-1.426-1.037-1.101-1.037-25.147-17.045-27.22-18.017-14.258-10.37-7.713-5.25-3.888-4.925-1.685-10.758 7-7.713 9.397.649 2.398.648 9.527 7.323 20.35 15.75L94.817 91.9l3.889 3.24 1.555-1.102.195-.777-1.75-2.917-14.453-26.118-15.425-26.572-6.87-11.018-1.814-6.61c-.648-2.723-1.102-4.991-1.102-7.778l7.972-10.823L71.42 0 82.05 1.426l4.472 3.888 6.61 15.101 10.694 23.786 16.591 32.34 4.861 9.592 2.592 8.879.973 2.722h1.685v-1.556l1.36-18.211 2.528-22.36 2.463-28.776.843-8.1 4.018-9.722 7.971-5.25 6.222 2.981 5.12 7.324-.713 4.73-3.046 19.768-5.962 30.98-3.889 20.739h2.268l2.593-2.593 10.499-13.934 17.628-22.036 7.778-8.749 9.073-9.657 5.833-4.601h11.018l8.1 12.055-3.628 12.443-11.342 14.388-9.398 12.184-13.48 18.147-8.426 14.518.778 1.166 2.01-.194 30.46-6.481 16.462-2.982 19.637-3.37 8.88 4.148.971 4.213-3.5 8.62-20.998 5.184-24.628 4.926-36.682 8.685-.454.324.519.648 16.526 1.555 7.065.389h17.304l32.21 2.398 8.426 5.574 5.055 6.805-.843 5.184-12.962 6.611-17.498-4.148-40.83-9.721-14-3.5h-1.944v1.167l11.666 11.406 21.387 19.314 26.767 24.887 1.36 6.157-3.434 4.86-3.63-.518-23.526-17.693-9.073-7.972-20.545-17.304h-1.36v1.814l4.73 6.935 25.017 37.59 1.296 11.536-1.814 3.76-6.481 2.268-7.13-1.297-14.647-20.544-15.1-23.138-12.185-20.739-1.49.843-7.194 77.448-3.37 3.953-7.778 2.981-6.48-4.925-3.436-7.972 3.435-15.749 4.148-20.544 3.37-16.333 3.046-20.285 1.815-6.74-.13-.454-1.49.194-15.295 20.999-23.267 31.433-18.406 19.702-4.407 1.75-7.648-3.954.713-7.064 4.277-6.286 25.47-32.405 15.36-20.092 9.917-11.6-.065-1.686h-.583L44.07 198.125l-12.055 1.555-5.185-4.86.648-7.972 2.463-2.593 20.35-13.999-.064.065Z"/></svg>';

/** Lucide eye / eye-closed, vidIQ's show / hide password icons. */
const EYE = '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>';
const EYE_OFF = '<path d="m15 18-.722-3.25"/><path d="M2 8a10.645 10.645 0 0 0 20 0"/><path d="m20 15-1.726-2.05"/><path d="m4 15 1.726-2.05"/><path d="m9 18 .722-3.25"/>';

const CSS = `@font-face{font-family:"Satoshi Variable";src:url('/fonts/satoshi-variable.woff2') format("woff2");font-weight:300 900;font-display:swap}
*{box-sizing:border-box}html,body{background:rgb(10,13,21)}body{margin:0;color:#fff;font:400 16px/24px "Satoshi Variable",Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased}
.page{min-height:100vh;display:flex;align-items:center;justify-content:center}
.wrap{width:868px;max-width:100%;display:flex;justify-content:flex-end}.page.solo .wrap{justify-content:center}
main{width:435px;max-width:100%;padding:36px;border-radius:24px;background:rgb(22,25,34);box-shadow:0 495px 139px 0 rgba(0,0,0,0),0 317px 127px 0 rgba(0,0,0,.03),0 178px 107px 0 rgba(0,0,0,.11),0 79px 79px 0 rgba(0,0,0,.19),0 20px 44px 0 rgba(0,0,0,.22)}
.logo{width:40px;height:40px;display:grid;place-items:center;border-radius:8px;background:rgb(11,94,229);font:700 16px/1 Helvetica,Arial,sans-serif}
h1{margin:16px 0 0;font-size:24px;line-height:36px;font-weight:660}.sub{margin:0;color:rgb(130,137,155);font-weight:460}
.solo h1{margin-top:24px}.solo form .btn{margin-top:8px}
.stack{margin-top:24px;display:flex;flex-direction:column;gap:16px}.row{display:flex;flex-wrap:wrap;gap:12px}.row>*{flex:1;min-width:0}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:46.4px;padding:12px 16px;border:0;border-radius:999px;font-weight:660;font-size:16px;line-height:22.4px;font-family:inherit;color:#fff;text-decoration:none;cursor:pointer;white-space:nowrap;transition:background-color .3s}
.btn:hover:not(:disabled){box-shadow:inset 999px 999px 0 0 rgba(255,255,255,.12)}.btn:active:not(:disabled){transform:scale(.97)}.btn:disabled{pointer-events:none}
.blue{background:rgb(11,94,229)}.dark{background:rgb(29,32,42)}.btn:disabled span{opacity:.5}
.g{width:20px;height:20px;display:grid;place-items:center;border-radius:999px;background:#fff}
.or{margin:32px 0;display:flex;align-items:center;gap:24px;color:rgb(130,137,155);font-weight:460}.or i{flex:1;height:1px;background:rgb(61,65,77)}
form{display:flex;flex-direction:column;gap:16px;margin:0}.field{display:flex;flex-direction:column;gap:8px}label{font-weight:460}
input{width:100%;height:46px;padding:0 12px;border:.8px solid rgb(29,32,42);border-radius:12px;background:rgb(36,39,51);color:#fff;font-weight:400;font-size:16px;line-height:1;font-family:inherit;outline:0}
input::placeholder{color:rgb(130,137,155)}input:focus{border-color:rgb(36,116,245);box-shadow:0 0 0 1px rgb(36,116,245)}
.pw{position:relative}.pw input{padding-right:44px}.eye{position:absolute;right:12px;top:15px;width:16px;height:16px;padding:0;border:0;background:none;color:rgb(130,137,155);cursor:pointer}
.eye svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;display:block}
.fold{display:grid;grid-template-rows:0fr;opacity:0;transition:grid-template-rows .2s ease-out,opacity .2s ease-out}.fold>div{min-height:0;overflow:hidden}.fold .field{padding-top:8px}
.fold .hint{margin-top:8px}.fold.open{grid-template-rows:1fr;opacity:1}
.err{margin:0;color:rgb(232,59,93);font-size:14px;line-height:21px;font-weight:460}.fail{margin:0;color:rgb(232,59,93)}
.hint{margin:0;color:rgb(88,92,106);font-size:14px;line-height:21px;font-weight:460}.hint a{color:inherit}
.switch{align-self:center;height:35.6px;padding:8px 12px;border:0;border-radius:999px;background:none;color:#fff;font-weight:660;font-size:14px;line-height:19.6px;font-family:inherit;text-decoration:underline;cursor:pointer}
.switch:hover{box-shadow:inset 999px 999px 0 0 rgba(255,255,255,.12)}[hidden]{display:none!important}
@media (max-width:900px){.wrap{justify-content:center;padding:24px 16px}}`;

/** Shows / hides a password; vidIQ's eye button. */
const EYE_SCRIPT = `for (const eye of document.querySelectorAll('.eye')) eye.addEventListener('click', () => {
  const input = eye.parentElement.querySelector('input'); const show = input.type === 'password';
  input.type = show ? 'text' : 'password'; eye.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
  eye.querySelector('svg').innerHTML = show ? ${JSON.stringify(EYE_OFF)} : ${JSON.stringify(EYE)};
});
async function post(path, body) {
  try {
    const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    return res.ok ? { ok: true, data } : { ok: false, error: data.error || 'Unable to authenticate you, please try again.' };
  } catch { return { ok: false, error: 'Unable to authenticate you, please try again.' }; }
}`;

const passwordField = (id: string, placeholder: string, autocomplete: string, label = 'Password') =>
  `<div class="field"><label for="${id}">${label}</label><div class="pw"><input id="${id}" type="password" placeholder="${placeholder}" autocomplete="${autocomplete}" enterkeyhint="go">`
  + `<button type="button" class="eye" aria-label="Show password"><svg viewBox="0 0 24 24" aria-hidden="true">${EYE}</svg></button></div></div>`;

function sendHtml(res: http.ServerResponse, status: number, title: string, body: string, solo: boolean) {
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} | youtubeIQ</title><style>${CSS}</style></head>
<body><div class="page${solo ? ' solo' : ''}"><div class="wrap"><main><div class="logo" aria-hidden="true">IQ</div>${body}</main></div></div></body></html>`);
}

/** The sign-in page. The email form shows only when email sending is set up, the Claude button only when its app is. */
export function sendSignIn(res: http.ServerResponse, opts: { email: boolean; claude: boolean }) {
  const claude = opts.claude
    ? `<div class="row"><a class="btn dark" href="/auth/claude" aria-label="Continue with Claude">${CLAUDE_MARK}<span>Claude</span></a></div>` : '';
  const email = !opts.email ? '' : `<div class="or"><i></i>OR<i></i></div>
<form id="form" novalidate><div class="field"><label for="email">Email</label><input id="email" type="email" inputmode="email" placeholder="Enter your email" autocomplete="email" enterkeyhint="next">
<p class="err" id="email-err" hidden></p>
<div class="fold" id="fold" aria-hidden="true"><div>${passwordField('password', 'Create a password', 'new-password')}
<p class="hint" id="forgot" hidden>Forgot your password? Click <a href="/auth/forgot-password">here</a> to reset it.</p></div></div></div>
<p class="fail" id="fail" role="alert" hidden></p>
<button class="btn dark" id="submit" type="submit" disabled><span>Create account</span></button>
<button class="switch" id="switch" type="button"><span>Already have an account? Log in</span></button></form>
<div id="sent" hidden><p class="sub" style="color:#fff">We sent a confirmation email to your email address.</p><p class="sub">Please click the link in the email to verify your email address.</p></div>
<script>${EYE_SCRIPT}
const $ = (id) => document.getElementById(id);
let login = false;
function update() {
  const open = $('email').value !== '' || $('password').value !== '';
  $('fold').classList.toggle('open', open); $('fold').setAttribute('aria-hidden', String(!open));
  const ready = $('password').value !== ''; // vidIQ: the button wakes up with the password alone
  $('submit').disabled = !ready; $('submit').classList.toggle('blue', ready); $('submit').classList.toggle('dark', !ready);
}
$('email').addEventListener('input', () => { $('email-err').hidden = true; update(); });
$('password').addEventListener('input', update);
$('switch').addEventListener('click', () => {
  login = !login; $('fail').hidden = true;
  $('password').placeholder = login ? 'Enter your password' : 'Create a password';
  $('password').autocomplete = login ? 'current-password' : 'new-password';
  $('submit').querySelector('span').textContent = login ? 'Log in to your account' : 'Create account';
  $('switch').querySelector('span').textContent = login ? "Don't have an account? Sign up" : 'Already have an account? Log in';
  $('forgot').hidden = !login; update();
});
$('form').addEventListener('submit', async (e) => {
  e.preventDefault(); $('fail').hidden = true;
  const email = $('email').value.trim();
  if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) { $('email-err').textContent = 'Enter a valid email address.'; $('email-err').hidden = false; return; }
  $('submit').disabled = true;
  const r = await post(login ? '/auth/password-login' : '/auth/signup', { email, password: $('password').value });
  if (r.ok && login) return location.assign('/');
  if (r.ok) { $('form').hidden = true; $('sent').hidden = false; return; }
  $('fail').textContent = r.error; $('fail').hidden = false; update();
});
</script>`;
  sendHtml(res, 200, 'Sign in or create account', `<h1>Welcome to youtubeIQ</h1><p class="sub">Sign in or sign up</p>
<div class="stack"><a class="btn blue" href="/auth/login"><span class="g">${GOOGLE_G}</span><span>Continue with Google</span></a>${claude}</div>${email}`, false);
}

/** vidIQ's Forgot your password? page; after sending, its "Reset request sent" card. */
export function sendForgotPassword(res: http.ServerResponse) {
  sendHtml(res, 200, 'Forgot your password?', `<div id="ask"><h1>Forgot your password?</h1><p class="sub">Enter your email and we’ll send you a reset link.</p>
<form id="form" class="stack" novalidate><div class="field"><label for="email">Email</label><input id="email" type="email" inputmode="email" placeholder="Enter your email" autocomplete="email">
<p class="err" id="email-err" hidden></p></div><p class="fail" id="fail" role="alert" hidden></p>
<button class="btn blue" id="submit" type="submit"><span>Request reset</span></button></form></div>
<div id="done" hidden><h1>Reset request sent</h1><p class="sub">You will receive an email with instructions on how to set a new password.</p>
<div class="stack"><a class="btn blue" href="/"><span>Back to Login</span></a></div></div>
<script>${EYE_SCRIPT}
const $ = (id) => document.getElementById(id);
$('form').addEventListener('submit', async (e) => {
  e.preventDefault(); $('fail').hidden = true; $('email-err').hidden = true;
  const email = $('email').value.trim();
  if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) { $('email-err').textContent = 'Enter a valid email address.'; $('email-err').hidden = false; return; }
  $('submit').disabled = true;
  const r = await post('/auth/forgot-password', { email });
  $('submit').disabled = false;
  if (r.ok) { $('ask').hidden = true; $('done').hidden = false; } else { $('fail').textContent = r.error; $('fail').hidden = false; }
});
</script>`, true);
}

/** The page a reset link opens: a new password, or "link expired" for an old link. */
export function sendResetPassword(res: http.ServerResponse, token: string | null) {
  if (!token) {
    return sendHtml(res, 400, 'Link expired', `<h1>Link expired</h1><p class="sub">This link is old or was used already. Request a new one.</p>
<div class="stack"><a class="btn blue" href="/auth/forgot-password"><span>Request a new reset link</span></a></div>`, true);
  }
  sendHtml(res, 200, 'Set a new password', `<h1>Set a new password</h1><p class="sub">Choose the password you'll log in with.</p>
<form id="form" class="stack" novalidate>${passwordField('password', 'Create a password', 'new-password', 'New password')}
<p class="fail" id="fail" role="alert" hidden></p><button class="btn blue" id="submit" type="submit"><span>Set new password</span></button></form>
<script>${EYE_SCRIPT}
const $ = (id) => document.getElementById(id);
$('form').addEventListener('submit', async (e) => {
  e.preventDefault(); $('fail').hidden = true; $('submit').disabled = true;
  const r = await post('/auth/reset-password', { token: ${JSON.stringify(token).replace(/</g, '\\u003c')}, password: $('password').value });
  if (r.ok) return location.assign('/');
  $('submit').disabled = false; $('fail').textContent = r.error; $('fail').hidden = false;
});
</script>`, true);
}
