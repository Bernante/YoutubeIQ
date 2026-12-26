import type { VideoType } from './ai-tools.ts';
import type { Analytics } from './analytics.ts';
import { myId } from './accounts.ts';
import { startKey, type Blueprints } from './blueprints.ts';
import type { Start } from './blueprint-text.ts';
import type { Channels } from './channels.ts';
import { contentGaps, GAP_CHANNELS, GAP_DAYS } from './content-gaps.ts';
import type { ForYou } from './for-you.ts';
import { PREDICTION_TEXT, type Prediction } from './idea-rules.ts';
import type { Ideas } from './ideas.ts';
import type { MyChannel } from './my-channel.ts';
import type { Rising } from './rising.ts';
import type { Tracker } from './tracker.ts';
import { NoAccessError } from './youtube.ts';

const DAY = 86_400_000;
const SHOWN = 6, A_CHANNEL = 2; // items of a section, and videos of one channel in it
const VIRAL_FROM = 2, VIRAL_DAYS = 90; // times the usual views, and how new
const EVERGREEN_SHARE = 0.5, EVERGREEN_VIEWS = 10, COUNTED_DAYS = 3; // of its daily views so far; a day; and days between our first and last count of it
const TERM_DAYS = 28;
const MAX_QUESTION = 300;
const NOT_CONNECTED = 'Connect your channel to Google in Channel Settings.';

/** Something to make a video of. `start`: what a blueprint of it is asked with; `blueprint`: the one I have of it. `link`: where it is on YouTube. */
export type HubItem = { start: Start; title: string; detail: string; link: string | null; thumbnail: string | null; blueprint: number | null };
export type HubSection = { id: string; title: string; source: string; items: HubItem[] };
/** `hidden`: the sections with nothing to show, and why. `topics`: mine, for "Surprise me". */
export type Hub = { sections: HubSection[]; hidden: { title: string; why: string }[]; topics: string[]; /** The kind of video I mostly make. */ usual: VideoType };
type Item = Pick<HubItem, 'start' | 'title' | 'detail'> & Partial<HubItem>;

const n = (x: number) => x.toLocaleString('en-US');
const round = (x: number) => Math.round(x * 10) / 10;
const videoAt = (id: string) => 'https://www.youtube.com/watch?v=' + id;

