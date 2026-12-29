import { TILES_URL } from './style';

/** How often a network that did not draw a map is asked again, and how soon it has to answer to be good for one. */
const ASK_AGAIN = 10_000;
const QUICK = 3000;

/** Calls `onAnswer` each time the maps' own server answers in good time, until what it returns is called. */
export function whenMapsAnswer(onAnswer: () => void) {
  let asked: AbortController | null = null;
  const ask = async () => {
    const mine = new AbortController();
    asked = mine;
    const late = setTimeout(() => mine.abort(), QUICK);
    try {
      const answer = await fetch(TILES_URL, { cache: 'no-store', signal: mine.signal });
      if (answer.ok && !mine.signal.aborted) onAnswer();
    } catch {
      // No network yet: asked again.
    } finally {
      clearTimeout(late);
    }
  };
  const timer = setInterval(() => void ask(), ASK_AGAIN);
  return () => {
    clearInterval(timer);
    asked?.abort();
  };
}
