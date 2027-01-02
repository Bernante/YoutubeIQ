import type { ChannelPage, ListedVideo, Similar } from '../../server/extension-channel.ts';
import { gained, type DayTotals, type Metric } from '../../server/compare.ts';
import { toCsv } from '../../server/csv.ts';
import { timeOf } from '../../web/src/looks.ts';
import { competitorsLink } from '../../web/src/route.ts';
import { agoFrom, badgeTone, outlierText, shortNumber, vphText } from '../../web/src/score.ts';
import { SITE } from './about.ts';
import { ABOUT_SCORE, full } from './badges.ts';
import { choices, drawChart } from './chart.ts';
import { button, CSS, part, refill, refillPart, tagList, type Acts as Files, type Child } from './panel-view.ts';
import { isRpm, MAX_RPM, type Rpm, type SettingId, type Settings } from './settings.ts';
import type { Tip, Told } from './tip.ts';

const DAY = 86_400_000;
/** A guess of a month from fewer counted days than this would be too wild. */
const MIN_DAYS = 7;
export type Answer = ChannelPage | 'loading' | 'failed';
type Channel = NonNullable<ChannelPage['channel']>;

/** What a channel may have earned with the views of a month, in dollars: they are counted, the range is mine. Null without a week of counts. */
export function earnings(days: DayTotals[], { low, high }: Rpm): { low: number; high: number; views: number } | null {
  const its = gained(days, 'views', 30);
  if (!its || its.days < MIN_DAYS || its.value < 0) return null;
  const views = Math.round((its.value * 30) / its.days);
  return { low: (views * low) / 1000, high: (views * high) / 1000, views };
}
const dollars = (x: number) => (x < 10 ? `$${x.toFixed(x && x < 1 ? 2 : 0)}` : `$${shortNumber(Math.round(x))}`);
const plus = (x: number) => (x > 0 ? '+' : '') + shortNumber(x);
/** "4:05", "1:02:09". */
export function clock(seconds: number): string {
  const two = (x: number) => String(x).padStart(2, '0'), [h, m, s] = [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60];
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}
export function paceText(perWeek: number): string {
  if (!perWeek) return 'None lately';
  const perMonth = Math.round((perWeek * 30) / 7);
  return perWeek >= 1 ? `${Math.round(perWeek * 10) / 10} a week` : perMonth ? `${perMonth} a month` : 'Under 1 a month';
}
export function countryName(code: string): string {
  try { return new Intl.DisplayNames('en', { type: 'region' }).of(code) ?? code; } catch { return code; }
}
const daysText = (days: number) => `${days} day${days === 1 ? '' : 's'}`;
/** What its numbers about videos rest on. */
const basis = ({ of }: NonNullable<ChannelPage['videos']>, followed: boolean) => (followed ? `the ${full(of)} videos youtubeIQ counts` : `its newest ${full(of)} videos`);
const fileOf = ({ handle, id }: Channel) => handle.replace(/[^\p{L}\p{N}_.-]/gu, '') || id;
const trackLink = (id: string) => `${SITE}/${competitorsLink({ add: id })}`;

type Stat = { id: SettingId; name: string; text: string; told: Told };
/** Every number we have of a channel. What we don't know is left out. */
export function statsOf({ channel: c, videos, days, followed }: ChannelPage & { channel: Channel }, rpm: Rpm): Stat[] {
  const stats: Stat[] = [], add = (id: SettingId, name: string, text: string, title: string, about: string) => stats.push({ id, name, text, told: { title, text: about } });
  const read = `Read ${timeOf(c.checkedAt)}.`, week = gained(days, 'views', 7), money = earnings(days, rpm);
  add('stat-views', 'Total views', shortNumber(c.views), `${full(c.views)} views`, `All views of the channel. ${read}`);
  if (followed) {
    add('stat-gained', week ? `Views, ${daysText(week.days)}` : 'Views gained', week ? plus(week.value) : 'Soon', week ? `${full(week.value)} views in ${daysText(week.days)}` : 'Views gained',
      week ? "From youtubeIQ's own daily counts." : 'youtubeIQ counts this channel once a day. The number comes with the second count.');
  }
  if (c.subscribers !== null) add('stat-subscribers', 'Subscribers', shortNumber(c.subscribers), `${full(c.subscribers)} subscribers`, `As YouTube shows it, rounded. ${read}`);
  add('stat-videos', 'Videos', full(c.videoCount), `${full(c.videoCount)} public videos`, read);
  if (videos) {
    const { video, short } = videos.averageSeconds, each = [video !== null && `Videos: ${clock(video)}`, short !== null && `Shorts: ${clock(short)}`].filter(Boolean).join('. ');
    if (each) add('stat-length', video === null ? 'Avg Short' : 'Avg length', clock(video ?? short!), 'Average length', `${each}. From ${basis(videos, followed)}.`);
    add('stat-frequency', 'Uploads', paceText(videos.perWeek), 'Upload frequency', `Videos and Shorts of the last 90 days, or of the time ${basis(videos, followed)} cover.`);
  }
  if (c.country) add('stat-country', 'Country', countryName(c.country), countryName(c.country), 'The country the channel names itself.');
  if (money) add('stat-earnings', 'Earnings, a guess', `${dollars(money.low)}–${dollars(money.high)}`, 'Earnings a month: only a guess', guessText(money.views, rpm));
  return stats;
}
const guessText = (views: number, { low, high }: Rpm) => `About ${full(views)} views a month, times your own range of $${low} to $${high} per 1,000 views. Nobody outside the channel knows the real number, and Shorts earn far less. You set the range under Stats.`;

