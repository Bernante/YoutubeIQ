import type { Badge } from '../../server/extension-badges.ts';
import type { History, Panel, Tag } from '../../server/extension-panel.ts';
import type { Looks } from '../../server/video-looks.ts';
import { toCsv } from '../../server/csv.ts';
import { competitorsLink } from '../../web/src/route.ts';
import { ABOUT_CHANGES, changeName, effect, noChanges, placeText, thumbnails, timeOf } from '../../web/src/looks.ts';
import { badgeTone, outlierText, shortNumber, vphText } from '../../web/src/score.ts';
import { SITE } from './about.ts';
import { choices, drawChart } from './chart.ts';
import { ABOUT_SCORE, NO_SCORE, SCORE_COST, full, sinceText } from './badges.ts';
import type { Tip, Told } from './tip.ts';

const DAY = 86_400_000;
export type Tab = 'performance' | 'overview';
/** `panel`: 'loading', or 'failed' when no answer came. `scoring`: how the outlier score I clicked for is doing. */
export type Shown = { id: string; closed: boolean; tab: Tab; panel: Panel | 'loading' | 'failed'; scoring?: 'busy' | 'failed' | 'paused' };
export type Acts = { close: (closed: boolean) => void; open: (tab: Tab) => void; again: () => void; score: () => void; copy: (text: string) => Promise<void>; save: (csv: string, name: string) => void };

/* A small world of its own, as in notice.ts, dark on both of YouTube's themes. Colours: web/src/styles.css. */
export const CSS = `:host{all:initial;display:block;margin:0 0 16px}
*{box-sizing:border-box;margin:0;padding:0}section{max-width:560px;padding:12px;border:1px solid #232c38;border-radius:16px;background:#151b23;color:#f2f5f8;font:400 13px/19px Inter,Roboto,Arial,sans-serif;overflow-wrap:anywhere}
header{display:flex;align-items:center;gap:8px}.mark{flex:none;display:grid;place-items:center;width:28px;height:28px;border-radius:8px;background:#2fe0a0;color:#0b0f14;font:700 12px/1 Inter,Roboto,Arial,sans-serif}
.name{flex:1;font-weight:600}.tabs{flex:1;display:flex;gap:4px;padding:3px;border-radius:999px;background:#0b0f14}button,.go{font:600 12px/18px Inter,Roboto,Arial,sans-serif;color:#f2f5f8;border:0;background:none;cursor:pointer}
.tabs button{flex:1;min-width:0;padding:4px 6px;border-radius:999px;color:#99a3b1}.tabs [aria-pressed=true]{background:#252f3d;color:#f2f5f8}
.fold{flex:none;width:28px;height:28px;border-radius:50%;font-size:16px;line-height:1}.fold:hover,.small:hover,.stat button:hover{background:#252f3d}:focus-visible{outline:2px solid #2fe0a0;outline-offset:1px}
.body{display:grid;gap:14px;margin-top:12px}.loading{min-height:120px;place-content:center;color:#99a3b1}.stats{display:flex;gap:8px}.stat{flex:1;min-width:0;padding:8px;border-radius:10px;background:#1c2430;text-align:center}
.stat span{display:block;color:#99a3b1;font-size:11px;line-height:15px}.stat button{width:100%;margin-top:2px;padding:2px 0;border-radius:6px;font-size:16px;line-height:22px}.stat .words{font-size:12px}
.mint{color:#2fe0a0!important}.amber{color:#ffb547!important}.red{color:#ff8c8c!important}.grey{color:#99a3b1!important}h3{font:600 13px/19px Inter,Roboto,Arial,sans-serif}.line{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-bottom:6px}.line h3{flex:1}
.hint{color:#99a3b1;font-size:12px;line-height:17px}.small{padding:2px 8px;border-radius:999px;background:#1c2430}.small[aria-pressed=true]{background:#252f3d;color:#2fe0a0}
.go{display:inline-block;margin-top:8px;padding:6px 14px;border-radius:999px;background:#2fe0a0;color:#0b0f14;text-decoration:none}svg{display:block;width:100%;height:auto;touch-action:pan-y}svg text{fill:#99a3b1;font:400 10px Inter,Roboto,Arial,sans-serif}
.key{display:inline-block;width:14px;margin-right:4px;border-top:2px solid #2fe0a0;vertical-align:middle}.key.usual{border-top:2px dashed #99a3b1;margin-left:10px}ul{list-style:none}.pills{display:flex;flex-wrap:wrap;gap:4px;max-height:190px;overflow:auto}.pills li{padding:1px 8px;border-radius:999px;background:#1c2430;font-size:12px;line-height:20px}
.checks li{display:flex;gap:6px;padding:2px 0;font-size:12px;line-height:18px}.checks li span:nth-child(2){flex:1}.score{font:700 22px/26px Inter,Roboto,Arial,sans-serif}.about strong{font-size:15px}
.gallery{margin-bottom:10px}.gallery img,.pair img{display:block;width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:8px;background:#0b0f14}.gallery .line{margin:6px 0 0}.gallery .hint{flex:1}.gallery a{color:#f2f5f8;font-weight:600;font-size:12px;line-height:18px;text-decoration:none}.gallery a:hover{background:#252f3d}
.changes{display:grid;gap:10px;margin-bottom:8px}.changes li{padding:8px;border-radius:10px;background:#1c2430}.pair{display:flex;gap:6px;margin-top:6px}.pair img{flex:1;min-width:0;width:0}.changes b{color:#99a3b1;font-weight:400}`;

