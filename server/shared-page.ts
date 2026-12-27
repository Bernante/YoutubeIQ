import type http from 'node:http';
import type { Part } from './coach-rules.ts';
import type { SharedChat } from './coach-shelf.ts';
import { escapeHtml } from './sign-in-tools.ts';

/*
 * The public page of one chat with the coach that its owner shared. Anybody with the link sees it, so it is plain HTML without a
 * script, nothing on it leads into the app, and it only holds what createCoachShelf.shared gives. Colours: web/src/styles.css.
 */
const CSS = `@font-face{font-family:"Space Grotesk";src:url('/fonts/SpaceGrotesk-wght.ttf') format("truetype");font-weight:300 700;font-display:swap}
@font-face{font-family:"Inter";src:url('/fonts/Inter-wght.ttf') format("truetype");font-weight:100 900;font-display:swap}
:root{--ground:#0b0f14;--surface-2:#1c2430;--line:#232c38;--ink:#f2f5f8;--muted:#99a3b1;--accent:#2fe0a0;color-scheme:dark}
*{box-sizing:border-box}body{margin:0;background:var(--ground);color:var(--ink);font:400 16px/25px Inter,system-ui,sans-serif;overflow-wrap:anywhere}
main{max-width:760px;margin:0 auto;padding:48px 16px 64px;display:grid;gap:32px}main>*{min-width:0}
.logo{width:40px;height:40px;display:grid;place-items:center;border-radius:8px;background:var(--accent);color:var(--ground);font:700 17px/1 "Space Grotesk",Inter,sans-serif}
h1{margin:20px 0 4px;font:600 31px/38px "Space Grotesk",Inter,sans-serif}h2{margin:0;font:400 16px/25px Inter,sans-serif;white-space:pre-wrap}h3{margin:8px 0 0;font:600 18px/25px "Space Grotesk",Inter,sans-serif}
p{margin:0}.muted{color:var(--muted);font-size:14px;line-height:21px}article{display:grid;gap:12px;min-width:0}
.ask{justify-self:end;max-width:85%;padding:12px 16px;border-radius:16px;background:var(--surface-2)}.answer{display:grid;gap:12px;max-width:68ch}
ul{display:grid;gap:8px;margin:0;padding-left:20px}footer{padding-top:24px;border-top:1px solid var(--line)}@media(max-width:560px){.ask{max-width:100%}}`;

const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { timeZone: 'Asia/Manila', year: 'numeric', month: 'long', day: 'numeric' });

/** Points next to each other are one list. */
const partHtml = (p: Part, i: number, all: Part[]) => {
  const words = escapeHtml(p.text);
  if (p.kind !== 'point') return p.kind === 'heading' ? `<h3>${words}</h3>` : `<p>${words}</p>`;
  return `${all[i - 1]?.kind === 'point' ? '' : '<ul>'}<li>${words}</li>${all[i + 1]?.kind === 'point' ? '' : '</ul>'}`;
};

function bodyOf({ title, sharedAt, turns, left }: SharedChat): string {
  return `<header><div class="logo" aria-hidden="true">IQ</div><h1>${escapeHtml(title ?? 'A chat with the coach')}</h1><p class="muted">A chat with youtubeIQ's AI coach, shared on ${day(sharedAt)}.</p></header>
${turns.map((t) => `<article><div class="ask">${t.picks.length ? `<p class="muted">${t.picks.map((p) => '@' + escapeHtml(p)).join(', ')}</p>` : ''}<h2>${escapeHtml(t.question)}</h2></div>
<div class="answer">${t.answer.parts.map(partHtml).join('')}${t.answer.seen ? '<p class="muted">Some numbers here were read from a picture by the AI, and nobody checked them.</p>' : ''}<p class="muted">Answered on ${day(t.askedAt)}, with the numbers of that day.</p></div></article>`).join('\n')}
${left ? `<p class="muted">${left === 1 ? 'One question of this chat is' : `${left} questions of this chat are`} not shown here: left out by the owner, or older than 30 days.</p>` : ''}
<footer class="muted">The answers were written by an AI and can be wrong. This page shows only this chat, and its owner can switch it off at any time.</footer>`;
}

/** `chat` null: the same page for a link that never was and for one that was switched off. */
export function sendSharedChat(res: http.ServerResponse, chat: SharedChat | null) {
  res.writeHead(chat ? 200 : 404, {
    'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow, noarchive', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  });
  res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow">
<title>${escapeHtml(chat?.title ?? 'Shared chat')} | youtubeIQ</title><style>${CSS}</style></head><body><main>${chat ? bodyOf(chat)
    : '<header><div class="logo" aria-hidden="true">IQ</div><h1>This chat is not shared</h1><p class="muted">The link is wrong, or its owner switched it off.</p></header>'}</main></body></html>`);
}
