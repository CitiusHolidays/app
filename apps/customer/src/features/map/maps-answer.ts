import { TILES_URL } from './style';

/** How often a network that did not draw a map is asked again: for the first while, and then less and less often. */
const ASK_AGAIN = 10_000;
const FIRST_WHILE = 120_000;
const SLOWER = 1.5;
const SELDOM = 60_000;
/** How soon it has to answer to be good for a map. */
const QUICK = 3000;

/**
 * Calls `onAnswer` each time the maps' own server answers in good time, until what it returns is called. `woke`: it was
 * asked before and did not; a line that is only slow answers from the first.
 */
export function whenMapsAnswer(onAnswer: (woke: boolean) => void) {
  let asked: AbortController | null = null;
  let failed = false;
  const ask = async () => {
    const mine = new AbortController();
    asked = mine;
    const late = setTimeout(() => mine.abort(), QUICK);
    try {
      const answer = await fetch(TILES_URL, { cache: 'no-store', signal: mine.signal });
      if (mine.signal.aborted) return;
      if (answer.ok) onAnswer(failed);
      else failed = true;
    } catch {
      // No network yet: asked again.
      failed = true;
    } finally {
      clearTimeout(late);
    }
  };
  let waited = 0;
  let timer: ReturnType<typeof setTimeout>;
  const askIn = (wait: number) => {
    timer = setTimeout(() => {
      waited += wait;
      askIn(waited < FIRST_WHILE ? ASK_AGAIN : Math.min(SELDOM, wait * SLOWER));
      void ask();
    }, wait);
  };
  askIn(ASK_AGAIN);
  return () => {
    clearTimeout(timer);
    asked?.abort();
  };
}