/** The words of the small card at a channel's name. */
export function cardText(page: ChannelPage & { channel: Channel }, rpm: Rpm): string {
  const { channel: c, followed, days } = page, week = gained(days, 'views', 7), subs = gained(days, 'subscribers', 7), money = earnings(days, rpm);
  return [
    [c.subscribers !== null && `${shortNumber(c.subscribers)} subscribers`, `${shortNumber(c.views)} views`, `${full(c.videoCount)} videos`].filter(Boolean).join(' · '),
    [c.country && countryName(c.country), `since ${new Date(c.createdAt).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}`].filter(Boolean).join(' · '),
    week && `${plus(week.value)} views${subs && subs.days === week.days ? ` and ${plus(subs.value)} subscribers` : ''} in ${daysText(week.days)}`,
    money && `Earnings a month, a guess: ${dollars(money.low)}–${dollars(money.high)}`,
    !followed && "You don't track this channel, so there is no growth to show.",
  ].filter(Boolean).join('\n');
}

const STRIP_CSS = `:host{margin:12px 0 16px;width:100%}section{max-width:none;padding:10px 12px}.row{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.stat{flex:0 1 auto;min-width:84px;padding:4px 10px}.stat button{font-size:14px;line-height:20px;white-space:nowrap}.go{margin:0}.end{margin-left:auto;display:flex;gap:8px;align-items:center}.small{padding:5px 14px;color:#f2f5f8;text-decoration:none;font:600 12px/18px Inter,Roboto,Arial,sans-serif}`;
/** The line of numbers on a channel's page. */
export function drawStrip(doc: Document, root: ShadowRoot, tip: Tip, page: Answer, settings: Settings, rpm: Rpm, acts: { open: () => void; again: () => void }) {
  const el = (tag: string, set?: Record<string, string>, ...children: Child[]) => part(doc, tag, set, ...children), hint = (text: string) => el('span', { class: 'hint', role: 'status' }, text);
  const opens = button(doc, 'Channel stats', acts.open, { class: 'go' }), again = () => button(doc, 'Try again', acts.again, { class: 'small' });
  function inside(): Child[] {
    if (page === 'loading') return [hint('Loading the numbers of this channel…')];
    if (page === 'failed') return [hint("youtubeIQ didn't answer just now."), again()];
    const { channel, paused, followed } = page;
    if (!channel) return [hint(paused ? waitText(paused.resetsAt) : 'YouTube gives no numbers for this channel just now.'), !paused && again()];
    const stats = statsOf({ ...page, channel }, rpm).filter(({ id }) => settings[id]).map(({ name, text, told }) => {
      const value = el('button', { type: 'button', 'data-key': name, 'aria-label': `${name}: ${text}`, 'aria-description': `${told.title}. ${told.text}` }, text);
      tip.on(value, told);
      return el('div', { class: 'stat' }, el('span', {}, name), value);
    });
    return [...stats, el('div', { class: 'end' }, !followed && el('a', { class: 'small', 'data-key': 'track', href: trackLink(channel.id), target: '_blank', rel: 'noopener noreferrer', title: 'youtubeIQ then counts it every day and shows how it grows.' }, 'Track this channel'), opens)];
  }
  refill(root, opens, el('style', {}, CSS + STRIP_CSS), el('section', { 'aria-label': 'youtubeIQ about this channel' }, el('div', { class: 'row' }, el('span', { class: 'mark', 'aria-hidden': 'true' }, 'IQ'), ...inside())));
}
const waitText = (resetsAt: string) => `The rest waits until ${new Date(resetsAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}: today's YouTube units for the extension are used.`;