export type Child = Node | string | null | undefined | false;
/** Built part by part: YouTube's pages forbid HTML as text, and what comes from YouTube is only ever text here. */
export function part(doc: Document, tag: string, set: Record<string, string> = {}, ...children: Child[]): HTMLElement {
  const it = doc.createElement(tag);
  for (const [name, value] of Object.entries(set)) it.setAttribute(name, value);
  it.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return it;
}
export function button(doc: Document, text: string, act: (it: HTMLElement) => void, set: Record<string, string> = {}): HTMLElement {
  const it = part(doc, 'button', { type: 'button', 'data-key': text, ...set }, text);
  it.addEventListener('click', () => act(it));
  return it;
}

/** "8 hours", "12 days". */
function ageText(ms: number): string {
  if (ms < 1_800_000) return 'under an hour';
  const [count, unit] = ms < 2 * DAY ? [Math.round(ms / 3_600_000), 'hour'] : [Math.round(ms / DAY), 'day'];
  return `${count} ${unit}${count === 1 ? '' : 's'}`;
}
const views = (x: number) => `${full(x)} view${x === 1 ? '' : 's'}`;

const PERIODS = [['First day', 1], ['7 days', 7], ['28 days', 28]] as const;
/** Changes shown before I ask for all of them. */
const FEW = 3;

/** Our counts of a video, and what was usual for its channel at the same age. */
function chart(doc: Document, points: History['points']): HTMLElement {
  const box = part(doc, 'div'), plot = part(doc, 'div'), read = part(doc, 'p', { class: 'hint', 'aria-live': 'polite' }), last = points.at(-1)!;
  const draw = (some: History['points']) => drawChart(doc, plot, read, some.map((p) => ({ at: p.age, value: p.views, usual: p.usual })), {
    at: ageText, say: ({ at, value, usual }) => `At ${ageText(at)}: ${views(value)}${usual === null || usual === undefined ? '' : `, usually ${full(usual)}`}`,
    label: `Views over time, from ${views(some[0].views)} at ${ageText(some[0].age)} to ${views(some.at(-1)!.views)} at ${ageText(some.at(-1)!.age)}.`,
  });
  // Only periods that show something else than all of it.
  const periods = [...PERIODS.map(([name, days]) => [name, points.filter((p) => p.age <= days * DAY)] as const).filter(([, some]) => some.length > 1 && some.at(-1)!.age < last.age), ['All', points] as const];
  if (periods.length > 1) box.append(choices<string>(doc, periods.map(([name]) => [name, name] as const), 'All', (name) => draw(periods.find(([its]) => its === name)![1])));
  else draw(points);
  const known = points.some((p, i) => i > 0 && p.usual !== null && points[i - 1].usual !== null); // two in a row make a line
  box.append(plot, read, part(doc, 'p', { class: 'hint' }, part(doc, 'span', { class: 'key' }), 'This video', ...(known ? [part(doc, 'span', { class: 'key usual' }), 'Usual for this channel'] : [])));
  return box;
}

