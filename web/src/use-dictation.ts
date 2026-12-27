import { useEffect, useRef, useState } from 'react';

/** The part of the browser's speech recognition used here; TypeScript doesn't know it. */
type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean; start: () => void; stop: () => void; abort: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean } & ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
};
const { SpeechRecognition, webkitSpeechRecognition } = globalThis as unknown as Record<'SpeechRecognition' | 'webkitSpeechRecognition', (new () => Recognition) | undefined>;
const Speech = SpeechRecognition ?? webkitSpeechRecognition;

/** Not every browser can (Firefox can't). */
export const canDictate = Boolean(Speech);

const WHY: Record<string, string> = {
  'not-allowed': 'The microphone is not allowed. Allow it for this page in your browser, then try again.', 'service-not-allowed': 'Your browser does not allow speech recognition on this page.',
  'audio-capture': 'No microphone was found.', network: "Your browser could not reach its speech recognition. Check the internet connection.",
};

/** Speech into text, in the language of the browser. `onText` gets every finished piece, `hearing` is the one not finished yet. */
export function useDictation(onText: (text: string) => void) {
  const [on, setOn] = useState(false), [hearing, setHearing] = useState(''), [error, setError] = useState<string | null>(null);
  const running = useRef<Recognition | null>(null), say = useRef(onText);
  say.current = onText;
  useEffect(() => () => running.current?.abort(), []);

  function start() {
    if (running.current) return;
    const r = running.current = new Speech!();
    r.lang = navigator.language;
    r.continuous = r.interimResults = true;
    r.onresult = (e) => {
      let open = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const { transcript } = e.results[i][0];
        if (e.results[i].isFinal) say.current(transcript.trim()); else open += transcript;
      }
      setHearing(open);
    };
    r.onerror = ({ error: code }) => { if (code !== 'no-speech' && code !== 'aborted') setError(WHY[code] ?? `Dictation stopped (${code}).`); };
    r.onend = () => { running.current = null; setOn(false); setHearing(''); };
    setError(null);
    setOn(true);
    r.start();
  }
  return { on, hearing, error, start, stop: () => running.current?.stop() };
}
