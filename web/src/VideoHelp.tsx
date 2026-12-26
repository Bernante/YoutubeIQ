import { useEffect, useState, type ReactNode } from 'react';
import { Download, Plus, Sparkles, TriangleAlert } from 'lucide-react';
import type { ChaptersAnswer, DescriptionAnswer, TagsAnswer } from '../../server/ai-tools.ts';
import { DAILY_LIMIT } from '../../server/quota.ts';
import { riskWords } from '../../server/risk-words.ts';
import { addTags, chaptersIn, checks, putChapters, writeDescription, type Details, type Field } from '../../server/video-text.ts';
import { AiJobStatus } from './AiJob.tsx';
import { api } from './api.ts';
import { keywordsLink } from './route.ts';
import { useVideoAi, type VideoAi } from './use-video-ai.ts';
import { Checklist } from './VideoDrawer.tsx';
import { CopyButton } from './VideoTools.tsx';
import { saveBlob } from './win.ts';

const MAX_TITLE = 500, MAX_DESCRIPTION = 5000; // what the server takes; YouTube takes no more of either
const MAX_BULK = 10; // keywords the Research page takes at once
const COST = `The first time costs about 255 of today's ${DAILY_LIMIT.toLocaleString('en-US')} YouTube units, nearly all for the captions; again within 24 hours about 2.`;

type Help = { id: string; hidden: boolean; draft: Details; canEdit: boolean };
type Phrase = { phrase: string; onPhrase: (phrase: string) => void };

export const PhraseField = ({ phrase, onPhrase }: Phrase) => (
  <label className="field">Search phrase to aim for (optional)
    <input value={phrase} maxLength={100} onChange={(e) => onPhrase(e.target.value)} placeholder="What people type to find this video" />
  </label>
);

/** How the question is going: what failed, waits or is worth knowing. */
export function AiState({ ai, what }: { ai: VideoAi; what: string }) {
  return (
    <>
      {ai.failed && <p className="notice notice--error" role="alert">{ai.failed}</p>}
      {ai.followed && ai.followed.state !== 'done' && <AiJobStatus key={ai.followed.id} job={ai.followed} onEnd={ai.ended} />}
      {ai.open && <p className="hint">You can close this video meanwhile: {what} will be here when you open it again.</p>}
      {ai.notice && <p className="notice">{ai.notice}</p>}
    </>
  );
}

function AskButton({ ai, disabled, onAsk, children }: { ai: VideoAi; disabled: boolean; onAsk: () => void; children: ReactNode }) {
  return <button className="btn btn--ghost" disabled={ai.busy || disabled} onClick={onAsk}><Sparkles size={16} aria-hidden /> {ai.asking ? 'Asking…' : !ai.jobs ? 'Looking for earlier answers…' : children}</button>;
}

const sent = (draft: Details, phrase: string) => ({
  title: draft.title.trim().slice(0, MAX_TITLE), description: draft.description.slice(0, MAX_DESCRIPTION), tags: draft.tags, phrase: phrase.trim(),
});

/** A description of the laptop's AI in the owner's format. A click only fills the draft. */
export function DescriptionHelp({ id, hidden, draft, canEdit, phrase, onPhrase, onPick }: Help & Phrase & { onPick: (description: string) => void }) {
  const ai = useVideoAi('description', id, hidden);
  const answer = ai.done?.answer as DescriptionAnswer | undefined;
  // Around what the draft has now, so chapters and links added after the question stay too.
  const text = answer && writeDescription(answer, draft.description), picked = text === draft.description;
  return (
    <section hidden={hidden} className="ai-help" aria-label="Description from the AI">
      <h3 className="section-title">Description from the AI</h3>
      <PhraseField phrase={phrase} onPhrase={onPhrase} />
      <AskButton ai={ai} disabled={!canEdit} onAsk={() => ai.ask(sent(draft, phrase))}>{answer ? 'Write another one' : 'Write a description'}</AskButton>
      <p className="hint">In your format: a hook with search words, a short paragraph, "In this video", your chapters and links, and exactly 3 hashtags. {COST}</p>
      <AiState ai={ai} what="the description" />
      {text && (
        <>
          <p className="tool-description">{text}</p>
          <div className="drawer-row">
            {picked ? <small>In your draft. Not on YouTube until you publish.</small> : <button className="btn btn--ghost" disabled={!canEdit} onClick={() => onPick(text)}>Use this description</button>}
            <CopyButton label="Copy" text={text} />
          </div>
          <p className="hint">Made from this video's {answer.basedOn.join(', ')}. It takes the place of the text in your draft; chapters and lines with a link or an email address stay, and Undo brings the rest back. Read it before you use it: the AI can get a fact wrong.</p>
        </>
      )}
    </section>
  );
}

