import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { RepliesAnswer } from '../../server/ai-tools.ts';
import { MAX_AVOID, REPLIES, TONES } from '../../server/comment-text.ts';
import { AiJobStatus } from './AiJob.tsx';
import { voiceText } from './comment-insights.ts';
import { useVideoAi } from './use-video-ai.ts';

/** Drafts of a reply to one comment. A click only fills the text box; posting stays the Reply button. */
export function ReplyDrafts({ id, text, disabled, onPick }: { id: string; text: string; disabled: boolean; onPick: (text: string) => void }) {
  const ai = useVideoAi('comment-replies', id, false), [tone, setTone] = useState('');
  const answers = (ai.jobs ?? []).filter((j) => j.state === 'done').map((j) => j.answer as RepliesAnswer), answer = answers[0];
  const made = answers.flatMap((a) => a.replies.map((r) => r.reply));
  const pick = (reply: string) => { if (!text.trim() || made.includes(text) || confirm('Put this draft in place of what you typed?')) onPick(reply); };
  return (
    <section className="reply-drafts" aria-label="Drafts from the AI">
      <div className="drawer-row">
        <button type="button" className="btn btn--ghost" disabled={disabled || ai.busy} onClick={() => ai.ask({ ...(tone ? { tone } : {}), avoid: made.slice(0, MAX_AVOID) })}><Sparkles size={16} aria-hidden /> {ai.asking ? 'Asking…' : !ai.jobs ? 'Looking for earlier drafts…' : answer ? 'Regenerate' : 'Generate reply'}</button>
        <label className="chip chip--outline">Tone:
          <select value={tone} onChange={(e) => setTone(e.target.value)} aria-label="Tone">
            <option value="">A mix</option>
            {TONES.map((x) => <option key={x} value={x}>{x[0].toUpperCase() + x.slice(1)}</option>)}
          </select>
        </label>
      </div>
      {ai.failed && <p className="notice notice--error" role="alert">{ai.failed}</p>}
      {ai.followed && ai.followed.state !== 'done' && <AiJobStatus key={ai.followed.id} job={ai.followed} onEnd={ai.ended} />}
      {ai.open && <p className="hint">You can go on meanwhile: the drafts will be here when you open this reply again.</p>}
      {answer && (
        <>
          <ul className="draft-list">
            {answer.replies.map((r) => (
              <li key={r.reply}>
                <button type="button" disabled={disabled} aria-pressed={text === r.reply} onClick={() => pick(r.reply)}><small>{r.tone}</small><span>{r.reply}</span></button>
                {r.check && <small className="draft-check">Check this: it {r.check}.</small>}
              </li>
            ))}
          </ul>
          <p className="hint">{answer.notice && answer.notice + ' '}{voiceText(answer.voice)} Click one to put it in the box, fill in a gap in [[brackets]], change what you like, then press Reply. The AI can get a fact wrong, so read it first.</p>
        </>
      )}
      {!answer && !ai.followed && <p className="hint">{REPLIES} drafts in your own way of writing. Costs 3 units and one question to the AI.</p>}
    </section>
  );
}
