import { useRef, useState } from 'react';
import { Check, Sparkles, X } from 'lucide-react';
import type { TitlesAnswer } from '../../server/ai-tools.ts';
import { DAILY_LIMIT, SEARCH_LIMIT } from '../../server/quota.ts';
import type { Details } from '../../server/video-text.ts';
import { inDrawer } from './title-ideas.ts';
import { useVideoAi } from './use-video-ai.ts';
import { AiState, PhraseField } from './VideoHelp.tsx';

const IDEAS = 8, MORE = 5;
const MAX_NAMED = 50; // titles a question may carry along
const MAX_TITLE = 500, MAX_DESCRIPTION = 5000; // what the server takes; YouTube takes no more of either

// shortcut: avoided ideas are kept in this browser; move them to the database if the owner uses two.
const keyOf = (id: string) => 'avoided-titles:' + id;
function readAvoided(id: string): string[] {
  try { return JSON.parse(localStorage.getItem(keyOf(id)) ?? '[]'); } catch { return []; }
}

/** Title ideas of the laptop's AI for one of my videos. A click only fills the draft; nothing here publishes. `hidden`: another tab is open, a question goes on. */
export function TitleIdeas({ id, hidden, draft, phrase, onPhrase, canEdit, onPick }: {
  id: string; hidden: boolean; draft: Details; phrase: string; onPhrase: (phrase: string) => void; canEdit: boolean; onPick: (title: string) => void;
}) {
  const top = useRef<HTMLElement>(null);
  const ai = useVideoAi('titles', id, hidden), { jobs, busy, asking } = ai;
  const [no, setNo] = useState(() => readAvoided(id));

  function avoid(titles: string[]) {
    setNo(titles);
    try { localStorage.setItem(keyOf(id), JSON.stringify(titles)); } catch { /* no storage: only until the video is closed */ }
    top.current?.focus({ preventScroll: true }); // the button that was clicked is gone
  }
  const { ideas, review } = inDrawer(jobs ?? [], no, phrase);
  const newest = jobs?.[0];

  function ask(like?: string) {
    top.current?.scrollIntoView(); // the state shows there, and the new ideas come first
    void ai.ask({
      description: draft.description.slice(0, MAX_DESCRIPTION), phrase: phrase.trim(), count: like ? MORE : IDEAS, like, ...(like ? {} : { title: draft.title.trim().slice(0, MAX_TITLE) }),
      previousTitles: ideas.map((x) => x.title).slice(0, MAX_NAMED), disliked: no.slice(-MAX_NAMED),
    });
  }

  return (
    <section ref={top} tabIndex={-1} hidden={hidden} className="ai-help" aria-label="Title ideas">
      <h3 className="section-title">Title ideas</h3>
      <PhraseField phrase={phrase} onPhrase={onPhrase} />
      <button className="btn btn--ghost" disabled={busy || !canEdit} onClick={() => ask()}><Sparkles size={16} aria-hidden /> {asking ? 'Asking…' : !jobs ? 'Looking for earlier ideas…' : ideas.length ? 'Get other ideas' : 'Get title ideas'}</button>
      <p className="hint">Written by the AI, normally Claude on your laptop. The first time costs up to 1 of today's {SEARCH_LIMIT} searches and about 500 of {DAILY_LIMIT.toLocaleString('en-US')} YouTube units, half of them for the captions; more ideas within 24 hours cost about 5 units.</p>
      <AiState ai={ai} what="the ideas" />
      {review && (
        <div className="title-review">
          <h4>What the AI says about “{review.title}”</h4>
          <ul className="checklist" aria-label="Strengths">{review.works!.map((x) => <li key={x} className="ok"><Check size={16} aria-label="Good:" /><span>{x}</span></li>)}</ul>
          <ul className="checklist" aria-label="Improvements">{review.improve!.map((x) => <li key={x.what}><X size={16} aria-label="To improve:" /><span>{x.what} {x.how}</span></li>)}</ul>
        </div>
      )}
      {ideas.length > 0 && (
        <ul className="idea-list" aria-label="Ideas">
          {ideas.map((x) => {
            const picked = draft.title === x.title, lost = x.rules.filter((r) => r.points < r.of).map((r) => r.why);
            return (
              <li key={x.title} className={picked ? 'is-picked' : ''}>
                <button className="idea-pick" disabled={!canEdit} aria-pressed={picked} onClick={() => onPick(x.title)}><span>{x.title}</span><span className="score-chip">Title {x.score}</span></button>
                <small>{x.why}{lost.length > 0 && ` Points lost: ${lost.join('; ')}.`}</small>
                <div className="drawer-row">
                  <button className="link-btn" disabled={busy || !canEdit} onClick={() => ask(x.title)} aria-label={`More like this: ${x.title}`}>More like this</button>
                  <button className="link-btn" onClick={() => avoid([...no, x.title])} aria-label={`Avoid: ${x.title}`}>Avoid</button>
                  {picked && <small>In your draft. Not on YouTube until you publish.</small>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {no.length > 0 && <p className="hint">{no.length} avoided: the next ideas stay away from {no.length === 1 ? 'it' : 'them'}. <button className="link-btn" onClick={() => avoid([])}>Bring back</button></p>}
      {ideas.length > 0 && <p className="hint">Click an idea to put it in your draft. {newest?.state === 'done' && `Made from this video's ${(newest.answer as TitlesAnswer).basedOn.join(', ')}, your best titles and titles that did well on the topic. `}The scores are youtubeIQ's own checklist, not a forecast of views. Read an idea before you use it: the AI can promise more than the video shows.</p>}
    </section>
  );
}