type Ranked = { tag: string; score: number | null };

/** Tags of the laptop's AI, those with a known keyword score first. */
export function TagHelp({ id, hidden, draft, canEdit, phrase, onPhrase, onPick }: Help & Phrase & { onPick: (tags: string[]) => void }) {
  const ai = useVideoAi('tags', id, hidden);
  const answer = ai.done?.answer as TagsAnswer | undefined;
  const [ranked, setRanked] = useState<Ranked[]>([]);
  useEffect(() => {
    if (!answer) return;
    const { tags } = answer, plain = tags.map((tag) => ({ tag, score: null }));
    let late = false;
    api<{ tags: Ranked[] }>('POST', '/api/tags/ranked', { tags }).then((r) => r.tags, () => plain).then((found) => { if (!late) setRanked(found); });
    return () => { late = true; };
  }, [ai.done?.id]);
  const has = new Set(draft.tags.map((t) => t.toLowerCase())), left = ranked.filter((r) => !has.has(r.tag.toLowerCase()));
  const all = addTags(draft.tags, left.map((r) => r.tag)), fits = all.length - draft.tags.length;
  const unscored = ranked.filter((r) => r.score === null).slice(0, MAX_BULK).map((r) => r.tag);
  return (
    <section hidden={hidden} className="ai-help" aria-label="Recommended tags">
      <h3 className="section-title">Recommended tags</h3>
      <PhraseField phrase={phrase} onPhrase={onPhrase} />
      <AskButton ai={ai} disabled={!canEdit} onAsk={() => ai.ask(sent(draft, phrase))}>{answer ? 'Get other tags' : 'Get tags'}</AskButton>
      <p className="hint">{COST}</p>
      <AiState ai={ai} what="the tags" />
      {ranked.length > 0 && (
        <>
          <ul className="tag-list" aria-label="Recommended">
            {left.map(({ tag, score }) => {
              const room = addTags(draft.tags, [tag]).length > draft.tags.length;
              return <li key={tag}><button className="pill tag-pill tag-add" disabled={!canEdit || !room} title={room ? undefined : 'No room left: tags may have 500 characters together'} onClick={() => onPick(addTags(draft.tags, [tag]))} aria-label={`Add ${tag}${score === null ? '' : `, keyword score ${Math.round(score)}`}`}><Plus size={14} aria-hidden /> {tag}{score !== null && <strong>{Math.round(score)}</strong>}</button></li>;
            })}
            {!left.length && <li className="hint">All of them are in your draft.</li>}
          </ul>
          {left.length > 0 && (
            <div className="drawer-row">
              <button className="btn btn--ghost" disabled={!canEdit || !fits} onClick={() => onPick(all)}>{!fits ? 'No room for more tags' : fits === left.length ? `Add all ${fits}` : `Add the ${fits} that fit`}</button>
            </div>
          )}
          <p className="hint">A number is youtubeIQ's keyword score, known for keywords you saved or searched in the last 24 hours; those come first. {unscored.length > 0 && <a href={keywordsLink(unscored)} target="_blank" rel="noreferrer">See what scores for the first {unscored.length} others cost</a>}</p>
        </>
      )}
    </section>
  );
}

