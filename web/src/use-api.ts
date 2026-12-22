import { useEffect, useState } from 'react';
import { api } from './api.ts';

/** Reads `path` from our server once, when the component opens. */
export function useApi<T>(path: string): { data: T | null; error: string | null } {
  const [state, setState] = useState<{ data: T | null; error: string | null }>({ data: null, error: null });
  useEffect(() => {
    setState({ data: null, error: null });
    const ctrl = new AbortController();
    api<T>('GET', path, undefined, ctrl.signal)
      .then((data) => setState({ data, error: null }), (e: Error) => { if (e.name !== 'AbortError') setState({ data: null, error: e.message }); });
    return () => ctrl.abort();
  }, [path]);
  return state;
}
