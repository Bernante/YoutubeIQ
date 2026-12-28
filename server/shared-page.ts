import type http from 'node:http';
import type { Part } from './coach-rules.ts';
import type { SharedChat } from './coach-shelf.ts';
import { MAX_AUTHOR, MAX_NOTE } from './frame-note-rules.ts';
import type { SharedReview } from './frame-notes.ts';
import { escapeHtml, randomToken } from './sign-in-tools.ts';

/*
 * The public pages of a chat with the coach and of a review that their owner shared. Anybody with the link sees them, so nothing on
 * them leads into the app, and they only hold what createCoachShelf.shared and createFrameNotes.shared give. The chat has no script.
 * Colours: web/src/styles.css.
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

/** One page of ours outside the app. `more`: what its security policy allows on top of our own fonts and styles. */
export function sendPage(res: http.ServerResponse, status: number, title: string, main: string, { css = '', more = '', form = "'none'", referrer = 'no-referrer', script = '' } = {}) {
  res.writeHead(status, {
    'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow, noarchive', 'referrer-policy': referrer, 'x-content-type-options': 'nosniff',
    'content-security-policy': `default-src 'none'; ${more}style-src 'unsafe-inline'; font-src 'self'; base-uri 'none'; form-action ${form}; frame-ancestors 'none'`,
  });
  res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow">
<title>${escapeHtml(title)} | youtubeIQ</title><style>${CSS}${css}</style></head><body><main>${main}</main>${script}</body></html>`);
}

const notShared = (what: string) => `<header><div class="logo" aria-hidden="true">IQ</div><h1>This ${what} is not shared</h1><p class="muted">The link is wrong, or its owner switched it off${what === 'review' ? ', or its time is over' : ''}.</p></header>`;

/** `chat` null: the same page for a link that never was and for one that was switched off. */
export const sendSharedChat = (res: http.ServerResponse, chat: SharedChat | null) => sendPage(res, chat ? 200 : 404, chat?.title ?? 'Shared chat', chat ? bodyOf(chat) : notShared('chat'));

const REVIEW_CSS = `main{max-width:1000px;gap:24px}[hidden]{display:none!important}.tabs{display:flex;flex-wrap:wrap;gap:8px}button{min-height:40px;padding:0 16px;border:1px solid var(--line);border-radius:999px;background:none;color:var(--ink);font:600 14px/20px Inter,sans-serif;cursor:pointer}
button[aria-pressed=true],button[type=submit]{border-color:var(--accent);background:var(--accent);color:var(--ground)}button:disabled{opacity:.5}:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.screen{aspect-ratio:16/9;max-height:70vh;width:100%;background:var(--surface-2);border-radius:8px;overflow:hidden}.screen iframe,.screen>div{width:100%;height:100%;border:0}form,label{display:grid;gap:8px}form{max-width:68ch}
input,textarea{width:100%;padding:8px 12px;border:1px solid var(--line);border-radius:12px;background:var(--ground);color:var(--ink);font:400 16px/24px Inter,sans-serif}h2{font:600 18px/27px "Space Grotesk",Inter,sans-serif}
ol{list-style:none;display:grid;gap:16px;margin:0;padding:0}li{display:grid;gap:8px;justify-items:start}ol p{white-space:pre-wrap}li img{max-width:100%;max-height:60vh;border-radius:8px}`;

/** Plain browser JavaScript. Everything anybody wrote is set as text, never as HTML. */
const REVIEW_SCRIPT = `const $=(id)=>document.getElementById(id),review=JSON.parse($('review').textContent),here=location.pathname;
let version=review.versions.at(-1),player=null,ready=false,shown=null,wanted=null;
// The same as secondText in frame-note-rules.ts: its own source can't be sent, because the build may rewrite it.
const secondText=(at)=>{const t=Math.round(at*10),s=Math.floor(t/10),h=Math.floor(s/3600),two=(x)=>String(x).padStart(2,'0');return(h?h+':'+two(Math.floor(s%3600/60)):Math.floor(s/60))+':'+two(s%60)+(t%10?'.'+t%10:'');};
const now=()=>ready?Math.min(wanted??(player.getCurrentTime()||0),43200):0;
const add=(parent,tag,set)=>parent.appendChild(Object.assign(document.createElement(tag),set));
// As in web/src/YouTubePlayer.tsx: a video that never played has no picture yet, so it starts without sound and stops there.
function go(at){if(!ready)return;if([-1,5].includes(player.getPlayerState())){wanted=at;player.mute();player.seekTo(at,true);player.playVideo();}else{player.seekTo(at,true);player.pauseVideo();}$('screen').scrollIntoView({block:'nearest'});}
function draw(){
  for(const b of $('tabs').children)b.setAttribute('aria-pressed',String(Number(b.dataset.id)===version.id));
  const notes=review.notes.filter((n)=>n.version===version.id).sort((a,b)=>a.at-b.at||a.id-b.id);
  $('notes').replaceChildren();$('none').hidden=notes.length>0;
  for(const n of notes){
    const li=add($('notes'),'li',{});
    add(li,'button',{type:'button',textContent:secondText(n.at),onclick:()=>go(n.at)}).setAttribute('aria-label','Go to '+secondText(n.at));
    add(li,'p',{textContent:n.text});
    if(n.picture)add(li,'img',{src:here+'/pictures/'+n.id,alt:'Drawing on the picture at '+secondText(n.at),loading:'lazy'});
    add(li,'p',{className:'muted',textContent:(n.author===null?'The owner':n.author+', with the link')+(n.done?' · done':'')});
  }
  if(ready&&shown!==version.videoId){shown=version.videoId;wanted=null;$('failed').hidden=true;player.cueVideoById(shown);}
}
for(const v of review.versions){const b=add($('tabs'),'button',{type:'button',textContent:'Version '+v.number,onclick:()=>{version=v;draw();}});b.dataset.id=v.id;}
$('tabs').hidden=review.versions.length<2;
draw();
setInterval(()=>{$('at').textContent=secondText(now());},250);
window.onYouTubeIframeAPIReady=()=>{shown=version.videoId;player=new YT.Player('player',{host:'https://www.youtube-nocookie.com',videoId:shown,playerVars:{playsinline:1,rel:0,origin:location.origin},events:{
  onReady:()=>{ready=true;draw();},onStateChange:({data})=>{if(data!==1||wanted===null)return;player.pauseVideo();player.seekTo(wanted,true);wanted=null;player.unMute();},onError:()=>{$('failed').hidden=false;}}});};
$('write').elements.text.onfocus=()=>{if(ready&&wanted===null)player.pauseVideo();};
$('write').onsubmit=async(e)=>{
  e.preventDefault();const f=e.target,button=f.querySelector('[type=submit]');button.disabled=true;$('said').textContent='Sending…';
  try{
    const res=await fetch(here+'/notes',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({version:version.id,at:now(),author:f.author.value,text:f.text.value})});
    const answer=await res.json();if(!res.ok)throw new Error(answer.error);
    review.notes.push(answer);f.text.value='';$('said').textContent='Your note is there.';draw();
  }catch(err){$('said').textContent='Not sent: '+err.message;}finally{button.disabled=false;}
};
add(document.head,'script',{src:'https://www.youtube.com/iframe_api',onerror:()=>{$('failed').hidden=false;}});`;

/** `review` null: the same page for a link that never was, was switched off, or is over. */
export function sendSharedReview(res: http.ServerResponse, review: SharedReview | null) {
  if (!review) return sendPage(res, 404, 'Shared review', notShared('review'));
  const nonce = randomToken();
  sendPage(res, 200, review.name, `<header><div class="logo" aria-hidden="true">IQ</div><h1>${escapeHtml(review.name)}</h1><p class="muted">Watch, stop where you want to say something, and write it down. The owner and everybody with this link can read it.</p></header>
