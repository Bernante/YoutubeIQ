import type { Blueprint } from '../../server/blueprints.ts';
import type { Content, Kind } from '../../server/blueprint-text.ts';

const FROM: Record<Kind, string> = {
  own: 'your idea', idea: 'your daily idea', keyword: 'the growing keyword', question: "a viewer's question", video: "somebody's video", gap: 'the content gap',
  topic: 'your topic', 'search-term': 'the search term', traffic: 'a video that sends you viewers',
};
const short = (text: string, max = 120) => (text.length > max ? text.slice(0, max).trimEnd() + '…' : text);

/** What a blueprint was made from, in words. */
export const madeFrom = ({ kind, about }: Pick<Blueprint, 'kind' | 'about'>) => `From ${FROM[kind]}${about ? ` “${short(about)}”` : ''}`;

/** What a list calls a blueprint. */
export const nameOf = ({ content, about, kind }: Pick<Blueprint, 'content' | 'about' | 'kind'>) => content?.title.trim() || (about ? short(about) : `A plan from ${FROM[kind]}`);

/** All of a blueprint as one text, to paste somewhere else. */
export const asText = (c: Content) => ([['Title', c.title], ['Hook', c.hook], ['Outline', c.outline], ['Description', c.description], ['Tags', c.tags.join(', ')], ['Thumbnail', c.thumbnail]] as const)
  .filter(([, text]) => text.trim()).map(([name, text]) => `${name}\n${text}`).join('\n\n');
