import type { State } from './about.ts';
import { createBadges } from './badges.ts';
import { createChannel } from './channel.ts';
import { makeNotice, type Trouble } from './notice.ts';
import { createNumbers } from './numbers.ts';
import { createFilters } from './filters.ts';
import { createPage, PLACES } from './page.ts';
import { createPanel } from './panel.ts';
import { createSearch } from './search.ts';
import { createMenuLinks } from './menu-links.ts';
import { createToolbar } from './toolbar.ts';
import { SETTINGS, type AiMode, type SettingId, type Settings } from './settings.ts';

type Deps = Pick<Parameters<typeof createBadges>[0], 'doc' | 'turn'> & Pick<Parameters<typeof createPanel>[0], 'panel' | 'isClosed' | 'saveClosed' | 'copy' | 'save'> & Pick<Parameters<typeof createSearch>[0], 'look' | 'scoreTerm' | 'results' | 'isCompanionClosed' | 'saveCompanionClosed'> & Pick<Parameters<typeof createFilters>[0], 'saveAi' | 'hideShorts' | 'labelled' | 'saw'> & Pick<Parameters<typeof createChannel>[0], 'channel' | 'similar' | 'channelVideos' | 'rpm' | 'saveRpm'> & Pick<Parameters<typeof createToolbar>[0], 'toolbar' | 'open'> & {
  numbers: Parameters<typeof createNumbers>[0]['ask'];
  score: Parameters<typeof createNumbers>[0]['askScore'];
  /** What happens to videos made with AI: `show` unless I chose something else. */
  aiMode: () => Promise<AiMode>;
  /** How the connection stands; fails when the extension was reloaded or removed while this page stayed open. */
  state: () => Promise<State | undefined>;
  settings: () => Promise<Settings>;
  onSettings: (then: () => void) => () => void;
};

/** Everything the extension does on a page of YouTube. Returns how to stop it. */
export function onYouTube({ doc, state, settings, onSettings, numbers, turn, score, look: lookUp, scoreTerm, results, isCompanionClosed, saveCompanionClosed, aiMode, saveAi, hideShorts, labelled, saw, channel: aboutChannel, similar, channelVideos, rpm, saveRpm, toolbar: ownNumbers, open, ...panelNeeds }: Deps, times: Parameters<typeof createPanel>[1] & { filters?: Parameters<typeof createFilters>[1]; searchSettle?: number; channel?: Parameters<typeof createChannel>[1]; toolbar?: Parameters<typeof createToolbar>[1] } = {}): () => void {
  const page = createPage(doc);
  type Kind = State | 'paused';
  let shown: Kind = 'ok', closed: Kind | null = null, remove = () => {}, latest = 0, paused: Exclude<Trouble, string> | null = null;
  const onPaused = (now: Exclude<Trouble, string>) => {
    const before = paused;
    paused = now.limit ? now : null; // a limit of 0 is my own choice, no news
    if (!before && paused) void look();
  };
  const known = createNumbers({ ask: numbers, askScore: score, onPaused });
  const badges = createBadges({ doc, numbers: known, turn }), panel = createPanel({ doc, page, score, onPaused, ...panelNeeds }, times);
  const search = createSearch({ doc, page, look: lookUp, scoreTerm, results, isCompanionClosed, saveCompanionClosed, onPaused, copy: panelNeeds.copy }, { settle: times.searchSettle });
  const filters = createFilters({ doc, page, numbers: known, saveAi, hideShorts, labelled, saw, save: panelNeeds.save }, times.filters);

  const channel = createChannel({ doc, page, channel: aboutChannel, similar, channelVideos, rpm, saveRpm, onPaused, copy: panelNeeds.copy, save: panelNeeds.save }, times.channel);

  const toolbar = createToolbar({ doc, page, toolbar: ownNumbers, open }, times.toolbar), links = createMenuLinks({ doc, page, open: toolbar.open });

  async function look() {
    const mine = ++latest;
    const any = (on: Settings) => on.badges || on.panel || on.companion || on['search-tags'] || on.filters || on.channel || on['channel-card'];
    let on: Settings, stands: State, ai: AiMode;
    try {
      [on, ai] = await Promise.all([settings(), aiMode()]);
      const ours = (Object.keys(on) as SettingId[]).some((id) => on[id] && ['toolbar', 'menus'].includes(SETTINGS[id].category));
      stands = on.notice || any(on) || ours ? (await state()) ?? 'ok' : 'ok';
    } catch {
      return stop(); // this copy of the extension is gone; the new one starts when I reload the page
    }
    if (mine !== latest) return;
    badges.show(on.badges && stands !== 'signed-out' ? on : null); // unreachable: what is known may stay
    panel.show(on.panel && stands !== 'signed-out');
    search.show(stands !== 'signed-out' ? on : null);
    filters.show(stands !== 'signed-out' ? on : null, ai);
    channel.show(stands !== 'signed-out' ? on : null);
    toolbar.show(stands !== 'signed-out' ? on : null);
    links.show(stands !== 'signed-out' ? on : null);
    if (paused && Date.now() >= Date.parse(paused.resetsAt)) paused = null;
    const now: Kind = !on.notice ? 'ok' : stands === 'ok' && any(on) && paused ? 'paused' : stands;
    if (now === shown) return;
    remove();
    remove = () => {};
    shown = now;
    const trouble = now === 'paused' ? paused! : now;
    if (trouble === 'ok') closed = null;
    else if (now !== closed) remove = page.keep({ place: PLACES.topBar, where: 'afterbegin', make: () => makeNotice(doc, trouble, () => { closed = now; remove(); }) });
  }
  const onVisible = () => { if (!doc.hidden) void look(); };

  page.onMove(() => void look());
  const forget = onSettings(() => void look());
  doc.addEventListener('visibilitychange', onVisible); // I may have connected it in another tab
  void look();

  function stop() {
    latest++;
    doc.removeEventListener('visibilitychange', onVisible);
    badges.stop();
    panel.stop();
    search.stop();
    filters.stop();
    channel.stop();
    toolbar.stop();
    links.stop();
    page.stop();
    try { forget(); } catch { /* it is gone already */ }
  }
  return stop;
}
