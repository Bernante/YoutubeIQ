import type { Badge, Badges } from '../../server/extension-badges.ts';
import { badgeTone, outlierText, shortNumber, vphText } from '../../web/src/score.ts';
import { createCards } from './cards.ts';
import type { Settings } from './settings.ts';
import { createTip, type Told } from './tip.ts';

/** A channel under this many subscribers is a small one. */
const SMALL = 10_000;
/** From this score on a video stands out. */
const OUTLIER = 2;
const MINUTE = 60_000, FRESH = 30 * MINUTE, RETRY = 5 * MINUTE;
/** YouTube shows its cards in waves. Each question costs units of its own, so the waves are gathered: this long at first, then a question at most every 1.5 seconds. */
const GATHER = 300, BETWEEN = 1_500, AT_ONCE = 50, MAX_KNOWN = 3_000;
/** Pages with badges: home, search, subscriptions, and next to a video. */
const PAGES = /^\/(results|watch|feed\/subscriptions(\/shorts)?)?$/;
const SWITCHES = ['badge-vph', 'badge-outlier', 'badge-subscribers', 'badge-date'] as const;

type Tone = ReturnType<typeof badgeTone> | 'plain';
type Chip = { text: string; tone: Tone; told: Omit<Told, 'button'>; click?: (chip: HTMLElement) => void };
/** `asked`: I clicked for this video's score. */
type Known = { badge: Badge | null; at: number; asked?: 'done' | 'failed' | 'paused' };

/* As in notice.ts: a small world of its own, dark on both of YouTube's themes. Colours: web/src/styles.css. */
const CSS = `:host{all:initial;display:block;margin:4px 0 2px}
div{display:flex;flex-wrap:wrap;gap:4px}button{all:unset;box-sizing:border-box;padding:0 7px;border:1px solid #232c38;border-radius:999px;background:#151b23;color:#f2f5f8;font:500 11px/18px Inter,Roboto,Arial,sans-serif;white-space:nowrap;cursor:pointer}
button:hover{background:#1c2430}button:focus-visible{outline:2px solid #2fe0a0;outline-offset:1px}.mint{color:#2fe0a0}.amber{color:#ffb547}.red{color:#ff8c8c}.grey{color:#99a3b1}[aria-disabled]{cursor:default}`;

