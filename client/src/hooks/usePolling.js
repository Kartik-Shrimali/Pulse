import { useCallback, useEffect, useRef, useState } from 'react';

// Runs fetcher now and then every intervalMs while the component is shown
// (ARCHITECTURE.md 6.3: polling instead of WebSockets).
//
// - Timer ticks never pile up: a tick is skipped while a request is still
//   running, so a slow server is not flooded.
// - While the browser tab is hidden, ticks are skipped; when it becomes
//   visible again it fetches straight away, so the data is not stale.
// - A failed poll keeps the last good data and sets error, so the page can
//   say "could not refresh" instead of going blank.
// - refetch() always starts a fresh request (for "Try again" and after an
//   action such as pause) and returns a promise that settles when it is done.
//   Every request gets a number and only the newest one may update state, so
//   an older, slower answer can never overwrite newer data.
//
// fetcher should be stable (wrap it in useCallback), and resolve to the data.
export function usePolling(fetcher, intervalMs) {
  const [state, setState] = useState({ data: null, error: null, isLoading: true });
  const isMounted = useRef(false);
  const latestRequest = useRef(0);
  const requestsInFlight = useRef(0);

  const load = useCallback(async () => {
    latestRequest.current += 1;
    const requestId = latestRequest.current;
    requestsInFlight.current += 1;
    try {
      const data = await fetcher();
      if (isMounted.current && requestId === latestRequest.current) {
        setState({ data, error: null, isLoading: false });
      }
    } catch (error) {
      if (isMounted.current && requestId === latestRequest.current) {
        setState((current) => ({ ...current, error, isLoading: false }));
      }
    } finally {
      requestsInFlight.current -= 1;
    }
  }, [fetcher]);

  useEffect(() => {
    isMounted.current = true;
    load();

    function tick() {
      if (document.visibilityState === 'visible' && requestsInFlight.current === 0) load();
    }

    const timer = setInterval(tick, intervalMs);
    document.addEventListener('visibilitychange', tick);

    return () => {
      isMounted.current = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [load, intervalMs]);

  // Shows the loading state again only if there is nothing on screen yet;
  // otherwise the old data stays visible while the new request runs.
  const refetch = useCallback(() => {
    setState((current) => (current.data === null ? { ...current, error: null, isLoading: true } : current));
    return load();
  }, [load]);

  return { ...state, refetch };
}
