import type { VideoType } from '../../server/ai-tools.ts';
import type { Script, StyleProfile, Version } from '../../server/scripts.ts';

/** What is in the form. `reference`: the link typed. */
export type ScriptForm = { idea: string; sources: string; type: VideoType; seconds: number; tone: string; profile: number | null; reference: string; transcript: string };
/** The length a form begins with. */
export const USUAL: Record<VideoType, number> = { long: 480, short: 60 };
export const EMPTY: ScriptForm = { idea: '', sources: '', type: 'long', seconds: USUAL.long, tone: '', profile: null, reference: '', transcript: '' };

/** The form for an idea from another page. */
export const formFor = ({ idea, type }: { idea: string; type: VideoType }): ScriptForm => ({ ...EMPTY, idea, type, seconds: USUAL[type] });

/** The form a script was asked with. The transcript isn't kept with the script. */
export const formOf = (s: Script): ScriptForm => ({
  idea: s.idea, sources: s.sources, type: s.type, seconds: s.seconds, tone: s.tone, profile: s.profileId, reference: s.reference ? 'https://www.youtube.com/watch?v=' + s.reference.id : '', transcript: '',
});

export const lengthText = (seconds: number) => (seconds < 120 ? `${seconds} seconds` : `${seconds / 60} minutes`);

/** What made a version. */
export function versionText({ how, detail }: Pick<Version, 'how' | 'detail'>): string {
  if (how === 'restored') return `Version ${detail} put back`;
  return { written: 'Written by the AI', edited: 'Your edit', shorter: 'A part made shorter', hook: 'A stronger hook', tone: `Another tone: ${detail}`, keyword: `Keyword added: ${detail}` }[how];
}

/** A style to begin with, offered to every channel and used by none until it is saved: the rules of the owner's script guide, in short. */
export const AGENT_DESK: Omit<StyleProfile, 'id'> = {
  name: 'Agent Desk',
  tone: `A calm, sure teacher for people who don't code. Clear promise, short direct lines, steps that were checked. Sure because it is clear, never because it claims to be an expert.
- The first line is the viewer's problem, said with "you". Then the result. Then in how many parts you go, with one thing held back for later.
- Never begin with "I", "my" or "this". No greeting and no goodbye.
- Teach one new idea at a time: name it, say in one plain sentence what it is, compare it with something from daily life, give a tiny example, then its limit.
- For a step say what to do and what you should see then. One action a step, and what to try when it doesn't show.
- Begin the limit with "One catch,".
- One number in a sentence, with its unit. Say links as words: "name dot com".
- Give a prompt to type word for word, short enough to read aloud.
- Never invent money, saved time, urgency or a test nobody did.
- End with one clear next step or one question, in one or two lines.`,
  examples: '',
};
