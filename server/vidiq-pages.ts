import { InputError } from './channels.ts';
import { VidiqError, type Vidiq } from './vidiq.ts';

/** vidIQ's picture store (Sanity): the replies name a picture, its address is built from that name. */
const IMAGES = 'https://cdn.sanity.io/images/edzka1di/production/';

type Image = { asset?: { _ref?: string } } | null;
type Author = { name: string; image?: Image };
type Video = { asset?: { data?: { duration?: number; playback_ids?: { id: string }[]; static_renditions?: { files?: { name: string; height?: number }[] } } } };
type Progress = { progress_per_section?: Record<string, number> };
type Listed = Progress & { data: {
  id: string; name: string; duration: number; thumbnail?: Image; authors?: Author[]; categories?: { name: string }[]; sections: string[];
  sectionDetails: { id: string; isPaid: boolean }[];
} };
type Section = { id: string; name: string; description?: string | null; isPaid: boolean; video?: { video?: Video } };
type Coach = {
  coach_id: string; display_name: string; profile_image: string | null; strength: string[] | null;
  bio: { what_makes_great?: string; preferred_niches?: string[]; standout_qualities?: string[]; areas_of_expertise?: string[]; loves?: string[]; real_results?: Record<string, string> };
};
type Price = { id: string; plan_price: { base: { currency: string; human_amount: number } } };
type Spent = { featureName: string; createdAt: string; debitAmount: number };
type Course = Progress & { data: { id: string; name: string; authors?: Author[]; sections: Section[] } };

/** The credit sizes on vidIQ's Plans page with its ids for a month and a year (seen live 2026-12-20); the prices come from vidIQ. */
const PLANS = [
  { name: 'Boost', sizes: [[2000, 'boost-lite-v4-1', 'boost-v4-2'], [2500, 'boost-2-v4-1', 'boost-2-v4-2'], [3000, 'boost-v4-3-1', 'boost-v4-3-2']] },
  { name: 'MAX', sizes: [[6000, 'max-1-new', 'max-2-new'], [8000, 'new-max-2-1', 'new-max-2-2'], [10000, 'new-max-3-1', 'new-max-3-2']] },
] as const;
/** The kinds of use vidIQ names on that page; everything else is "Other". */
const KINDS = [['Keyword research', /^mcp-keyword/], ['Outlier videos', /^mcp-outlier-videos/], ['Trending videos', /^mcp-trending-videos/]] as const;
const DAY = 86_400_000;

function imageUrl(image: Image | undefined, width: number): string | null {
  const ref = image?.asset?._ref?.match(/^image-(\w+-\d+x\d+)-(\w+)$/);
  return ref ? `${IMAGES}${ref[1]}.${ref[2]}?w=${width}&q=90` : null;
}

/** A list vidIQ promised; anything else means its reply changed. */
function list<T>(value: T[] | undefined): T[] {
  if (!Array.isArray(value)) throw new VidiqError('vidIQ sent an answer youtubeIQ cannot read. Try again later.');
  return value;
}

/**
 * vidIQ's pages that hold its own people, courses and prices (vidiq-data ticket 11). All read live on each visit for
 * 0 credits and never stored: the coaches are real people, lesson links end after a while, and the repo holds none of it.
 */
