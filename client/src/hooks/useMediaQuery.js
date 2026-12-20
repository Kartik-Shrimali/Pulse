import { useEffect, useState } from 'react';

// true while the CSS media query matches, for the few layout choices that
// CSS classes can't make (such as how many axis labels Recharts draws).
export function useMediaQuery(query) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);

  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);

  return matches;
}
