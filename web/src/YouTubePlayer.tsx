import { useEffect, useRef, useState, type RefObject } from 'react';

type Player = { getCurrentTime: () => number; seekTo: (at: number, allowSeekAhead: boolean) => void; playVideo: () => void; pauseVideo: () => void; mute: () => void; unMute: () => void; getPlayerState: () => number; destroy: () => void };
type Api = { Player: new (at: HTMLElement, options: object) => Player };
const page = window as unknown as { YT?: Partial<Api>; onYouTubeIframeAPIReady?: () => void };

let loading: Promise<Api> | null = null;
/** YouTube's own script for its player (https://developers.google.com/youtube/iframe_api_reference), loaded once. */
function playerApi(): Promise<Api> {
  if (page.YT?.Player) return Promise.resolve(page.YT as Api);
  loading ??= new Promise<Api>((resolve, reject) => {
    page.onYouTubeIframeAPIReady = () => resolve(page.YT as Api);
    const script = Object.assign(document.createElement('script'), { src: 'https://www.youtube.com/iframe_api' });
    script.onerror = () => { loading = null; script.remove(); reject(new Error()); };
    document.head.append(script);
  });
  return loading;
}

const PLAYING = 1, UNSTARTED = [-1, 5]; // YouTube's numbers for what a player does

/** What the page can do with a player once it is ready. */
export type Controls = { time: () => number; go: (at: number) => void; play: () => void; pause: () => void };

/** A video on YouTube's own player. `controls` is null until it is ready. Nothing may be drawn over it (YouTube's rules). */
export function YouTubePlayer({ videoId, title, muted, controls }: { videoId: string; title: string; muted?: boolean; controls: RefObject<Controls | null> }) {
  const box = useRef<HTMLDivElement>(null), [failed, setFailed] = useState(false);
  useEffect(() => {
    let player: Player | null = null, gone = false, wanted: number | null = null;
    setFailed(false);
    playerApi().then((api) => {
      if (gone) return;
      const at = document.createElement('div'); // YouTube puts its frame in the place of this one
      box.current!.replaceChildren(at);
      /** Shows the picture at a time. A video that never played has none yet: it starts without sound and stops there. */
      const go = (to: number) => {
        if (!UNSTARTED.includes(made.getPlayerState())) { made.seekTo(to, true); return made.pauseVideo(); }
        wanted = to;
        made.mute();
        made.seekTo(to, true);
        made.playVideo();
      };
      const made: Player = player = new api.Player(at, {
        host: 'https://www.youtube-nocookie.com', videoId, playerVars: { playsinline: 1, rel: 0, origin: location.origin },
        events: {
          onReady: () => {
            if (gone) return;
            if (muted) made.mute();
            controls.current = { time: () => wanted ?? (made.getCurrentTime() || 0), play: () => { if (wanted !== null && !muted) made.unMute(); wanted = null; made.playVideo(); }, pause: () => { if (wanted === null) made.pauseVideo(); }, go };
          },
          onStateChange: ({ data }: { data: number }) => {
            if (data !== PLAYING || wanted === null) return;
            made.pauseVideo();
            made.seekTo(wanted, true);
            wanted = null;
            if (!muted) made.unMute();
          },
          onError: () => { if (!gone) setFailed(true); },
        },
      });
    }, () => { if (!gone) setFailed(true); });
    return () => { gone = true; controls.current = null; player?.destroy(); box.current?.replaceChildren(); };
  }, [videoId]);
  return (
    <>
      <div ref={box} className="note-screen" role="group" aria-label={title} />
      {failed && <p className="notice notice--error" role="alert">YouTube can't show this video here. It may be private or deleted, or showing it on other pages is switched off in YouTube Studio. <a href={'https://youtu.be/' + videoId} target="_blank" rel="noreferrer">Open it on YouTube</a></p>}
    </>
  );
}
