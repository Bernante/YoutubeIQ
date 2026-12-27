import { ClipboardCheck, TrendingUp, Type } from 'lucide-react';
import type { Turn } from '../../server/coach.ts';
import type { Answer, Mode, Part } from '../../server/coach-rules.ts';

export const MODE_TEXT: Record<Mode, { name: string; hint: string }> = {
  regular: { name: 'Regular', hint: 'Regular: the small, quick model, with up to 2 rounds of looking things up.' },
  deep: { name: 'Deep thinking', hint: 'Deep thinking: the large model, with up to 4 rounds of looking things up. Slower, and it uses more of your Claude plan.' },
};

/** `send`: asked at once; else it waits in the box for the rest. */
export const STARTERS = [
  { name: 'Get more views', text: 'How do I get more views?', send: true, icon: TrendingUp },
  { name: 'Channel audit', text: 'Can you audit my channel?', send: true, icon: ClipboardCheck },
  { name: 'New title', text: 'Give me better titles for @', send: false, icon: Type },
];

/** What happens now, as far as we know it. `ai`: what the AI's queue says. */
export function stepText(t: Pick<Turn, 'used' | 'job'>, ai: string | null): string {
  if (!t.job) return 'Looking things up…';
  if (t.job.state !== 'working') return ai ?? '';
  return t.used.length ? 'Reading what was looked up…' : 'Thinking about what to look up…';
}

/** Points next to each other are one list. */
export function blocks(parts: Part[]): (Part | Part[])[] {
  const out: (Part | Part[])[] = [];
  for (const p of parts) {
    const last = out.at(-1);
    if (p.kind !== 'point') out.push(p);
    else if (Array.isArray(last)) last.push(p);
    else out.push([p]);
  }
  return out;
}

/** The answer to paste elsewhere. */
export const answerText = ({ parts }: Answer) => parts.map((p, i) => (i && !(p.kind === 'point' && parts[i - 1].kind === 'point') ? '\n' : '') + (p.kind === 'point' ? '- ' : '') + p.text).join('\n');

/** The word after an @ the cursor stands in; null: none, so the list stays closed. */
export function atWord(text: string, at: number): { from: number; to: number; q: string } | null {
  const found = text.slice(0, at).match(/(?:^|\s)@([^\s@]*(?: [^\s@]+)?)$/);
  return found ? { from: at - found[1].length - 1, to: at, q: found[1] } : null;
}
