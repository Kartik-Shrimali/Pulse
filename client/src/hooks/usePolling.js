import { useCallback, useEffect, useRef, useState } from 'react';

// Runs fetcher now and then every intervalMs while the component is shown
// (ARCHITECTURE.md 6.3: polling instead of WebSockets).
//
// - Never two requests at once: a tick that comes while one is still
//   running is skipped, so a slow server is not piled on.
// - While the browser tab is hidden, ticks are skipped; when it becomes
//   visible again it fetches straight away, so the data is not stale.
// - A failed poll keeps the last good data and sets error, so the page can
//   say "could not refresh" instead of going blank.
//
// fetcher should be stable (wrap it in useCallback), and resolve to the data.
export function usePolling(fetcher, intervalMs) {
  const [state, setState] = useState({ data: null, error: null, isLoading: true });
  const isMounted = useRef(false);
  const isFetching = useRef(false);

  const run = useCallback(async () => {
    if (isFetching.current) return;
    isFetching.current = true;
    try {
      const data = await fetcher();
      if (isMounted.current) setState({ data, error: null, isLoading: false });
    } catch (error) {
      if (isMounted.current) setState((current) => ({ ...current, error, isLoading: false }));
    } finally {
      isFetching.current = false;
    }
  }, [fetcher]);

  useEffect(() => {
    isMounted.current = true;
    run();

    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') run();
    }, intervalMs);

    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') run();
    }
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      isMounted.current = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [run, intervalMs]);

  // For "Try again": show the loading state again only if there is nothing
  // on screen yet; otherwise keep the old data visible while refetching.
  const refetch = useCallback(() => {
    setState((current) => (current.data === null ? { ...current, error: null, isLoading: true } : current));
    run();
  }, [run]);

  return { ...state, refetch };
}
