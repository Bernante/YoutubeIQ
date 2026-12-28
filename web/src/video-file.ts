import { SHEET_FRAMES, SHEETS, at, type Measured, type Sound } from '../../server/review-rules.ts';
import { secondText } from '../../server/frame-note-rules.ts';

const OPENING = 6; // seconds the first sheet of frames covers
const LOOKS = 240; // how often the picture is compared at most
const LOOK_EDGE = 24; // pixels: enough to see that the scene changed
const CHANGED = 28; // of 255, on average over the picture. shortcut: a slow fade between two scenes is missed; compare over a second if that matters.
const SHEET_EDGE = 1568; // pixels: Claude makes bigger pictures this small anyway
const END = 0.1; // seconds before the end: at the very end some browsers show nothing
const SEEK_MS = 10_000;
const SOUND_RATE = 8_000; // samples a second: only the loudness counts
const MAX_SOUND_BYTES = 500_000_000; // the whole file must fit in memory to read its sound
const STEP = 0.5; // seconds of one loudness
const QUIET = -45, SILENT = -100; // decibels
const MIN_QUIET = 1, MAX_QUIET = 20; // seconds, and stretches

export class VideoFileError extends Error {}
/** `sheets`, `thumbnail`: JPEG pictures as base64. Everything the server gets of a video file. */
export type FileLook = Omit<Measured, 'sheets' | 'thumbnail'> & { sheets: { picture: string; times: number[] }[] };

const tenth = (x: number) => Math.round(x * 10) / 10;

/** The times of the frames, by sheet. */
export function frameTimes(seconds: number): number[][] {
  const opening = Math.min(OPENING, seconds / SHEETS), last = seconds - END, others = (SHEETS - 1) * SHEET_FRAMES;
  const all = [...Array.from({ length: SHEET_FRAMES }, (_, i) => (i * opening) / SHEET_FRAMES), ...Array.from({ length: others }, (_, i) => opening + ((i + 1) * (last - opening)) / others)].map((x) => Math.round(x * 100) / 100);
  return Array.from({ length: SHEETS }, (_, i) => all.slice(i * SHEET_FRAMES, (i + 1) * SHEET_FRAMES)).map((times) => (seconds < 10 ? times : times.map(tenth)));
}

/** The time that stands on a frame: 0:01.95. */
export const stamp = (time: number) => at(time) + String((Math.round(time * 100) % 100) / 100).slice(1);

export function lookTimes(seconds: number): { every: number; times: number[] } {
  const every = Math.max(STEP, tenth(seconds / LOOKS + 0.049)); // rounded up
  return { every, times: Array.from({ length: Math.min(LOOKS, Math.ceil(seconds / every)) }, (_, i) => tenth(i * every)) };
}

/** When the picture changed much. `looks`: small grey copies of it, `every` so many seconds. */
export function changesIn(looks: Uint8ClampedArray[], every: number): Measured['changes'] {
  const differs = (a: Uint8ClampedArray, b: Uint8ClampedArray) => a.reduce((sum, x, i) => sum + Math.abs(x - b[i]), 0) / a.length >= CHANGED;
  return { every, times: looks.flatMap((look, i) => (i && differs(look, looks[i - 1]) ? [tenth(i * every)] : [])) };
}

export function soundOf(samples: Float32Array, rate: number): Sound {
  const size = Math.round(rate * STEP), power: number[] = [];
  for (let i = 0; i < samples.length; i += size) {
    const part = samples.subarray(i, i + size);
    power.push(part.reduce((sum, x) => sum + x * x, 0) / part.length);
  }
  const decibels = (parts: number[]) => tenth(Math.max(SILENT, 10 * Math.log10(parts.reduce((a, b) => a + b, 0) / (parts.length || 1) || 1e-10)));
  const quiet: Sound['quiet'] = [];
  power.forEach((p, i) => {
    if (decibels([p]) >= QUIET) return;
    const from = i * STEP, to = tenth(Math.min(from + STEP, samples.length / rate)), last = quiet.at(-1);
    if (last && last.to === from) last.to = to; else quiet.push({ from, to });
  });
  const first = power.findIndex((p) => decibels([p]) >= QUIET);
  return { ...(first < 0 ? {} : { startsAt: first * STEP }), quiet: quiet.filter((q) => q.to - q.from >= MIN_QUIET).slice(0, MAX_QUIET), opening: decibels(power.slice(0, 3 / STEP)), usual: decibels(power) };
}

export function layout(w: number, h: number): { columns: number; width: number; height: number } {
  const columns = h > w ? 6 : 4, width = Math.floor(SHEET_EDGE / columns);
  return { columns, width, height: Math.round((width * h) / w) };
}

async function readSound(file: File): Promise<Sound | undefined> {
  if (file.size > MAX_SOUND_BYTES) return undefined;
  try {
    const sound = await new OfflineAudioContext(1, 1, SOUND_RATE).decodeAudioData(await file.arrayBuffer());
    const channels = Array.from({ length: sound.numberOfChannels }, (_, i) => sound.getChannelData(i)), energy = (c: Float32Array) => c.reduce((sum, x) => sum + x * x, 0);
    return soundOf(channels.reduce((best, c) => (energy(c) > energy(best) ? c : best)), sound.sampleRate); // one side may be silent
  } catch { return undefined; } // no sound in it, or one this browser can't read
}