export const full = (x: number) => x.toLocaleString('en-US');
/** "Dec 5", or "Dec 5, 2025" in another year. */
const dayOf = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(new Date(iso).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
export const timeOf = (iso: string) => new Date(iso).toLocaleString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export const sinceText = (since: Badge['since']) => (since === 'check' ? 'Between our last two counts of this video.' : 'On average since the video came out.');
export const ABOUT_SCORE = 'The views of this video against the usual views of its channel: the middle one of 10 videos of the same kind.';
export const SCORE_COST = "youtubeIQ doesn't follow this channel. A click works the score out, for 4 to 7 of today's YouTube units.";
export const NO_SCORE = 'The channel has fewer than 5 videos of this kind to compare with, or this one looks like a paid ad.';

/** What a card says about its video. A number we don't have is left out. */
function chipsOf({ badge, asked }: Known & { badge: Badge }, settings: Settings, score: (chip: HTMLElement) => void): Chip[] {
  const { vph, since, outlier, subscribers, short, publishedAt, checkedAt } = badge, chips: Chip[] = [];
  const speed = vphText(vph);
  if (settings['badge-vph'] && speed) {
    chips.push({ text: speed, tone: 'plain', told: { title: `${full(vph!)} views per hour`, text: `${sinceText(since)} Counted ${timeOf(checkedAt)}.` } });
  }
  if (settings['badge-outlier']) {
    const about = ABOUT_SCORE;
    if (typeof outlier === 'number' && outlier >= OUTLIER) chips.push({ text: outlierText(outlier), tone: badgeTone(outlier), told: { title: `Outlier score: ${outlierText(outlier)}`, text: about } });
    else if (outlier === 'ask') {
      const cost = SCORE_COST;
      chips.push(asked === 'paused' ? { text: 'Paused', tone: 'grey', told: { title: 'No score just now', text: "The extension has used its YouTube units for today. The limit stands on youtubeIQ, page “Install extension”." }, click: score }
        : asked === 'failed' ? { text: 'Try again', tone: 'grey', told: { title: "The score didn't come", text: `YouTube or youtubeIQ didn't answer. ${cost}` }, click: score } : { text: 'Outlier?', tone: 'grey', told: { title: 'Outlier score', text: `${about} ${cost}` }, click: score });
    } else if (asked) {
      chips.push(outlier === null ? { text: 'No score', tone: 'grey', told: { title: 'No outlier score', text: NO_SCORE } }
        : { text: 'Under 2x', tone: 'grey', told: { title: `Outlier score: ${outlier}x`, text: `${about} From 2x on a video counts as an outlier.` } });
    }
  }
  if (settings['badge-subscribers'] && subscribers !== null) {
    const small = subscribers < SMALL, count = `${shortNumber(subscribers)} subs`;
    chips.push({ text: small ? `Small channel · ${count}` : count, tone: small ? 'mint' : 'plain', told: { title: `${full(subscribers)} subscribers`, text: `As YouTube shows it, rounded. Under ${full(SMALL)} we call it a small channel.` } });
  }
  if (settings['badge-date'] && short) chips.push({ text: dayOf(publishedAt), tone: 'plain', told: { title: 'Publishing date', text: `This Short came out on ${timeOf(publishedAt)}, in your computer's time.` } });
  return chips;
}

type Deps = {
  doc: Document;
  /** Both ask our server through the background worker; `undefined`: no answer. */
  numbers: (ids: string[]) => Promise<Badges | undefined>;
  score: (id: string) => Promise<Badges | undefined>;
  /** The day's units are used. */
  onPaused: (paused: NonNullable<Badges['paused']>) => void;
  /** Turns the switch for all badges. */
  turn: (on: boolean) => Promise<void>;
};

/** The badges on YouTube's video cards. Nothing happens before `show` gives the settings. */
export function createBadges({ doc, numbers, score, onPaused, turn }: Deps) {
  const known = new Map<string, Known>(), waiting = new Set<string>(), busy = new Set<string>(), scoring = new Set<string>(), tip = createTip(doc);
  let settings: Settings | null = null, cards: ReturnType<typeof createCards> | null = null, timer: ReturnType<typeof setTimeout> | undefined, askedAt = 0;

  function keep(id: string, now: Known) {
    known.delete(id); // the newest stand last
    known.set(id, now);
    if (known.size > MAX_KNOWN) known.delete(known.keys().next().value!);
  }

  function want(id: string) {
    if (busy.has(id)) return;
    waiting.add(id);
    timer ??= setTimeout(() => {
      timer = undefined;
      askedAt = Date.now();
      const ids = [...waiting];
      waiting.clear();
      for (let i = 0; i < ids.length; i += AT_ONCE) void fetchThese(ids.slice(i, i + AT_ONCE));
    }, Math.max(GATHER, askedAt + BETWEEN - Date.now()));
  }

  async function fetchThese(ids: string[]) {
    for (const id of ids) busy.add(id);
    const answer = await numbers(ids).catch(() => undefined), found = new Map(answer?.videos.map((v) => [v.id, v])), at = Date.now();
    for (const id of ids) {
      busy.delete(id);
      const before = known.get(id);
      // Without an answer for it, what we knew stays.
      keep(id, { badge: found.get(id) ?? (answer && !answer.paused ? null : before?.badge ?? null), at, asked: before?.asked === 'done' ? 'done' : undefined });
    }
    if (answer?.paused) onPaused(answer.paused);
    cards?.look();
  }

  async function askScore(id: string, chip: HTMLElement) {
    if (scoring.has(id)) return; // the same video can stand on two cards
    scoring.add(id);
    chip.setAttribute('aria-disabled', 'true');
    chip.textContent = 'Working…';
    const answer = await score(id).catch(() => undefined), badge = answer?.videos[0], before = known.get(id);
    scoring.delete(id);
    if (answer?.paused) onPaused(answer.paused);
    if (badge) keep(id, { badge, at: Date.now(), asked: badge.outlier !== 'ask' ? 'done' : answer.paused ? 'paused' : 'failed' });
    else if (before) keep(id, { ...before, asked: 'failed' });
    cards?.renew(id);
  }

  async function hide(at: HTMLElement) {
    const place = at.getBoundingClientRect(); // the badge itself goes now
    try { await turn(false); } catch { return; }
    tip.note(place, { title: 'Badges hidden', text: "To turn them on again later: the IQ button in Chrome's toolbar, then Settings, then “Badges on videos”.", button: { text: 'Show them again', act: () => void turn(true).catch(() => {}) } });
  }

  function make(id: string): Element | null {
    const now = known.get(id);
    if (!now || Date.now() - now.at > (now.badge ? FRESH : RETRY)) want(id);
    if (!now?.badge || !settings) return null;
    const chips = chipsOf(now as Known & { badge: Badge }, settings, (chip) => void askScore(id, chip));
    if (!chips.length) return null;
    const host = doc.createElement('youtubeiq-badges'), style = doc.createElement('style'), row = doc.createElement('div');
    style.textContent = CSS;
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', 'youtubeIQ');
    for (const { text, tone, told, click } of chips) {
      const chip = doc.createElement('button');
      chip.type = 'button';
      chip.className = tone;
      chip.textContent = text;
      chip.setAttribute('aria-description', `${told.title}. ${told.text}`);
      tip.on(chip, { ...told, button: { text: 'Hide badges', act: () => void hide(chip) } }, click && (() => click(chip)));
      row.append(chip);
    }
    host.attachShadow({ mode: 'open' }).append(style, row);
    for (const type of ['click', 'pointerdown', 'mousedown', 'mouseup', 'keydown', 'keyup']) host.addEventListener(type, (e) => e.stopPropagation()); // else the card opens its video
    return host;
  }

  /** Takes the badges away, and the questions that wait. */
  function forget() {
    clearTimeout(timer);
    timer = undefined;
    waiting.clear();
    cards?.stop();
    cards = null;
  }

  return {
    /** null: no badges now. */
    show(now: Settings | null) {
      const same = settings && now && SWITCHES.every((id) => settings![id] === now[id]);
      settings = now;
      tip.leave(); // I went to another page: its badge is gone
      if (same) return;
      if (!now || !SWITCHES.some((id) => now[id])) {
        forget();
      } else if (cards) cards.renew();
      else cards = createCards(doc, { on: () => PAGES.test(doc.location.pathname), make, gone: tip.check });
    },
    stop() {
      forget();
      settings = null;
      tip.hide();
    },
  };
}
