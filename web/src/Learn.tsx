import { useMemo, useRef, useState } from 'react';
import { ArrowLeft, BadgeCheck, Check, ChevronDown, Lock, Rocket, Search } from 'lucide-react';
import { api } from './api.ts';
import { Skeletons } from './video.tsx';
import { PageError, useApi } from './vidiq-page.tsx';

type Course = {
  id: string; name: string; authors: string[]; categories: string[]; durationSec: number; lessons: number; firstLesson: string | null;
  thumbnail: string | null; locked: boolean;
};
type Lesson = { id: string; name: string; description: string; durationSec: number; progress: number; locked: boolean };
type CourseDetail = { id: string; name: string; authors: { name: string; image: string | null }[]; lessons: Lesson[] };

/** vidIQ's tabs, in its order. */
const CATEGORIES = ['Growth & Strategy', 'Creator Inspiration', 'Editing & Production', 'Storytelling & Creativity', 'Short-Form Content'];
const FIRST = 3; // cards before "Show More"
const DONE = 90; // vidIQ calls a lesson done above this percent
const PLANS = '#/plans?step=plans';

const long = (sec: number) => { const m = Math.floor(sec / 60), h = Math.floor(m / 60); return h ? `${h}h ${m % 60}m` : `${m}m`; };

/** vidIQ's Learn page: its courses, searched by title and teacher, filtered by category. */
export function Learn({ course, lesson }: { course?: string; lesson?: string }) {
  return course ? <CoursePage key={course} id={course} lesson={lesson} /> : <CourseList />;
}

function CourseList() {
  const { data, error } = useApi<{ courses: Course[] }>('/api/learn');
  const [text, setText] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const wanted = text.trim().toLowerCase();
  const found = useMemo(() => (data?.courses ?? []).filter((c) => `${c.name} ${c.authors.join(' ')}`.toLowerCase().includes(wanted)), [data, wanted]);
  const inCategory = (name: string) => found.filter((c) => c.categories.includes(name));

  if (error) return <PageError text={error} />;
  const filtered = category ? inCategory(category) : found;
  const whole = all || !!wanted || !!category;
  return (
    <div className="vq-page">
      <div className="learn-search">
        <Search size={16} aria-hidden />
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search classes, topics, or instructors" aria-label="Search classes, topics, or instructors" />
      </div>
      <div className="learn-tabs">
        {CATEGORIES.filter((name) => !wanted || name === category || inCategory(name).length).map((name) => (
          <button key={name} className={'learn-tab' + (name === category ? ' on' : '')} aria-pressed={name === category} onClick={() => setCategory(name === category ? null : name)}>
            {name}{wanted && <span className="learn-count">{inCategory(name).length}</span>}
          </button>
        ))}
      </div>
      <ul className="learn-grid">
        {!data ? <Skeletons li count={FIRST} className="skeleton--course" /> : (whole ? filtered : filtered.slice(0, FIRST)).map((c) => <CourseCard key={c.id} c={c} />)}
      </ul>
      {data && !whole && found.length > FIRST && <button className="learn-more" onClick={() => setAll(true)}>Show More <ChevronDown size={16} aria-hidden /></button>}
      {all && !wanted && !category && <button className="learn-more" onClick={() => setAll(false)}>Show Fewer <ChevronDown className="up" size={16} aria-hidden /></button>}
    </div>
  );
}

function CourseCard({ c }: { c: Course }) {
  return (
    <li>
      <a className="course" href={c.locked || !c.firstLesson ? PLANS : `#/learn/${c.id}/${c.firstLesson}`}>
        <span className="course-thumb">
          {c.thumbnail && <img src={c.thumbnail} alt="" width={375} height={211} loading="lazy" />}
          {c.locked && <span className="course-tag course-tag--top"><Rocket size={12} aria-hidden /> Upgrade to unlock</span>}
          <span className="course-tag">{long(c.durationSec)} • {c.lessons} {c.lessons === 1 ? 'Lesson' : 'Lessons'}</span>
        </span>
        <span className="course-small">{c.authors[0]}</span>
        <span className="course-name">{c.name}</span>
        <span className="course-small">{c.categories.join(', ')}</span>
      </a>
    </li>
  );
}