/** Resolves with the event `name` of the video; its error, and a wait that is too long, reject. */
const wait = (video: HTMLVideoElement, name: 'loadeddata' | 'seeked') => new Promise<void>((resolve, reject) => {
  const over = (end: () => void) => () => { clearTimeout(timer); video.removeEventListener(name, good); video.removeEventListener('error', bad); end(); };
  const no = () => reject(new VideoFileError('This browser can\'t play this file, so it can\'t look at it. Save the video as MP4 (H.264) and choose that one.'));
  const good = over(resolve), bad = over(no), timer = setTimeout(bad, SEEK_MS);
  video.addEventListener(name, good);
  video.addEventListener('error', bad);
});

/**
 * Looks at a video file here in the browser: frames as small pictures, when the picture changes, and how loud the sound is. The file itself
 * never leaves the computer. `onProgress`: from 0 to 1.
 */
export async function lookAt(file: File, onProgress: (done: number) => void, signal: AbortSignal): Promise<FileLook> {
  const url = URL.createObjectURL(file), video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  try {
    const loaded = wait(video, 'loadeddata');
    video.src = url;
    await loaded;
    const { duration: seconds, videoWidth, videoHeight } = video;
    if (!Number.isFinite(seconds) || seconds < 1 || !videoWidth) throw new VideoFileError('This file has no video of a second or more in it.');
    const { every, times: looks } = lookTimes(seconds), sheets = frameTimes(seconds), { columns, width, height } = layout(videoWidth, videoHeight);
    const small = canvas(LOOK_EDGE, LOOK_EDGE), copies: Uint8ClampedArray[] = [];
    const drawn = sheets.map((times) => ({ times, ...canvas(columns * width, Math.ceil(times.length / columns) * height) }));
    const all = [...looks.map((time) => ({ time, sheet: -1, i: 0 })), ...sheets.flatMap((times, sheet) => times.map((time, i) => ({ time, sheet, i })))].sort((a, b) => a.time - b.time);
    for (const [n, { time, sheet, i }] of all.entries()) {
      if (signal.aborted) throw new VideoFileError('Stopped.');
      const to = Math.min(time, Math.max(0, seconds - END));
      if (video.currentTime !== to) {
        const there = wait(video, 'seeked');
        video.currentTime = to;
        await there;
      }
      if (sheet < 0) {
        small.c.drawImage(video, 0, 0, LOOK_EDGE, LOOK_EDGE);
        const { data } = small.c.getImageData(0, 0, LOOK_EDGE, LOOK_EDGE);
        copies.push(Uint8ClampedArray.from({ length: LOOK_EDGE * LOOK_EDGE }, (_, p) => (data[p * 4] + data[p * 4 + 1] + data[p * 4 + 2]) / 3));
      } else {
        const { c } = drawn[sheet], x = (i % columns) * width, y = Math.floor(i / columns) * height;
        c.drawImage(video, x, y, width, height);
        label(c, stamp(time), x, y);
      }
      onProgress((n + 1) / (all.length + 1));
    }
    const sound = await readSound(file);
    if (signal.aborted) throw new VideoFileError('Stopped.');
    onProgress(1);
    return { seconds: tenth(seconds), sheets: drawn.map((d) => ({ picture: jpeg(d.el), times: d.times })), changes: changesIn(copies, every), ...(sound ? { sound } : {}) };
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

/** The picture of a video file at second `at`, or of a picture file, `edge` pixels long at most. The file never leaves the computer. */
export async function frameAt(file: File, at: number, edge: number): Promise<HTMLCanvasElement> {
  const scaled = (source: CanvasImageSource, w: number, h: number) => {
    const scale = Math.min(1, edge / Math.max(w, h)), { el, c } = canvas(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)));
    c.drawImage(source, 0, 0, el.width, el.height);
    return el;
  };
  if (file.type.startsWith('image/')) {
    const picture = await createImageBitmap(file).catch(() => { throw new VideoFileError('This picture could not be read. Choose a JPEG or PNG.'); });
    return scaled(picture, picture.width, picture.height);
  }
  const url = URL.createObjectURL(file), video = Object.assign(document.createElement('video'), { muted: true, playsInline: true, preload: 'auto' });
  try {
    const loaded = wait(video, 'loadeddata');
    video.src = url;
    await loaded;
    if (!video.videoWidth) throw new VideoFileError('There is no picture in this file.');
    if (Number.isFinite(video.duration) && at > video.duration + 1) throw new VideoFileError(`This file is only ${secondText(video.duration)} long, so it has no picture at ${secondText(at)}. Is it the right version?`);
    const to = Math.max(0, Math.min(at, video.duration - END));
    if (video.currentTime !== to) {
      const there = wait(video, 'seeked');
      video.currentTime = to;
      await there;
    }
    return scaled(video, video.videoWidth, video.videoHeight);
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

function canvas(width: number, height: number) {
  const el = document.createElement('canvas');
  el.width = width;
  el.height = height;
  return { el, c: el.getContext('2d', { willReadFrequently: width === LOOK_EDGE })! };
}
export const jpeg = (el: HTMLCanvasElement) => el.toDataURL('image/jpeg', 0.8).split(',')[1];

function label(c: CanvasRenderingContext2D, text: string, x: number, y: number) {
  c.font = '600 20px sans-serif';
  c.fillStyle = '#000';
  c.fillRect(x, y, c.measureText(text).width + 12, 28);
  c.fillStyle = '#fff';
  c.fillText(text, x + 6, y + 21);
}
