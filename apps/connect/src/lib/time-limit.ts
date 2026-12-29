import { AppState } from 'react-native';

/**
 * A signal that aborts once `ms` have gone by on the clock. A phone suspends an app it does not
 * show, and the app's timers stand still meanwhile, so the clock is looked at again when it comes
 * back. Call `clear` when the work is over.
 */
export function timeLimit(ms: number) {
  const controller = new AbortController();
  const end = Date.now() + ms;
  const timer = setTimeout(() => controller.abort(), ms);
  const subscription = AppState.addEventListener('change', () => {
    if (Date.now() >= end) controller.abort();
  });
  return {
    clear: () => {
      clearTimeout(timer);
      subscription.remove();
    },
    signal: controller.signal,
  };
}