const TABS = [['stats', 'Stats'], ['videos', 'Best videos'], ['keywords', 'Keywords'], ['similar', 'Similar'], ['export', 'Export']] as const;
export type WindowTab = (typeof TABS)[number][0];
/** `export`: how the file is coming along; `end`: why it is over. */
export type WindowShown = { page: Answer; tab: WindowTab; rpm: Rpm; similar: Similar | 'loading' | 'failed'; export: { got: number; running: boolean; end: 'done' | 'stopped' | 'paused' | 'failed' | null } };
export type WindowActs = Pick<Files, 'copy' | 'save'> & { close: () => void; open: (tab: WindowTab) => void; again: () => void; similarAgain: () => void; rpm: (rpm: Rpm) => void; start: () => void; stop: () => void };

/** YouTube gives 50 videos for 1 unit, and their numbers for another. */
export const exportCost = (videoCount: number) => 2 * Math.max(1, Math.ceil(videoCount / 50));
export const videosCsv = (videos: ListedVideo[]) => toCsv([['Video ID', 'Title', 'Link', 'Type', 'Published', 'Length (seconds)', 'Views', 'Likes', 'Comments', 'Tags'],
  ...videos.map((v) => [v.id, v.title, linkOf(v), v.short ? 'Short' : 'Video', v.publishedAt, String(v.seconds), String(v.views), String(v.likes ?? ''), String(v.comments ?? ''), v.tags.join(', ')])]);
export const exportName = (channel: Channel) => `${fileOf(channel)}-videos.csv`;
const linkOf = ({ id, short }: { id: string; short: boolean }) => `https://www.youtube.com/${short ? 'shorts/' : 'watch?v='}${id}`;

const CHARTS: Record<'gained' | Metric, { name: string; about: string }> = {
  gained: { name: 'Views a day', about: 'Views gained from one daily count to the next.' }, views: { name: 'Total views', about: 'All views of the channel.' },
  subscribers: { name: 'Subscribers', about: 'YouTube rounds them, so a big channel moves in steps.' }, videos: { name: 'Videos', about: 'All public videos.' },
};
const WINDOW_CSS = `dialog{width:min(640px,calc(100vw - 24px));max-width:none;height:min(680px,calc(100vh - 48px));max-height:none;margin:auto;padding:0;border:1px solid #232c38;border-radius:16px;background:#151b23;color:#f2f5f8;font:400 13px/19px Inter,Roboto,Arial,sans-serif;overflow-wrap:anywhere}dialog[open]{display:flex;flex-direction:column}
dialog::backdrop{background:rgb(0 0 0/.6)}.top{padding:14px 16px 10px;border-bottom:1px solid #232c38}.top .tabs{margin-top:10px;flex:none;overflow-x:auto}.top .tabs button{white-space:nowrap}.inside{flex:1;overflow:auto;overscroll-behavior:contain;padding:14px 16px}.inside>.body{margin:0}.name h2{font:600 15px/20px Inter,Roboto,Arial,sans-serif}
.numbers{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px}.numbers strong{display:block;font:600 16px/22px Inter,Roboto,Arial,sans-serif}.list{display:grid;gap:8px}.list li{display:flex;gap:10px;align-items:baseline;padding:8px 10px;border-radius:10px;background:#1c2430}.list li div{flex:1;min-width:0}.list b{white-space:nowrap}
a{color:#f2f5f8}.list a{font-weight:600;text-decoration:none}.list a:hover{text-decoration:underline}form{display:flex;flex-wrap:wrap;align-items:end;gap:8px}label{display:grid;gap:2px;color:#99a3b1;font-size:12px}input{width:90px;height:28px;padding:0 10px;border:1px solid #232c38;border-radius:999px;background:#1c2430;color:#f2f5f8;font:500 12px/18px Inter,Roboto,Arial,sans-serif}.pills{max-height:none}a.go{color:#0b0f14}`;

