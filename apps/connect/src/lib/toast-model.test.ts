import { motion } from '@citius/ui';

import { dropToast, leaveToast, liveToast, type ShownToast, showToast, shownFor, startToastTimer, type Toast } from './toast-model';

const toast = (id: number, extra: Partial<Toast> = {}): Toast => ({ id, text: `Toast ${id}`, tone: 'done', ...extra });
const undo = { label: 'Undo', onPress: () => undefined };

describe('how long a toast stays', () => {
  it('is 4 s for words and 5 s when there is an action to reach for', () => {
    expect(shownFor(toast(1))).toBe(motion.toastShown);
    expect(shownFor(toast(1, { action: undo }))).toBe(motion.toastShownAction);
    expect(motion.toastShown).toBe(4000);
    expect(motion.toastShownAction).toBe(5000);
  });
});

describe('the toast timer', () => {
  beforeEach(() => jest.useFakeTimers({ now: 0 }));
  afterEach(() => jest.useRealTimers());

  it('fires once its time has passed, and only once', () => {
    const done = jest.fn();
    startToastTimer(4000, done);
    jest.advanceTimersByTime(3999);
    expect(done).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(done).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(10_000);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('stops while a finger is on the toast, then runs on with the time that was left', () => {
    const done = jest.fn();
    const timer = startToastTimer(4000, done);
    jest.advanceTimersByTime(1500);
    timer.pause();
    // Held for a long read: the time does not run.
    jest.advanceTimersByTime(20_000);
    expect(done).not.toHaveBeenCalled();
    timer.resume();
    jest.advanceTimersByTime(2499);
    expect(done).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('pauses and resumes cleanly when touched more than once', () => {
    const done = jest.fn();
    const timer = startToastTimer(4000, done);
    jest.advanceTimersByTime(1000);
    timer.pause();
    timer.pause();
    jest.advanceTimersByTime(5000);
    timer.resume();
    timer.resume();
    jest.advanceTimersByTime(1000);
    timer.pause();
    jest.advanceTimersByTime(5000);
    timer.resume();
    jest.advanceTimersByTime(1999);
    expect(done).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('never fires once cancelled, even if resumed', () => {
    const done = jest.fn();
    const timer = startToastTimer(4000, done);
    timer.pause();
    timer.cancel();
    timer.resume();
    jest.advanceTimersByTime(10_000);
    expect(done).not.toHaveBeenCalled();
  });
});

describe('replacing a toast', () => {
  it('shows the new toast at once and sends the old one out, with no queue', () => {
    const one = showToast([], toast(1));
    expect(liveToast(one)?.id).toBe(1);
    const two = showToast(one, toast(2));
    expect(liveToast(two)?.id).toBe(2);
    expect(two.find((shown) => shown.id === 1)?.leaving).toBe('replaced');
  });

  it('keeps only the newest live when toasts come quickly', () => {
    let list: ShownToast[] = [];
    for (const id of [1, 2, 3]) list = showToast(list, toast(id));
    expect(list.filter((shown) => !shown.leaving).map((shown) => shown.id)).toEqual([3]);
    // The older ones are on their way out, drawn under the new one (earlier in the list).
    expect(list.map((shown) => [shown.id, shown.leaving])).toEqual([
      [1, 'replaced'],
      [2, 'replaced'],
      [3, null],
    ]);
  });

  it('keeps the first reason a toast left for', () => {
    const swiped = leaveToast(showToast([], toast(1)), 1, 'swiped');
    expect(liveToast(swiped)).toBeNull();
    expect(showToast(swiped, toast(2))[0]?.leaving).toBe('swiped');
    expect(leaveToast(swiped, 1, 'timeout')[0]?.leaving).toBe('swiped');
  });

  it('takes a toast off once its exit has played', () => {
    const list = showToast(showToast([], toast(1)), toast(2));
    expect(dropToast(list, 1).map((shown) => shown.id)).toEqual([2]);
    expect(dropToast(dropToast(list, 1), 2)).toEqual([]);
  });
});
