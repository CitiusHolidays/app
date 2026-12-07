import { act, render, screen } from '@testing-library/react-native';
import { Profiler } from 'react';
import { AppState, type AppStateStatus, Text } from 'react-native';

import { createClock, useClock } from './clock';

const MINUTE = 60_000;
/** 10:00:42.500 UTC: 17.5 s before the next minute. */
const START = Date.UTC(2026, 10, 7, 10, 0, 42, 500);

let foregroundHandlers: ((state: AppStateStatus) => void)[] = [];
const removeForeground = jest.fn();

beforeEach(() => {
  jest.useFakeTimers({ now: START });
  foregroundHandlers = [];
  removeForeground.mockClear();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
    foregroundHandlers.push(handler as (state: AppStateStatus) => void);
    return { remove: removeForeground };
  });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('shared clock', () => {
  it('runs one timer and one foreground listener however many components subscribe', () => {
    const clock = createClock(MINUTE);
    const listeners = [jest.fn(), jest.fn(), jest.fn()];
    for (const listener of listeners) clock.subscribe(listener);
    expect(jest.getTimerCount()).toBe(1);
    expect(foregroundHandlers).toHaveLength(1);

    jest.advanceTimersByTime(MINUTE);
    for (const listener of listeners) expect(listener).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(1);
  });

  it('ticks on the wall-clock minute, not a minute after the first subscriber', () => {
    const clock = createClock(MINUTE);
    const listener = jest.fn();
    clock.subscribe(listener);

    jest.advanceTimersByTime(17_499);
    expect(listener).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(clock.getSnapshot()).toBe(Date.UTC(2026, 10, 7, 10, 1, 0, 0));

    jest.advanceTimersByTime(MINUTE);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(clock.getSnapshot()).toBe(Date.UTC(2026, 10, 7, 10, 2, 0, 0));
  });

  it('stops its timer and foreground listener when the last subscriber leaves', () => {
    const clock = createClock(MINUTE);
    const listener = jest.fn();
    const leaveFirst = clock.subscribe(listener);
    const leaveSecond = clock.subscribe(jest.fn());

    leaveFirst();
    expect(jest.getTimerCount()).toBe(1);
    leaveSecond();
    expect(jest.getTimerCount()).toBe(0);
    expect(removeForeground).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(10 * MINUTE);
    expect(listener).not.toHaveBeenCalled();
  });

  it('catches up as soon as the app is back in the foreground, where timers did not run', () => {
    const clock = createClock(MINUTE);
    const listener = jest.fn();
    clock.subscribe(listener);

    // In the background for 25 minutes: the phone moved the clock on without firing the timer.
    jest.setSystemTime(START + 25 * MINUTE);
    foregroundHandlers[0]?.('background');
    expect(listener).not.toHaveBeenCalled();
    foregroundHandlers[0]?.('active');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(clock.getSnapshot()).toBe(START + 25 * MINUTE);

    // The next tick is on the next minute boundary from there.
    jest.advanceTimersByTime(17_499);
    expect(listener).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('reads the time now while nothing is subscribed, so a test or a fresh screen sees the current time', async () => {
    const clock = createClock(MINUTE);
    expect(clock.getSnapshot()).toBe(START);
    jest.setSystemTime(START + 5 * MINUTE);
    // A read is held for the rest of the task, so one render sees one time.
    expect(clock.getSnapshot()).toBe(START);
    await Promise.resolve();
    expect(clock.getSnapshot()).toBe(START + 5 * MINUTE);
  });
});

describe('useClock', () => {
  it('re-renders a reader only when what it selects changes', async () => {
    const onRender = jest.fn();
    function Hour() {
      const hour = useClock('minute', (now) => new Date(now).getUTCHours());
      return <Text>{`hour:${hour}`}</Text>;
    }
    await render(
      <Profiler id="hour" onRender={onRender}>
        <Hour />
      </Profiler>
    );
    expect(screen.getByText('hour:10')).toBeOnTheScreen();
    expect(onRender).toHaveBeenCalledTimes(1);

    // 59 minute ticks within the hour (10:01 to 10:59): none changes the hour.
    await act(async () => {
      jest.advanceTimersByTime(17_500 + 58 * MINUTE);
    });
    expect(onRender).toHaveBeenCalledTimes(1);

    await act(async () => {
      jest.advanceTimersByTime(MINUTE);
    });
    expect(screen.getByText('hour:11')).toBeOnTheScreen();
    expect(onRender).toHaveBeenCalledTimes(2);
  });
});