/** The window about a channel: made once, `draw` puts its inside anew. */
export function makeWindow(doc: Document, acts: WindowActs) {
  const el = (tag: string, set?: Record<string, string>, ...children: Child[]) => part(doc, tag, set, ...children), hint = (...text: Child[]) => el('p', { class: 'hint' }, ...text);
  const out = (href: string, text: string, set: Record<string, string> = {}) => el('a', { href, target: '_blank', rel: 'noopener noreferrer', 'data-key': text, ...set }, text);
  const host = doc.createElement('youtubeiq-channel-window'), root = host.attachShadow({ mode: 'open' }), dialog = el('dialog', { 'aria-label': 'Channel stats' }) as HTMLDialogElement, top = el('div', { class: 'top' }), inside = el('div', { class: 'inside', tabindex: '0', 'aria-label': 'What the tab shows' });
  dialog.append(top, inside);
  root.append(el('style', {}, CSS + WINDOW_CSS), dialog);
  for (const type of ['click', 'pointerdown', 'mousedown', 'mouseup', 'keydown', 'keyup', 'keypress', 'wheel']) host.addEventListener(type, (e) => e.stopPropagation(), { passive: true }); // no shortcuts of YouTube
  dialog.addEventListener('close', acts.close); // Escape too
  dialog.addEventListener('click', (e) => { if (e.target === dialog) acts.close(); }); // beside it
  let metric: keyof typeof CHARTS = 'gained', best: 'vph' | 'views' | 'outliers' = 'vph', tabNow: WindowTab | null = null;

  function charts(days: DayTotals[]): Child[] {
    const points = (of: typeof metric) => (of === 'gained' ? days.slice(1).map((d, i) => ({ at: Date.parse(d.day), value: Math.round(((d.views - days[i].views) * DAY) / (Date.parse(d.day) - Date.parse(days[i].day))) }))
      : days.flatMap((d) => (d[of] === null ? [] : [{ at: Date.parse(d.day), value: d[of] }])));
    const options = (Object.keys(CHARTS) as (typeof metric)[]).filter((of) => points(of).length > 1);
    if (!options.length) return [hint('youtubeIQ counts this channel once a day. The charts start after a few days.')];
    if (!options.includes(metric)) metric = options[0];
    const plot = el('div'), read = el('p', { class: 'hint', 'aria-live': 'polite' }), about = hint(), day = (at: number) => new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    const row = choices(doc, options.map((of) => [of, CHARTS[of].name] as const), metric, (of) => {
      metric = of;
      const { name, about: text } = CHARTS[of], some = points(of);
      about.textContent = text;
      drawChart(doc, plot, read, some, { at: day, say: ({ at, value }) => `${day(at)}: ${full(value)}`, label: `${name}, from ${full(some[0].value)} on ${day(some[0].at)} to ${full(some.at(-1)!.value)} on ${day(some.at(-1)!.at)}.` }, of === 'gained');
    });
    return [row, plot, read, about];
  }

  let guessed: { days: DayTotals[]; rpm: Rpm; it: HTMLElement } | null = null;
  /** The same part again while nothing in it changed, so that what I am typing stays. */
  function guess(days: DayTotals[], rpm: Rpm): HTMLElement {
    if (guessed?.days !== days || guessed.rpm !== rpm) guessed = { days, rpm, it: makeGuess(days, rpm) };
    return guessed.it;
  }
  function makeGuess(days: DayTotals[], rpm: Rpm): HTMLElement {
    const money = earnings(days, rpm), field = (name: string, value: number) => el('input', { type: 'number', min: '0', max: String(MAX_RPM), step: 'any', value: String(value), 'aria-label': name, 'data-key': name }) as HTMLInputElement;
    const low = field('Lowest', rpm.low), high = field('Highest', rpm.high), wrong = el('p', { class: 'red', role: 'alert' });
    const form = el('form', { novalidate: '' }, el('label', {}, 'Lowest, $ per 1,000 views', low), el('label', {}, 'Highest, $ per 1,000 views', high), el('button', { type: 'submit', class: 'small', 'data-key': 'save range' }, 'Save'));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const next = { low: low.value.trim() ? Number(low.value) : NaN, high: high.value.trim() ? Number(high.value) : NaN };
      if (isRpm(next)) acts.rpm(next);
      else wrong.textContent = `Type two numbers from 0 to ${MAX_RPM}, the lower one first.`;
    });
    return el('div', {}, el('h3', {}, 'Earnings a month, a guess'), money ? el('p', { class: 'score' }, `${dollars(money.low)}–${dollars(money.high)}`) : hint('This needs 7 days of daily counts.'), money && hint(guessText(money.views, rpm)), form, wrong);
  }

  function stats(page: ChannelPage & { channel: Channel }, rpm: Rpm): Child[] {
    const { channel, followed, mine, days } = page;
    return [
      el('div', { class: 'numbers' }, ...statsOf(page, rpm).map(({ name, text, told }) => el('div', { class: 'stat', title: `${told.title}. ${told.text}` }, el('span', {}, name), el('strong', {}, text)))),
      el('div', {}, el('h3', {}, 'Growth'), ...(followed ? charts(days) : [hint('youtubeIQ counts views and subscribers every day for the channels you track, from the day you start. Nobody can look back before that, so there is nothing to show yet.'), out(trackLink(channel.id), 'Track this channel', { class: 'go' })])),
      followed && guess(days, rpm),
      followed && !mine && el('div', {}, out(`${SITE}/${competitorsLink({ versus: channel.id })}`, 'Compare it with my channel', { class: 'go' })),
      tagList(doc, acts, fileOf(channel), 'Channel tags', 'channel', channel.tags, 'This channel has no tags of its own.'),
      hint('You choose the numbers on the channel page in the settings of the extension, under “On channel pages”.'),
    ];
  }

  function bestVideos(videos: NonNullable<ChannelPage['videos']>, followed: boolean): Child[] {
    const list = el('ul', { class: 'list' }), about = hint(), now = Date.now();
    const abouts = { vph: followed ? "The most views per hour between youtubeIQ's last two counts, or since it came out for a video counted once." : 'The most views per hour, on average since each video came out.', views: 'The most views in total.', outliers: ABOUT_SCORE };
    const row = choices(doc, [['vph', 'Trending'], ['views', 'Most viewed'], ['outliers', 'Strongest outliers']] as const, best, (by) => {
      best = by;
      about.textContent = `${abouts[by]} From ${basis(videos, followed)}, read ${timeOf(videos.checkedAt)}.`;
      list.replaceChildren(...videos[by].map((v) => el('li', {}, el('div', {}, out(linkOf(v), v.title), hint([v.short && 'Short', `${shortNumber(v.views)} views`, agoFrom(v.publishedAt, now), v.vph !== null && v.vph >= 1 && by !== 'vph' && vphText(v.vph), v.score !== null && by !== 'outliers' && outlierText(v.score)].filter(Boolean).join(' · '))),
        el('b', { class: by === 'outliers' ? badgeTone(v.score!) : 'mint' }, by === 'vph' ? `${shortNumber(v.vph!)} VPH` : by === 'views' ? shortNumber(v.views) : outlierText(v.score!)))));
      if (!videos[by].length) list.append(el('li', {}, by === 'outliers' ? 'Too few videos of one kind to say what is usual.' : 'Nothing to show.'));
    });
    return [row, about, list];
  }

  function similarTo(it: WindowShown['similar']): Child[] {
    if (it === 'loading') return [hint('Looking…')];
    if (it === 'failed') return [hint("youtubeIQ didn't answer just now."), el('div', {}, button(doc, 'Try again', acts.similarAgain, { class: 'small' }))];
    const some = (all: string[]) => all.slice(0, 3).join(', ') + (all.length > 3 ? ` and ${all.length - 3} more` : '');
    return [
      hint('Channels that came up in the same searches of yours in the last 30 days, and channels you track that use the same tags.'),
      it.channels.length > 0 ? el('ul', { class: 'list' }, ...it.channels.map((c) => el('li', {}, el('div', {}, out(`https://www.youtube.com/channel/${c.id}`, c.title), hint([c.subscribers !== null && `${shortNumber(c.subscribers)} subscribers`, c.tracked && 'You track it'].filter(Boolean).join(' · ')),
        c.searches.length > 0 && hint(`Same searches: ${some(c.searches)}`), c.tags.length > 0 && hint(`Same tags: ${some(c.tags)}`)), !c.tracked && out(trackLink(c.id), 'Track', { class: 'small', 'aria-label': `Track ${c.title}`, 'data-key': 'track ' + c.id }))))
        : !it.paused && hint('None yet. Search for topics of this channel on youtubeIQ, and the channels found with it show here.'),
      it.paused && hint(waitText(it.paused.resetsAt)),
    ];
  }

  function file({ channel, units }: ChannelPage & { channel: Channel }, { got, running, end }: WindowShown['export']): Child[] {
    const cost = exportCost(channel.videoCount), left = Math.max(0, units.limit - units.used), words = { done: `Done: ${full(got)} videos are in the file.`, stopped: `Stopped. The file has the ${full(got)} videos read so far.`, paused: `Today's YouTube units for the extension are used. The file has the ${full(got)} videos read so far.`, failed: `YouTube or youtubeIQ didn't answer. The file has the ${full(got)} videos read so far.` };
    const none = { done: 'This channel has no public videos.', stopped: 'Stopped before the first videos came.', paused: "Today's YouTube units for the extension are used. Nothing was saved.", failed: "YouTube or youtubeIQ didn't answer. Nothing was saved." };
    return [
      el('h3', {}, 'All videos as a CSV file'), hint('Title, link, type, date, length, views, likes, comments and tags of every public video, for Excel or Google Sheets.'),
      el('p', {}, `${full(channel.videoCount)} videos cost about ${full(cost)} of today's YouTube units. The extension had ${full(left)} left when this page was read.`),
      cost > left && el('p', { class: 'amber' }, 'That is more than what is left: the file will stop where the units end.'),
      el('div', {}, running ? button(doc, 'Stop and save', acts.stop, { class: 'small', 'data-key': 'export' }) : button(doc, `Get the file (about ${full(cost)} units)`, acts.start, { class: 'go', 'data-key': 'export' })),
      el('p', { role: 'status' }, running ? `${full(got)} of about ${full(channel.videoCount)} videos read… Closing this window stops it and saves those.` : end && (got ? words : none)[end]),
    ];
  }

  function bodyOf({ page, tab, rpm, similar, export: its }: WindowShown): Child[] {
    if (page === 'loading') return [hint('Loading the numbers…')];
    if (page === 'failed') return [hint("youtubeIQ didn't answer just now."), el('div', {}, button(doc, 'Try again', acts.again, { class: 'small' }))];
    const { channel, videos, paused, followed } = page;
    if (!channel) return [hint(paused ? waitText(paused.resetsAt) : 'YouTube gives no numbers for this channel just now.')];
    const known = { ...page, channel };
    if (tab === 'stats') return [...stats(known, rpm), paused && hint(waitText(paused.resetsAt))];
    if (tab === 'similar') return similarTo(similar);
    if (tab === 'export') return file(known, its);
    if (!videos) return [hint(paused ? waitText(paused.resetsAt) : "YouTube didn't give the channel's videos just now."), !paused && el('div', {}, button(doc, 'Try again', acts.again, { class: 'small' }))];
    if (tab === 'videos') return bestVideos(videos, followed);
    return [tagList(doc, acts, fileOf(channel), 'Top keywords', 'top', videos.keywords, 'These videos have no tags.'), hint(`Tags of ${basis(videos, followed)}; × says in how many of them.${videos.keywords.some((k) => k.score !== null) ? ' The green number is our keyword score.' : ''}`)];
  }

  return {
    host,
    open() {
      doc.body.append(host);
      if (dialog.showModal) dialog.showModal();
      else dialog.setAttribute('open', '');
    },
    draw(shown: WindowShown) {
      const { page, tab } = shown, channel = typeof page === 'string' ? null : page.channel, close = button(doc, '×', acts.close, { class: 'fold', 'aria-label': 'Close' });
      const tabs = el('div', { class: 'tabs', role: 'group', 'aria-label': 'What to show' }, ...TABS.map(([name, text]) => button(doc, text, () => acts.open(name), { 'aria-pressed': String(name === tab) })));
      refillPart(root, top, close, el('header', {}, el('span', { class: 'mark', 'aria-hidden': 'true' }, 'IQ'), el('div', { class: 'name' }, el('h2', {}, channel?.title ?? 'Channel stats'), channel && hint(channel.handle)), close), tabs);
      refillPart(root, inside, inside, el('div', { class: 'body' }, ...bodyOf(shown)));
      if (tab !== tabNow) inside.scrollTop = 0;
      tabNow = tab;
    },
    remove() { host.remove(); },
  };
}