const ASKS = /^(?:how (?:do|does|did|can|could|to|would|about|much|many|long)|what (?:is|are|about|if|do|does|kind)|why (?:do|does|did|is|are|not)|where (?:can|do|is|are)|which (?:one|is|are)|when (?:will|do|does|can)|can (?:you|i|we|it|this)|could you|is there|is it|are there|do (?:you|i|we)|does (?:it|this|that)|will (?:you|it|this)|would (?:you|it))\b/i;
const WISHES = /^(?:can|could|will|would) you\b/i;
/** Where a sentence ends: not after "e.g." and the like. */
const ENDS = /(?<=[!?])\s+|(?<=(?<!\b(?:e\.g|i\.e|vs|etc|mr|mrs|dr))\.)\s+|\n+/i;
/** The first question of a comment; null when it asks nothing. By fixed rules: a sentence of 3 words or more that ends in "?" or starts like a question. */
export function questionIn(comment: string): string | null {
  const sentences = comment.replace(/https?:\/\/\S+/g, ' ').split(ENDS).map((s) => s.trim());
  const found = sentences.find((s) => (/\?["')\]]*(?:\s*[^\p{L}\p{N}]+)?$/u.test(s) || (ASKS.test(s) && (WISHES.test(s) || !/[.!]$/.test(s)))) && (s.match(/[\p{L}\p{N}]+/gu) ?? []).length >= 3);
  return found ? (found.length > MAX_QUESTION ? found.slice(0, MAX_QUESTION).trimEnd() + '…' : found) : null;
}

/** The Create page: what my next video could be about, by where it comes from. Opening it never searches YouTube and never asks the AI. */
export function createHub(deps: { ideas: Ideas; rising: Rising; tracker: Tracker; myChannel: MyChannel; analytics: Analytics; channels: Channels; forYou: ForYou; blueprints: Blueprints; now: () => Date }) {
  const { tracker } = deps;
  type Counted = Awaited<ReturnType<Tracker['videos']>>;

  const gaps = async (videos: Counted) => contentGaps(await tracker.withTags(videos), myId(), deps.now());

  /** The best few, at most two of a channel. */
  function few<V extends { channelId: string }>(videos: V[]): V[] {
    const had = new Map<string, number>();
    return videos.filter((v) => { const count = had.get(v.channelId) ?? 0; had.set(v.channelId, count + 1); return count < A_CHANNEL; }).slice(0, SHOWN);
  }
  const ofVideo = (v: { id: string; title: string; thumbnail: string | null }, detail: string, kind: 'video' | 'traffic' = 'video'): Item => ({ start: { kind, id: v.id }, title: v.title, detail, link: videoAt(v.id), thumbnail: v.thumbnail });

  async function topicOfTheDay(): Promise<Item[]> {
    const rank = (p: Prediction | null) => ['very-high', 'high', 'medium', null, 'low'].indexOf(p);
    const { runs } = await deps.ideas.list(new URLSearchParams());
    const ideas = runs.filter((r) => r.kind === 'daily' && !r.earlier).flatMap((r) => r.ideas).sort((a, b) => rank(a.prediction) - rank(b.prediction));
    return ideas.slice(0, 1).map((i) => ({ start: { kind: 'idea', id: String(i.id) }, title: i.title, detail: [i.angle, i.prediction && `Views: ${PREDICTION_TEXT[i.prediction]} (our own rule, a weak sign).`].filter(Boolean).join(' ') }));
  }

  async function trends(): Promise<Item[]> {
    const { keywords } = await deps.rising.page({ scope: 'niche', period: 'week', language: 'all', topic: null });
    return keywords.filter((k) => k.score && (k.vphGrowth ?? 0) > 0).sort((a, b) => b.vphGrowth! - a.vphGrowth!).slice(0, SHOWN)
      .map((k) => ({ start: { kind: 'keyword', text: k.keyword }, title: k.keyword, detail: `+${n(Math.round(k.vphGrowth!))}% views per hour against 7 days ago, now ${n(k.vph!)} an hour` }));
  }

  async function questions(): Promise<Item[]> {
    const { comments } = await deps.myChannel.comments(new URLSearchParams()), seen = new Set<string>(); // 1 unit; kept nowhere (DECISIONS #47)
    return comments.flatMap((c): Item[] => {
      const asked = c.authorChannelId === myId() ? null : questionIn(c.text), key = asked?.toLowerCase();
      if (!key || !c.videoId || seen.has(key)) return []; // without a video there is no link to it
      seen.add(key);
      return [{ start: { kind: 'question', id: c.id }, title: asked!, detail: `Asked by ${c.author} on ${c.publishedAt.slice(0, 10)}${c.likes ? `, ${n(c.likes)} like${c.likes === 1 ? '' : 's'}` : ''}`, link: `${videoAt(c.videoId)}&lc=${encodeURIComponent(c.id)}` }];
    }).slice(0, SHOWN);
  }

  const age = (v: { publishedAt: string }) => (deps.now().getTime() - Date.parse(v.publishedAt)) / DAY;
  function viral(videos: Counted): Item[] {
    const best = videos.filter((v) => v.channelId !== myId() && (v.outlierScore ?? 0) >= VIRAL_FROM && age(v) <= VIRAL_DAYS).sort((a, b) => b.outlierScore! - a.outlierScore!);
    return few(best).map((v) => ofVideo(v, `${v.channelTitle}: ${n(v.views)} views, ${round(v.outlierScore!)} times its usual`));
  }

  async function evergreen(videos: Counted): Promise<Item[]> {
    const old = videos.filter((v) => v.channelId !== myId() && !v.likelyAd && age(v) > VIRAL_DAYS), gains = await tracker.gains(old.map((v) => v.id));
    const still = old.flatMap((v) => {
      const gain = gains.get(v.id);
      if (!gain || gain.days < COUNTED_DAYS) return [];
      const daily = gain.views / gain.days;
      return daily >= EVERGREEN_VIEWS && daily >= EVERGREEN_SHARE * (v.views / age(v)) ? [{ ...v, daily }] : [];
    }).sort((a, b) => b.daily - a.daily);
    return few(still).map((v) => ofVideo(v, `${v.channelTitle}: still about ${n(Math.round(v.daily))} views a day, ${Math.floor(age(v) / 30)} months after it came out`));
  }

  async function searchTerms(): Promise<Item[] | string> {
    const found = await deps.analytics.topSearchTerms(TERM_DAYS);
    if (!found.connected) return NOT_CONNECTED;
    const tight = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''), shown = await deps.channels.shown(), names = [shown?.title, shown?.handle].map((x) => tight(x ?? ''));
    return found.terms.filter((t) => !names.includes(tight(t.term))).slice(0, SHOWN).map((t) => ({ start: { kind: 'search-term', text: t.term }, title: t.term, detail: `Brought you ${n(t.views)} view${t.views === 1 ? '' : 's'} in ${TERM_DAYS} days` }));
  }

  async function contentGapItems(videos: Counted): Promise<Item[]> {
    return (await gaps(videos)).slice(0, SHOWN).map((g) => ({
      start: { kind: 'gap', text: g.topic }, title: g.topic, link: videoAt(g.videos[0].id),
      detail: `${g.channels.length} channels: ${g.channels.slice(0, 4).join(', ')}${g.channels.length > 4 ? ' and others' : ''}${g.videos[0].score === null ? '' : `. The best video got ${round(g.videos[0].score)} times its usual views`}`,
    }));
  }

  async function traffic(): Promise<Item[]> {
    const { videos } = await deps.myChannel.trafficVideos();
    return videos.slice(0, SHOWN).map((v) => ofVideo(v, `${v.channelTitle}: sent you ${n(v.sent)} view${v.sent === 1 ? '' : 's'} in ${TERM_DAYS} days`, 'traffic'));
  }

  /** All sections with something in them. One that can't be read just now is hidden and says why; the others stay. */
  async function read(): Promise<Hub> {
    const [videos, mine, { topics }] = [await tracker.videos(), await deps.blueprints.byStart(), await deps.forYou.topics()];
    const all: { id: string; title: string; source: string; none: string; make: () => Promise<Item[] | string> | Item[] }[] = [
      { id: 'topic-of-the-day', title: 'Topic of the Day', source: "From Daily Ideas: the best of the newest night's ideas you haven't decided about.", none: 'No undecided idea of the last night on Daily Ideas.', make: topicOfTheDay },
      { id: 'trends', title: 'Jump on Emerging Trends', source: 'From the keywords you follow: the videos YouTube finds for them get more views per hour than 7 days ago.', none: 'None of your keywords grew in the last 7 days, or they are counted for less than 8 days.', make: trends },
      { id: 'audience', title: 'Answer Your Audience', source: 'From your 100 newest comments: what viewers ask.', none: 'No question in your 100 newest comments.', make: questions },
      { id: 'viral', title: 'Reinvent Viral Videos', source: `From the channels you follow: videos of the last ${VIRAL_DAYS} days with at least ${VIRAL_FROM} times their channel's usual views.`, none: `No video of the channels you follow got ${VIRAL_FROM} times the usual views in the last ${VIRAL_DAYS} days.`, make: () => viral(videos) },
      { id: 'evergreen', title: 'Create Evergreen Content', source: `From the channels you follow: videos older than ${VIRAL_DAYS} days that still get at least half of their average views a day since they came out.`, none: `No older video of the channels you follow that still gets views, or they are counted for less than ${COUNTED_DAYS} days.`, make: () => evergreen(videos) },
      { id: 'search-terms', title: 'Try Out Top Search Terms', source: `From your YouTube Analytics: what people typed on YouTube before they opened your videos, last ${TERM_DAYS} days.`, none: 'YouTube Analytics has no search terms for your channel yet.', make: searchTerms },
      { id: 'gaps', title: 'Fill Content Gaps', source: `From the titles of the channels you follow: topics at least ${GAP_CHANNELS} of them covered in ${GAP_DAYS} days, and you have not.`, none: `No topic you have not covered stands in titles of ${GAP_CHANNELS} channels you follow within ${GAP_DAYS} days.`, make: () => contentGapItems(videos) },
      { id: 'traffic', title: 'Videos Sending You Traffic', source: `From your YouTube Analytics: videos of others next to which people picked yours, last ${TERM_DAYS} days.`, none: "YouTube Analytics names no other channel's video that sent you viewers yet.", make: traffic },
    ];
    const made = videos.filter((v) => v.channelId === myId());
    const hub: Hub = { sections: [], hidden: [], topics, usual: made.filter((v) => v.isShort).length > made.length / 2 ? 'short' : 'long' };
    for (const { id, title, source, none, make } of all) {
      const found = await Promise.resolve().then(make).catch((err: unknown) => {
        if (err instanceof NoAccessError) return NOT_CONNECTED;
        console.error(`Create, ${title}: ${err instanceof Error ? err.message : err}`);
        return 'It could not be read just now. Load the page again later.';
      });
      if (typeof found === 'string' || !found.length) hub.hidden.push({ title, why: typeof found === 'string' ? found : none });
      else hub.sections.push({ id, title, source, items: found.map((i) => ({ link: null, thumbnail: null, ...i, blueprint: mine.get(startKey(i.start)) ?? null })) });
    }
    return hub;
  }

  /** My channel has a connection to Google, so what comes from it may be private. */
  const connected = async () => (await deps.analytics.connection()).connected;

  return { read, connected, gap: async (topic: string) => (await gaps(await tracker.videos())).find((g) => g.topic === topic) };
}

export type CreateHub = ReturnType<typeof createHub>;
