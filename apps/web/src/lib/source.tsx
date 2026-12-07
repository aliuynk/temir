import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import type { Overview, ReceiptRow, Source } from './types';

const SourceContext = createContext<Source | null>(null);

export function SourceProvider({ source, children }: { source: Source; children: ReactNode }) {
  return <SourceContext.Provider value={source}>{children}</SourceContext.Provider>;
}

export function useSource(): Source {
  const source = useContext(SourceContext);
  if (!source) throw new Error('useSource outside SourceProvider');
  return source;
}

/** Run an async loader, keep the last good value while reloading. */
export function useAsync<T>(load: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data?: T; error?: Error; loading: boolean }>({
    loading: true,
  });
  const counter = useRef(0);
  const reload = useCallback(() => {
    const id = ++counter.current;
    setState((s) => ({ ...s, loading: true }));
    load().then(
      (data) => id === counter.current && setState({ data, loading: false }),
      (error: Error) =>
        id === counter.current && setState((s) => ({ ...s, error, loading: false })),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(reload, [reload]);
  return { ...state, reload };
}

/** Subscribe to live receipts. */
export function useLive(listener: (row: ReceiptRow) => void) {
  const source = useSource();
  const ref = useRef(listener);
  ref.current = listener;
  useEffect(() => source.subscribe((row) => ref.current(row)), [source]);
}

/**
 * The overview, refreshed as receipts arrive (at most every 1.5s) and every 30s.
 * Returns the newest live rows too, so feeds can animate them in.
 */
export function useLiveOverview() {
  const source = useSource();
  const overview = useAsync<Overview>(() => source.overview(), [source]);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useLive((row) => {
    setFresh((set) => new Set(set).add(row.id));
    if (!pending.current) {
      pending.current = setTimeout(() => {
        pending.current = undefined;
        overview.reload();
      }, 1500);
    }
  });

  useEffect(() => {
    const timer = setInterval(overview.reload, 30_000);
    return () => clearInterval(timer);
  }, [overview.reload]);

  return { ...overview, fresh };
}