/** Chapters of the laptop's AI from the captions, to edit, copy, save or put in the description. */
export function ChapterHelp({ id, hidden, draft, canEdit, durationSec, onPick }: Help & { durationSec: number; onPick: (description: string) => void }) {
  const ai = useVideoAi('chapters', id, hidden);
  const [transcript, setTranscript] = useState('');
  const answer = ai.done?.answer as ChaptersAnswer | undefined;
  return (
    <section hidden={hidden} className="ai-help" aria-label="Chapters from the AI">
      <h3 className="section-title">Chapters from the AI</h3>
      <AskButton ai={ai} disabled={!canEdit} onAsk={() => ai.ask({ transcript, title: draft.title.trim().slice(0, 100) })}>{answer ? 'Make them again' : 'Make chapters'}</AskButton>
      <p className="hint">From your video's captions. {COST}</p>
      <details>
        <summary>Use a transcript instead of the captions</summary>
        <label className="field">Transcript with its times
          <textarea rows={6} value={transcript} onChange={(e) => setTranscript(e.target.value)} placeholder={'0:00 Welcome back\n0:15 First, open the settings'} />
        </label>
      </details>
      <AiState ai={ai} what="the chapters" />
      {answer?.notice && <p className="notice">{answer.notice}</p>}
      {answer?.text && <ChapterEditor key={ai.done!.id} id={id} text={answer.text} draft={draft} canEdit={canEdit} durationSec={durationSec} onPick={onPick} />}
    </section>
  );
}

function ChapterEditor({ id, text: made, draft, canEdit, durationSec, onPick }: { id: string; text: string; draft: Details; canEdit: boolean; durationSec: number; onPick: (description: string) => void }) {
  const [text, setText] = useState(made);
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean), tidy = lines.join('\n');
  const list = checks({ ...draft, description: tidy }, durationSec).chapters;
  const odd = lines.find((l) => !chaptersIn(l).length);
  const fine = !odd && list.every((c) => c.ok), next = putChapters(draft.description, tidy);
  return (
    <>
      <label className="field">Chapters, one a line
        <textarea rows={Math.min(14, lines.length + 2)} value={text} readOnly={!canEdit} onChange={(e) => setText(e.target.value)} />
      </label>
      {odd && <p className="notice notice--error" role="alert">This line needs a time and a name, such as "0:00 Intro": {odd}</p>}
      <Checklist list={list} />
      <div className="drawer-row">
        {next === draft.description ? <small>In your draft. Not on YouTube until you publish.</small> : <button className="btn btn--ghost" disabled={!canEdit || !fine} onClick={() => onPick(next)}>Put in the description</button>}
        <CopyButton label="Copy" text={tidy} disabled={!tidy} />
        <button className="btn btn--ghost" disabled={!tidy} onClick={() => saveBlob(new Blob([tidy + '\n'], { type: 'text/plain' }), `chapters-${id}.txt`)}><Download size={16} aria-hidden /> Save as text</button>
      </div>
    </>
  );
}

const IN: Record<Field, string> = { title: 'title', description: 'description', tags: 'tags' };

/** Words in the draft that can limit a video's ads. */
export function RiskNote({ details }: { details: Details }) {
  const risks = riskWords(details);
  if (!risks.length) return <p className="hint">Ads: no words from youtubeIQ's own list of risk words. The list can't judge the video itself.</p>;
  return (
    <section className="risk-note" aria-label="Words that can limit ads">
      <h4><TriangleAlert size={16} aria-hidden /> Words that can limit ads</h4>
      <ul>
        {risks.map((r) => (
          <li key={r.category}><strong>{r.name}:</strong> {r.found.map((f) => `"${f.word}" (${f.fields.map((x) => IN[x]).join(', ')})`).join(', ')}<small>{r.why}</small></li>
        ))}
      </ul>
      <p className="hint">From youtubeIQ's own list, not a decision by YouTube: what the video shows and how it tells it count more. <a href="https://support.google.com/youtube/answer/6162278" target="_blank" rel="noreferrer">YouTube's rules for ads</a></p>
    </section>
  );
}