<noscript><p>This page needs JavaScript.</p></noscript><div id="tabs" class="tabs"></div><div id="screen" class="screen"><div id="player"></div></div>
<p id="failed" role="alert" hidden>YouTube can't show this video here. Its owner may have made it private, or switched off showing it on other pages.</p>
<form id="write"><h2>Write a note at <span id="at">0:00</span></h2><label>Your name<input name="author" maxlength="${MAX_AUTHOR}" autocomplete="name" required></label><label>Note<textarea name="text" rows="3" maxlength="${MAX_NOTE}" required></textarea></label>
<div class="tabs"><button type="submit">Add the note</button></div><p id="said" class="muted" role="status"></p></form>
<section><h2>Notes</h2><p id="none" class="muted" hidden>No notes at this version yet.</p><ol id="notes"></ol></section>
<footer class="muted">This page shows only this review, and its owner can switch it off at any time. The video plays from YouTube.</footer>`, {
    css: REVIEW_CSS, form: "'self'", referrer: 'strict-origin', // YouTube plays nothing on a page that hides its address; the path with the secret part is never sent
    more: `script-src 'nonce-${nonce}' https://www.youtube.com; frame-src https://www.youtube-nocookie.com; img-src 'self'; connect-src 'self'; `,
    script: `<script type="application/json" id="review">${JSON.stringify(review).replaceAll('<', '\\u003c')}</script><script nonce="${nonce}">${REVIEW_SCRIPT}</script>`,
  });
}
