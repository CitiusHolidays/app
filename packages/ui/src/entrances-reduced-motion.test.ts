import { ReduceMotion } from 'react-native-reanimated';

import { CLOSE_UP, EASE_OUT, FADE_IN, MORPH, NOTICE_IN, NOTICE_OUT, ROW_OUT, SKELETON_OUT } from './entrances';

/**
 * Reanimated skips a layout animation under the system's Reduce Motion unless its builder says
 * `reduceMotion(ReduceMotion.Never)`. The builders here record each call so the presets can be
 * read back as they were built.
 */
jest.mock('react-native-reanimated', () => {
  const recorded = (calls: unknown[][] = []): unknown =>
    new Proxy({}, { get: (_target, key) => (key === 'calls' ? calls : (...args: unknown[]) => recorded([...calls, [key, ...args]])) });
  const named = (name: string) => recorded([[name]]);
  return {
    cubicBezier: (...points: number[]) => ({ cubicBezier: points }),
    Easing: { bezier: (...points: number[]) => ({ bezier: points }) },
    FadeIn: named('FadeIn'),
    FadeInDown: named('FadeInDown'),
    FadeInRight: named('FadeInRight'),
    FadeOut: named('FadeOut'),
    Keyframe: class {
      duration() {
        return this;
      }
    },
    LinearTransition: named('LinearTransition'),
    ReduceMotion: { Always: 'always', Never: 'never', System: 'system' },
  };
});

const callsOf = (preset: unknown) => (preset as { calls: unknown[][] }).calls;
/** What the preset does under Reduce Motion: plays (`never` skipped) or follows the system (skipped). */
const underReducedMotion = (preset: unknown) => callsOf(preset).find(([call]) => call === 'reduceMotion')?.[1] ?? ReduceMotion.System;

describe('reduced motion keeps the fades and drops the travel', () => {
  it.each([
    ['FADE_IN', FADE_IN],
    ['ROW_OUT', ROW_OUT],
    ['NOTICE_IN', NOTICE_IN],
    ['NOTICE_OUT', NOTICE_OUT],
    ['SKELETON_OUT', SKELETON_OUT],
  ])('%s is opacity only, so it still plays', (_name, preset) => {
    expect(callsOf(preset)[0]?.[0]).toMatch(/^Fade(In|Out)$/);
    expect(callsOf(preset).some(([call]) => call === 'withInitialValues')).toBe(false);
    expect(underReducedMotion(preset)).toBe(ReduceMotion.Never);
  });

  it.each([
    ['CLOSE_UP', CLOSE_UP],
    ['MORPH', MORPH],
  ])('%s moves rows or surfaces, so it is skipped: the layout jumps', (_name, preset) => {
    expect(underReducedMotion(preset)).toBe(ReduceMotion.System);
  });

  it('fades a deleted row out on the ease-out curve, over 120 ms (I9, CH9)', () => {
    expect(callsOf(ROW_OUT)).toContainEqual(['easing', EASE_OUT]);
    expect(callsOf(ROW_OUT)).toContainEqual(['duration', 120]);
  });
});