/** A video's title and thumbnail changes, and its thumbnails to page through. */
function lookHistory(doc: Document, id: string, looks: Looks): HTMLElement {
  const el = (tag: string, set?: Record<string, string>, ...children: Child[]) => part(doc, tag, set, ...children), hint = (text: string) => el('p', { class: 'hint' }, text);
  const { changes } = looks, pictures = thumbnails(id, looks), list = el('ul', { class: 'changes' }), none = noChanges(looks);
  const picture = (src: string, alt: string) => el('img', { src, alt });

  function gallery() {
    const img = picture(pictures[0].picture, 'Thumbnail') as HTMLImageElement, says = el('span', { class: 'hint', 'aria-live': 'polite' }), save = el('a', { class: 'small', 'data-key': 'download' }, 'Download') as HTMLAnchorElement;
    let at = 0;
    const go = (step: number) => {
      at = (at + step + pictures.length) % pictures.length;
      img.src = save.href = pictures[at].picture;
      save.download = pictures[at].file;
      says.textContent = placeText(pictures, at);
    };
    go(0);
    const arrow = (text: string, name: string, step: number) => pictures.length > 1 && button(doc, text, () => go(step), { class: 'small', 'aria-label': name, 'data-key': name });
    return el('div', { class: 'gallery' }, img, el('div', { class: 'line' }, says, arrow('‹', 'Newer thumbnail', -1), arrow('›', 'Older thumbnail', 1), save));
  }

  const items = changes.map((c) => {
    const { text, tone } = effect(c);
    return el('li', {}, el('strong', {}, changeName(c)), hint(timeOf(c.changedAt)), el('p', { class: tone }, text), c.kind === 'title'
      ? el('p', {}, el('b', {}, 'Before: '), c.before, el('br'), el('b', {}, 'After: '), c.after)
      : el('div', { class: 'pair' }, picture(c.before, 'Thumbnail before'), picture(c.after, 'Thumbnail after')));
  });
  const show = (all: boolean) => list.replaceChildren(...(all ? items : items.slice(0, FEW)));
  show(false);
  const more = items.length > FEW && button(doc, `All ${items.length} changes`, (it) => {
    const all = list.childElementCount === FEW;
    show(all);
    it.textContent = all ? 'Newest only' : `All ${items.length} changes`;
    it.setAttribute('aria-expanded', String(all));
  }, { class: 'small', 'data-key': 'all changes', 'aria-expanded': 'false' });
  return el('div', {}, el('h3', {}, 'Title and thumbnail history'), pictures.length > 0 && gallery(), none ? hint(none) : list, more, items.length > 0 && hint(ABOUT_CHANGES));
}

/** Copies on a click, and says how that went. */
export function copyButton(doc: Document, name: string, text: string, copy: Acts['copy'], set: Record<string, string>): HTMLElement {
  return button(doc, name, (it) => {
    const say = (words: string) => { it.textContent = words; setTimeout(() => { it.textContent = name; }, 2_000); };
    copy(text).then(() => say('Copied'), () => say('Copy failed'));
  }, { class: 'small', 'aria-live': 'polite', ...set });
}
/** Puts a new inside in place of the old one. The button I was on keeps the focus; when it is gone, `or` gets it. */
export function refill(root: ShadowRoot, or: HTMLElement, ...inside: Node[]) {
  refillPart(root, root, or, ...inside);
}
/** The same for a part of `root`. */
export function refillPart(root: ShadowRoot, into: ParentNode, or: HTMLElement, ...inside: Node[]) {
  const at = root.activeElement as HTMLElement | null, focused = at && into.contains(at) ? at.dataset.key : undefined;
  into.replaceChildren(...inside);
  if (focused) ([...root.querySelectorAll<HTMLElement>('[data-key]')].find((it) => it.dataset.key === focused) ?? or).focus();
}

/** Tags with their score, and with `count` in how many videos they are, to copy and to save as `file`-`kind`-tags.csv. */
export function tagList(doc: Document, { copy: toCopy, save }: Pick<Acts, 'copy' | 'save'>, file: string, title: string, kind: string, tags: (Tag & { count?: number })[], none: string): HTMLElement {
  const el = (tag: string, set?: Record<string, string>, ...children: Child[]) => part(doc, tag, set, ...children), counted = tags.some((t) => t.count !== undefined);
  const copy = copyButton(doc, 'Copy', tags.map((t) => t.tag).join(', '), toCopy, { 'aria-label': `Copy ${title.toLowerCase()}`, 'data-key': 'copy ' + kind });
  const rows = tags.map((t) => [t.tag, ...(counted ? [String(t.count)] : []), t.score === null ? '' : String(t.score)]);
  const csv = button(doc, 'CSV', () => save(toCsv([['tag', ...(counted ? ['videos'] : []), 'keyword score'], ...rows]), `${file}-${kind}-tags.csv`), { class: 'small', 'aria-label': `Save ${title.toLowerCase()} as a CSV file`, 'data-key': 'csv ' + kind });
  return el('div', {}, el('div', { class: 'line' }, el('h3', {}, tags.length ? `${title} (${tags.length})` : title), ...(tags.length ? [copy, csv] : [])),
    tags.length ? el('ul', { class: 'pills', tabindex: '0', 'aria-label': title }, ...tags.map(({ tag, score, count }) => el('li', {}, tag, count !== undefined && el('b', { class: 'grey', title: 'Videos with this tag' }, ` ×${count}`), score !== null && el('b', { class: 'mint', title: 'Keyword score' }, ` ${Math.round(score)}`)))) : el('p', { class: 'hint' }, none));
}