export function createVidiqPages({ vidiq, now }: { vidiq: Vidiq; now: () => Date }) {
  const isFree = async () => (await vidiq.webLive<{ plan?: { type?: string } }>('/subscriptions/active')).plan?.type === 'free';

  async function courses() {
    const [all, free] = await Promise.all([vidiq.webLive<Listed[]>('/learn/masterclasses'), isFree()]);
    return { courses: list(all).map(({ data: c, progress_per_section: progress }) => ({
      id: c.id, name: c.name, authors: (c.authors ?? []).map((a) => a.name), categories: (c.categories ?? []).map((x) => x.name),
      durationSec: c.duration, lessons: c.sections.length, firstLesson: c.sections[0] ?? null, thumbnail: imageUrl(c.thumbnail, 375),
      locked: free && c.sectionDetails.every((s) => s.isPaid), watching: Object.keys(progress ?? {}).length > 0,
    })) };
  }

  const readCourse = (id: string) => Promise.all([vidiq.webLive<Course>('/learn/masterclasses/' + id), isFree()]);

  async function course(id: string) {
    const [{ data, progress_per_section: progress }, free] = await readCourse(id);
    return {
      id: data.id, name: data.name, authors: (data.authors ?? []).map((a) => ({ name: a.name, image: imageUrl(a.image, 55) })),
      lessons: list(data.sections).map((s) => ({
        id: s.id, name: s.name, description: s.description ?? '', durationSec: s.video?.video?.asset?.data?.duration ?? 0,
        progress: progress?.[s.id] ?? 0, locked: free && s.isPaid,
      })),
    };
  }

  /** vidIQ's signed links to one lesson: an HLS stream, and the MP4 for browsers without HLS. */
  async function lesson(courseId: string, lessonId: string) {
    const [{ data }, free] = await readCourse(courseId);
    const section = list(data.sections).find((s) => s.id === lessonId);
    if (!section) throw new InputError('This course has no such lesson.');
    if (free && section.isPaid) throw new InputError('This lesson needs a paid vidIQ plan.');
    const video = section.video?.video?.asset?.data, play = video?.playback_ids?.[0]?.id;
    if (!play) throw new VidiqError('vidIQ has no video for this lesson.');
    const signed = await vidiq.webLive<{ video: string; thumbnail: string }>(`/learn/masterclasses/${courseId}/sections/${lessonId}/signatures`);
    const mp4 = [...video?.static_renditions?.files ?? []].sort((a, b) => (b.height ?? 0) - (a.height ?? 0)).find((f) => f.name.endsWith('.mp4'));
    return {
      hls: `https://stream.mux.com/${play}.m3u8?token=${signed.video}`,
      mp4: mp4 ? `https://stream.mux.com/${play}/${mp4.name}?token=${signed.video}` : null,
      poster: `https://image.mux.com/${play}/thumbnail.jpg?token=${signed.thumbnail}`,
    };
  }

  /** Keeps how far a lesson was watched (0-100) at vidIQ, where its own player keeps it. */
  async function saveProgress(courseId: string, lessonId: string, progress: unknown) {
    if (typeof progress !== 'number' || !(progress >= 0 && progress <= 100)) throw new InputError('progress must be a number from 0 to 100');
    await vidiq.webCall('PUT', `/learn/masterclasses/${courseId}/sections/${lessonId}/progress`, { progress: Math.round(progress) });
  }

  /** vidIQ's coaches as its directory shows them; their emails and booking links stay out. */
  async function coaches() {
    const reply = await vidiq.webLive<{ coaches?: Coach[] }>('/coach-approach/coaches');
    return { coaches: list(reply.coaches).map(({ bio, ...c }) => ({
      id: c.coach_id, name: c.display_name, image: c.profile_image, skills: (c.strength ?? []).slice(0, 2), quote: bio.what_makes_great ?? '',
      niches: bio.preferred_niches ?? [], goodFit: bio.standout_qualities ?? [], expertise: bio.areas_of_expertise ?? [], loves: bio.loves ?? [],
      results: Object.values(bio.real_results ?? {}),
    })) };
  }

  /** vidIQ's Plans page: this month's credits by kind of use, and the plans with their live prices. */
  async function plans() {
    // The web app's own balance address (/quota/balance/global) refuses servers (404, 2026-12-20): the balance tool has the same numbers.
    const [free, prices, credits, events] = await Promise.all([
      isFree(), vidiq.webLive<{ plans?: Price[] }>('/subscriptions/plans/available/authed-smart?plan_bundle_id=mega-bundle&disableExperiment=true'),
      vidiq.credits(), vidiq.webLive<{ data?: Spent[] }>('/quota/events?client=mcp&limit=100'),
    ]);
    if (!credits.connected) throw new InputError('Connect vidIQ in Settings first.');
    const of = credits.monthlyMax, used = of - credits.monthly;
    const month = new Date(credits.monthlyResetsAt ?? now()); // the period began one month before its reset
    const start = month.setUTCMonth(month.getUTCMonth() - 1);
    const spent = list(events.data).filter((e) => Date.parse(e.createdAt) >= start);
    const kinds = KINDS.map(([name, feature]) => ({ name: name as string, credits: spent.reduce((sum, e) => sum + (feature.test(e.featureName) ? e.debitAmount : 0), 0) }));
    kinds.push({ name: 'Other', credits: used - kinds.reduce((sum, k) => sum + k.credits, 0) });
    const byId = new Map(list(prices.plans).map((p) => [p.id, p.plan_price.base]));
    return {
      free, currency: byId.values().next().value?.currency ?? 'USD',
      usage: { used, of, perMonth: Math.round(used / Math.max((now().getTime() - start) / DAY, 1) * 30), kinds: kinds.filter((k) => k.credits > 0) },
      plans: PLANS.map(({ name, sizes }) => ({ name, sizes: sizes.flatMap(([size, monthId, yearId]) => {
        const perMonth = byId.get(monthId)?.human_amount, year = byId.get(yearId)?.human_amount;
        return perMonth === undefined || year === undefined ? [] : [{ credits: size, month: perMonth, year }];
      }) })).filter((p) => p.sizes.length),
    };
  }

  return { courses, course, lesson, saveProgress, coaches, plans };
}
