import { useEffect, useState } from 'react';
import { api } from './api.ts';

/** Reads one of vidIQ's own pages (vidiq-data ticket 11) from our server; `path` null reads nothing. */
export function useApi<T>(path: string | null): { data: T | null; error: string | null } {
  const [state, setState] = useState<{ data: T | null; error: string | null }>({ data: null, error: null });
  useEffect(() => {
    setState({ data: null, error: null });
    if (!path) return;
    const ctrl = new AbortController();
    api<T>('GET', path, undefined, ctrl.signal)
      .then((data) => setState({ data, error: null }), (e: Error) => { if (e.name !== 'AbortError') setState({ data: null, error: e.message }); });
    return () => ctrl.abort();
  }, [path]);
  return state;
}

export const PageError = ({ text }: { text: string }) => (
  <p className="notice notice--error">{text} {/Settings/.test(text) && <a href="#/settings">Open Settings</a>}</p>
);