/** What makes the panel's inside, anew for each change. */
export function drawPanel(doc: Document, root: ShadowRoot, tip: Tip, { id, closed, tab, panel, scoring }: Shown, acts: Acts) {
  const el = (tag: string, set?: Record<string, string>, ...children: Child[]) => part(doc, tag, set, ...children);
  const hint = (...text: Child[]) => el('p', { class: 'hint' }, ...text);

  function stat(name: string, text: string, tone: string, told: Told, click?: () => void) {
    const value = el('button', { type: 'button', class: tone, 'data-key': name, 'aria-label': `${name}: ${text}`, 'aria-description': `${told.title}. ${told.text}` }, text);
    tip.on(value, told, click);
    return el('div', { class: 'stat' }, el('span', {}, name), value);
  }

  function outlier({ outlier: score }: Badge) {
    const name = 'Outlier score';
    if (typeof score === 'number') return stat(name, outlierText(score), badgeTone(score), { title: `Outlier score: ${outlierText(score)}`, text: ABOUT_SCORE });
    if (score === null) return stat(name, 'No score', 'grey words', { title: 'No outlier score', text: NO_SCORE });
    if (scoring === 'busy') return stat(name, 'Working…', 'grey words', { title: name, text: ABOUT_SCORE }, () => {});
    const text = scoring === 'failed' ? 'Try again' : scoring === 'paused' ? 'Paused' : 'Work it out';
    const why = scoring === 'failed' ? "YouTube or youtubeIQ didn't answer. " : scoring === 'paused' ? 'The extension has used its YouTube units for today. ' : '';
    return stat(name, text, 'mint words', { title: name, text: `${why}${ABOUT_SCORE} ${SCORE_COST}` }, acts.score);
  }

  function performance({ video, history, looks, followed, channel }: Panel): Child[] {
    const stats = el('div', { class: 'stats' });
    if (video) {
      const { vph, since, views: seen, likes, comments, checkedAt } = video;
      stats.append(outlier(video));
      if (vph !== null) stats.append(stat('Views per hour', vph < 1 ? 'Under 1' : vphText(vph)!.replace(' VPH', ''), vph < 1 ? 'grey words' : '', { title: `${full(vph)} views per hour`, text: `${sinceText(since)} Counted ${timeOf(checkedAt)}.` }));
      if (likes !== null && seen > 0) {
        const rate = `${((100 * (likes + (comments ?? 0))) / seen).toFixed(1)}%`;
        stats.append(stat('Engagement', rate, '', { title: `Engagement: ${rate}`, text: `${full(likes)} likes${comments === null ? '' : ` and ${full(comments)} comments`} on ${views(seen)}.` }));
      }
    }
    const over = el('div', {}, el('h3', {}, 'Views over time'));
    if (!followed) {
      over.append(hint('youtubeIQ counts views over time for the channels you track.'));
      const add = channel?.id ?? video?.channelId;
      if (add) over.append(el('a', { class: 'go', href: `${SITE}/${competitorsLink({ add })}`, target: '_blank', rel: 'noopener noreferrer' }, 'Track this channel'));
    } else if (!history || history.points.length < 2) {
      over.append(hint(history?.points.length ? 'youtubeIQ has counted this video once so far. The chart starts with the second count.' : "You track this channel, but youtubeIQ hasn't counted this video yet, or not in the last 30 days."));
    } else {
      over.append(hint(history.times === null ? "Too few of the channel's earlier videos were counted at this age to say what is usual."
        : `${outlierText(history.times)} the views the channel's earlier videos usually had at this age.`), chart(doc, history.points));
    }
    return [stats.childElementCount > 0 && stats, over, looks && lookHistory(doc, id, looks), video && hint(`${views(video.views)}, counted ${timeOf(video.checkedAt)}.`)];
  }

  function overview({ texts, channel, paused }: Panel): Child[] {
    const month = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
    return [
      channel && el('div', { class: 'about' }, el('strong', {}, channel.title), hint(channel.handle), el('ul', { class: 'pills' }, ...[
        channel.subscribers !== null && `${shortNumber(channel.subscribers)} subscribers`, `${full(channel.videoCount)} video${channel.videoCount === 1 ? '' : 's'}`, `${shortNumber(channel.views)} view${channel.views === 1 ? '' : 's'}`,
        channel.videoCount > 0 && `${shortNumber(Math.round(channel.views / channel.videoCount))} views a video`, `since ${month(channel.createdAt)}`,
      ].flatMap((text) => (text ? [el('li', {}, text)] : [])))),
      texts && el('div', {}, el('div', { class: 'line' }, el('h3', {}, 'SEO score'), el('span', { class: 'score' }, String(texts.seo.score)), el('span', { class: 'hint' }, '/ 100')),
        hint("youtubeIQ's own count of what helps a video to be found. Not a forecast of views."),
        el('ul', { class: 'checks' }, ...texts.seo.checks.map((c) => el('li', {}, el('span', { class: c.ok ? 'mint' : 'red', role: 'img', 'aria-label': c.ok ? 'Yes' : 'No' }, c.ok ? '✓' : '✗'), el('span', {}, c.text), el('span', { class: 'grey' }, `${c.ok ? c.of : 0}/${c.of}`))))),
      texts && el('div', {}, el('h3', {}, 'Words that can limit ads'), ...(texts.risks.length ? texts.risks.map((r) => el('p', {}, el('b', { class: 'amber' }, r.name), `: ${r.found.map((f) => `${f.word} (${f.fields.join(', ')})`).join(', ')}`, hint(r.why))) : [hint('None of the words on our own list, in title, description or tags.')])),
      texts && tagList(doc, acts, id, 'Video tags', 'video', texts.tags, 'This video has no tags.'),
      channel && tagList(doc, acts, id, 'Channel tags', 'channel', channel.tags, 'This channel has no tags.'),
      (texts || channel) && hint(`${[...(texts?.tags ?? []), ...(channel?.tags ?? [])].some((t) => t.score !== null) ? 'The number at a tag is our keyword score. ' : ''}Read ${timeOf((texts ?? channel)!.checkedAt)}, kept for a day.`),
      !paused && !(texts && channel) && el('div', {}, hint("YouTube didn't give all of this just now."), again()),
    ];
  }

  const again = () => button(doc, 'Try again', acts.again, { class: 'small' });
  function body(): HTMLElement {
    if (panel === 'loading') return el('div', { class: 'body loading', role: 'status' }, 'Loading the numbers…');
    if (panel === 'failed') return el('div', { class: 'body' }, hint("youtubeIQ didn't answer just now."), el('div', {}, again()));
    const { video, texts, channel, paused } = panel;
    if (!video && !texts && !channel && !paused) return el('div', { class: 'body' }, hint('YouTube gives no numbers for this video just now.'), el('div', {}, again()));
    const parts = (tab === 'performance' ? performance(panel) : overview(panel)).filter((p) => p !== null && p !== false);
    const wait = paused && (tab === 'performance' ? !video : !texts || !channel) && hint(`The rest waits until ${new Date(paused.resetsAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}: today's YouTube units for the extension are used.`);
    return el('div', { class: 'body' }, ...(tab === 'performance' && !video && paused ? [wait] : [...parts, wait]));
  }

  const tabs = el('div', { class: 'tabs', role: 'group', 'aria-label': 'What to show' }, ...(['performance', 'overview'] as const).map((name) => button(doc, name === 'performance' ? 'Performance' : 'Overview', () => acts.open(name), { 'aria-pressed': String(tab === name) })));
  const fold = button(doc, closed ? '+' : '–', () => acts.close(!closed), { class: 'fold', 'data-key': 'fold', 'aria-expanded': String(!closed), 'aria-label': closed ? 'Open the youtubeIQ panel' : 'Close the youtubeIQ panel' });
  refill(root, fold, el('style', {}, CSS), el('section', { 'aria-label': 'youtubeIQ about this video' }, el('header', {}, el('span', { class: 'mark', 'aria-hidden': 'true' }, 'IQ'), closed ? el('span', { class: 'name' }, 'youtubeIQ') : tabs, fold), !closed && body()));
}
