import type { Idea, IdeaRun } from '../../server/ideas.ts';
import type { Source } from '../../server/idea-rules.ts';

const quoted = (text: string) => `“${text}”`;
const round = (x: number) => Math.round(x * 10) / 10;

/** Where an idea comes from, in words; `link`: the video on YouTube. */
export function sourceText(source: Source): { text: string; link?: string } {
  if (!('id' in source)) return { text: { topic: 'your topic ', keyword: 'people search for ', typed: 'what you typed: ', liked: 'the idea you liked: ' }[source.kind] + quoted(source.text) };
  const { title, times } = source, link = 'https://www.youtube.com/watch?v=' + source.id, got = times === null ? '' : `, ${round(times)} times its channel's usual views`;
  if (source.kind === 'my-video') return { text: `your video ${title ? quoted(title) : 'on YouTube'}${times === null ? '' : `, ${round(times)} times your usual views`}`, link };
  return { text: (title ? quoted(title) : 'a video of another channel') + got, link };
}

export function runTitle({ kind, about }: Pick<IdeaRun, 'kind' | 'about'>): string {
  return kind === 'daily' ? 'Ideas for your channel' : kind === 'own' ? `Directions for ${quoted(about ?? '')}` : `More like ${quoted(about ?? '')}`;
}

/** What the prediction was made of. */
export function similarText({ similar, prediction }: Pick<Idea, 'similar' | 'prediction'>): string {
  if (!prediction) return 'No prediction: none of the videos we count is like it.';
  if (!similar) return 'Made when the idea was new.';
  return `${similar.count === 1 ? '1 video' : `${similar.count} videos`} like it: ${similar.count === 1 ? 'it got' : 'the middle one got'} ${similar.middle} times the usual views of its channel.`;
}
