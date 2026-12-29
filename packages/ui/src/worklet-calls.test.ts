import { join } from 'node:path';

import { workletMistakes } from './worklet-calls-for-tests';

/**
 * No plain function runs on the UI thread. Jest runs everything on one thread, where such a call
 * works; on a phone it crashes the app. A function called in a gesture, an animated style, a
 * reaction or an animation's end needs `'worklet';` as its first line, or goes through `scheduleOnRN`.
 */
const HELPERS = 'apps/customer/src/lib/planted-helpers.ts';
const PLANTED = 'apps/customer/src/lib/planted.ts';

const planted = {
  [HELPERS]: `
export function plainFar(y: number) { return y * 2; }
export function workletFar(y: number) { 'worklet'; return y * 2; }
export const inStyle = () => ({ opacity: 1 });
export function runs(then: () => void) { 'worklet'; then(); }
export function handsOver(then: () => void) { 'worklet'; scheduleOnRN(then); }
import { scheduleOnRN } from 'react-native-worklets';
`,
  [PLANTED]: `
import { haptic } from '@citius/ui';
import { selectionAsync } from 'expo-haptics';
import { router, useRouter } from 'expo-router';
import { usePanGesture } from 'react-native-gesture-handler';
import { type AnimatedRef, dispatchCommand, measure, scrollTo, setNativeProps, type SharedValue, useAnimatedReaction, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { handsOver, inStyle, plainFar as renamed, runs, workletFar } from './planted-helpers';

function plainNear(y: number) { return y + 1; }
const workletNear = (y: number) => { 'worklet'; return y + 1; };
const pick = { plain: plainNear, worklet: workletNear };
type Part = { get: () => number };

export function useWrong(onEnd: () => void, open: boolean) {
  const back = useRouter();
  const y = useSharedValue(0);
  usePanGesture({ onUpdate: (event) => { y.set(plainNear(event.y)); } }); // wrong: near
  usePanGesture({ onUpdate: (event) => { y.set(renamed(event.y)); } }); // wrong: imported
  usePanGesture({ onDeactivate: () => { onEnd(); } }); // wrong: prop
  usePanGesture({ onDeactivate: onEnd }); // wrong: prop as handler
  useAnimatedStyle(inStyle); // wrong: imported style
  useAnimatedStyle(() => ({ opacity: [1, 2].map(plainNear)[0] })); // wrong: in map
  useAnimatedStyle(() => ({ opacity: pick.plain(y.get()) })); // wrong: in object
  useAnimatedReaction(() => y.get(), () => { void selectionAsync(); }); // wrong: library
  useAnimatedReaction(() => y.get(), () => { runs(onEnd); }); // wrong: run by a worklet
  y.set(withTiming(1, {}, renamed as () => void)); // wrong: animation end
  useAnimatedReaction(() => y.get(), () => { scheduleOnRN(() => haptic('selection')); }); // wrong: made there
  usePanGesture({ onDeactivate: () => { router.back(); } }); // wrong: router
  usePanGesture({ onDeactivate: () => { back.push('/'); } }); // wrong: router from its hook
  usePanGesture({ onUpdate: open ? renamed as () => void : undefined }); // wrong: chosen
  usePanGesture({ onDeactivate: undefined ?? onEnd }); // wrong: fallen back to
}

export function useRight(onEnd: () => void, part: Part, value: SharedValue<number>, list: AnimatedRef<never>) {
  usePanGesture({
    onDeactivate: () => { scheduleOnRN(onEnd); handsOver(onEnd); runs(() => { value.set(0); }); },
    onUpdate: (event) => {
      const local = (y: number) => y - 1;
      value.set(withTiming(local(workletNear(workletFar(event.y))), {}, (done) => { if (done) scheduleOnRN(haptic, 'selection'); }));
    },
  });
  useAnimatedStyle(() => ({ opacity: Math.max(part.get(), pick.worklet(value.get())) }));
  useAnimatedReaction(() => measure(list)?.height ?? 0, (height) => {
    scrollTo(list, 0, height, false);
    dispatchCommand(list, 'flash');
    setNativeProps(list, {});
  });
  usePanGesture({ onUpdate: part ? workletFar as () => void : undefined });
  return [plainNear(1), renamed(1)].map(plainNear);
}
`,
};

describe('worklet calls', () => {
  const found = workletMistakes(join(__dirname, '../../..'), ['apps/customer', 'apps/connect'], 'packages/ui/src', planted);
  const inPlanted = (mistake: string) => mistake.startsWith(PLANTED) || mistake.startsWith(HELPERS);

  it('catches each planted mistake, in the same file or imported, and nothing beside them', () => {
    const wrong = planted[PLANTED]!.split('\n').flatMap((line, index) => (line.includes('// wrong') ? [`${PLANTED}:${index + 1}`] : []));
    expect(wrong).toHaveLength(15);
    const lines = new Set(found.mistakes.filter(inPlanted).map((mistake) => mistake.split(' ')[0]!));
    expect([...lines].sort()).toEqual(wrong.sort());
  });

  it('finds none in either app or the shared kit', () => {
    // Well under what each has, so a folder the check no longer reads fails here.
    expect(found.worklets['apps/customer']).toBeGreaterThan(70);
    expect(found.worklets['apps/connect']).toBeGreaterThan(30);
    expect(found.worklets['packages/ui/src']).toBeGreaterThan(8);
    expect(found.mistakes.filter((mistake) => !inPlanted(mistake))).toEqual([]);
  });
});
