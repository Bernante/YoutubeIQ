import { InputError } from './channels.ts';
import { VidiqError, type Vidiq } from './vidiq.ts';

/** What vidIQ says my channel is about (vidiq-data ticket 09, 0 credits); null without vidIQ, or when it gives nothing. */
export function createVidiqTopics(deps: { vidiq: Vidiq; myChannelId: (wanted: string | null) => Promise<string> }) {
  const { vidiq } = deps;

  async function read(get: (channelId: string) => Promise<unknown>): Promise<string[] | null> {
    if (!(await vidiq.connected())) return null;
    try {
      const list = await get(await deps.myChannelId(null));
      return Array.isArray(list) && list.length && list.every((x) => typeof x === 'string') ? list : null;
    } catch (err) {
      if (err instanceof VidiqError || err instanceof InputError) return null; // youtubeIQ's own topics take over
      throw err;
    }
  }

  return {
    /** The topics behind Keywords > For you, without the emoji vidIQ puts in front. */
    detected: () => read(async (id) => (await vidiq.webRead<{ detected_topics?: string[] } | null>(`/pyapi/onboarding/topics?channel_id=${id}`))
      ?.detected_topics?.map((topic) => topic.replace(/^[^\p{L}\p{N}]+/u, ''))),
    /** The words vidIQ's outlier and channel lists search for when no phrase is typed (seen live 2026-12-20). */
    niche: () => read(async (id) => (await vidiq.webRead<{ sub_niche?: string } | null>('/pyapi/auto_competitors?limit=20', { channel_id: id }))
      ?.sub_niche?.split(',').map((x) => x.trim()).filter(Boolean)),
  };
}
export type VidiqTopics = ReturnType<typeof createVidiqTopics>;