function CoursePage({ id, lesson }: { id: string; lesson?: string }) {
  const { data, error } = useApi<CourseDetail>('/api/learn/' + encodeURIComponent(id));
  const [watched, setWatched] = useState<Record<string, number>>({});
  const [autoPlay, setAutoPlay] = useState(false); // vidIQ starts a lesson by itself only when it is picked from the list
  if (error) return <PageError text={error} />;
  const now = data?.lessons.find((l) => l.id === lesson) ?? data?.lessons[0];
  const progress = (l: Lesson) => Math.max(l.progress, watched[l.id] ?? 0);
  return (
    <div className="vq-page lesson-page">
      <div>
        {now ? now.locked ? <LockedLesson /> : (
          <Player key={now.id} course={id} lesson={now.id} from={progress(now)} autoPlay={autoPlay} onProgress={(p) => setWatched((w) => ({ ...w, [now.id]: p }))} />
        ) : <div className="lesson-video skeleton" />}
        {data && now && (
          <>
            <div className="lesson-authors">
              <span className="lesson-faces">{data.authors.map((a) => a.image && <img key={a.name} src={a.image} alt="" width={55} height={55} />)}</span>
              <span>
                <strong>{data.authors.map((a) => a.name).join(' & ')}</strong>
                <span className="lesson-verified"><BadgeCheck size={18} aria-hidden /> Verified YouTube experts</span>
              </span>
            </div>
            <h2 className="lesson-title">{now.name}</h2>
            <p className="lesson-text">{now.description}</p>
          </>
        )}
      </div>
      <ol className="lesson-list">
        {data?.lessons.map((l, i) => (
          <li key={l.id}>
            <a className="lesson-card" href={l.locked ? PLANS : `#/learn/${id}/${l.id}`} aria-current={l.id === now?.id ? 'true' : undefined} onClick={() => setAutoPlay(true)}>
              <span className="lesson-tags">
                <span>Lesson {i + 1}</span><span>{Math.ceil(l.durationSec / 60)} min</span>
                {l.locked ? <span className="lesson-boost"><Rocket size={12} aria-hidden /> Boost</span> : progress(l) > DONE && <Check size={14} aria-label="Watched" />}
              </span>
              <strong>{l.name}</strong>
              <span className="lesson-bar"><span style={{ width: `${progress(l)}%` }} /></span>
            </a>
          </li>
        ))}
      </ol>
    </div>
  );
}

const LockedLesson = () => (
  <div className="lesson-video lesson-video--locked"><Lock size={24} aria-hidden /><a className="btn btn--primary" href={PLANS}>Upgrade to unlock</a></div>
);

/** Plays vidIQ's own signed stream and saves how far it was watched at vidIQ, every 5 percent. */
function Player({ course, lesson, from, autoPlay, onProgress }: { course: string; lesson: string; from: number; autoPlay: boolean; onProgress: (percent: number) => void }) {
  const path = `/api/learn/${encodeURIComponent(course)}/lessons/${encodeURIComponent(lesson)}`;
  const { data, error } = useApi<{ hls: string; mp4: string | null; poster: string }>(path);
  const saved = useRef(from);
  const save = (video: HTMLVideoElement) => {
    const percent = Math.round((video.currentTime / video.duration) * 100);
    const step = percent >= saved.current + 5 || (percent > DONE && saved.current <= DONE) || (percent === 100 && saved.current < 100);
    if (!step) return; // also false while the length is unknown (NaN)
    saved.current = percent;
    onProgress(percent);
    api('POST', path, { progress: percent }).catch(() => {}); // watching goes on; the next 5 percent tries again
  };
  if (error) return <PageError text={error} />;
  if (!data) return <div className="lesson-video skeleton" />;
  return (
    <video className="lesson-video" controls playsInline autoPlay={autoPlay} poster={data.poster} onTimeUpdate={(e) => save(e.currentTarget)} onEnded={(e) => save(e.currentTarget)}>
      <source src={data.hls} type="application/vnd.apple.mpegurl" />
      {data.mp4 && <source src={data.mp4} type="video/mp4" />}
    </video>
  );
}

/** The arrow that stands in the page title's place on a course. */
export const BackToLearn = () => <a className="lesson-back" href="#/learn" aria-label="Back to Learn"><ArrowLeft size={21} aria-hidden /></a>;
