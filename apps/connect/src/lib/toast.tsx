import { EASE_OUT, Icon, type IconNames, motion, PressableScale, space, TAB_BAR_CLEARANCE, Text, useAppTheme, useReducedMotion } from '@citius/ui';
import { createContext, type ReactNode, use, useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import { useKeyboardContext } from 'react-native-keyboard-controller';
import Animated, { cancelAnimation, ReduceMotion, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';

import { useDockedClearance } from '@/lib/bottom-chrome';

import { dragFromPosition, dragPosition, shouldDismiss } from './dismiss-pan';
import {
  dropToast,
  expireAfter,
  keyboardLift,
  leaveToast,
  liveToast,
  type ShownToast,
  showToast,
  shownFor,
  startToastTimer,
  type Toast,
  type ToastExit,
  type ToastExtra,
  type ToastTimer,
} from './toast-model';

export type { ToastAction, ToastGraphic } from './toast-model';

/** A slow drag down past this many points dismisses the toast; a flick down does at any distance (G5). */
const SWIPE_DISTANCE = 40;
/** Until the toast has measured itself: about one line with its graphic. */
const TOAST_HEIGHT = 64;
/** Reduced motion keeps the fades, which explain the change; the travel goes. */
const FADE_REDUCED = { duration: motion.quick, easing: EASE_OUT, reduceMotion: ReduceMotion.Never };

/**
 * Shows a toast. Returns a way to send that toast off now, as if its time had run out: its
 * `onExpire` runs (what it offered to undo is kept). Once it has left any other way, it does nothing.
 */
type ShowToast = (text: string, tone?: Toast['tone'], extra?: ToastExtra) => () => void;
const NO_TOAST = () => () => undefined;
const ToastContext = createContext<ShowToast>(NO_TOAST);
/** How far up from the bottom of the screen the showing toast reaches, with a gap; 0 with none. */
const ToastRoomContext = createContext(0);
const ToastCoverContext = createContext(0);

/** At most 32 cells; a bigger count is drawn to scale. */
const GRID_CELLS = 32;

function TickGrid({ on, total }: { on: number; total: number }) {
  const theme = useAppTheme();
  const cells = Math.min(total, GRID_CELLS);
  const lit = total > GRID_CELLS ? Math.round((on / total) * GRID_CELLS) : on;
  const columns = cells <= 8 ? cells : Math.ceil(cells / Math.ceil(cells / 8));
  return (
    <View style={[styles.grid, { width: columns * 9 - 2 }]}>
      {Array.from({ length: cells }, (_, index) => (
        <View key={index} style={[styles.cell, { backgroundColor: index < lit ? theme.color.success : theme.color.tickOff }]} />
      ))}
    </View>
  );
}

function Steps({ stalled, step, steps }: { stalled?: boolean; step: number; steps: number }) {
  const theme = useAppTheme();
  return (
    <View style={styles.steps}>
      {Array.from({ length: steps }, (_, index) => {
        const done = index < step;
        const current = index === step;
        return (
          <View key={index} style={styles.stepPair}>
            {index > 0 ? (
              <View style={[styles.link, { backgroundColor: done || current ? (stalled && current ? theme.color.pending : theme.color.success) : theme.color.tickOff }]} />
            ) : null}
            <View
              style={[
                styles.dot,
                done
                  ? { backgroundColor: theme.color.success, borderColor: theme.color.success }
                  : { borderColor: current ? (stalled ? theme.color.warning : theme.color.accent) : theme.color.pending, borderStyle: current && !stalled ? 'solid' : 'dashed' },
              ]}
            />
          </View>
        );
      })}
    </View>
  );
}

const TONE_ICONS: Record<Toast['tone'], IconNames> = {
  done: { ios: 'checkmark', md: 'check' },
  removed: { ios: 'trash', md: 'delete' },
  saved: { ios: 'iphone.and.arrow.forward', md: 'save' },
};

function Lead({ toast }: { toast: Toast }) {
  const theme = useAppTheme();
  if (toast.graphic?.kind === 'ticks') return <TickGrid on={toast.graphic.on} total={toast.graphic.total} />;
  if (toast.graphic?.kind === 'steps') return <Steps stalled={toast.graphic.stalled} step={toast.graphic.step} steps={toast.graphic.steps} />;
  const done = toast.tone === 'done';
  const icon = TONE_ICONS[toast.tone];
  return (
    <View style={[styles.badge, { backgroundColor: done ? theme.color.successSoft : theme.color.inset }]}>
      <Icon color={done ? theme.color.success : theme.color.muted} ios={icon.ios} md={icon.md} size={16} />
    </View>
  );
}

/**
 * One toast, from its arrival to its exit. Its motion is all shared values on the UI thread, never
 * a layout animation, so a finger can catch it at any point, even mid-entrance, and every exit
 * starts from where the eye last saw it:
 * - in: it rises 16 pt as it fades in, 250 ms ease-out (I14);
 * - out when its time is up or its action (Undo) is pressed: down 8 pt as it fades, 200 ms (CH9);
 *   when a newer toast replaces it, the same in 150 ms, while the new one rises (EM2);
 * - swiped: it tracks the finger 1:1 downward and rubber-bands upward. Let go past 40 pt, or flick
 *   down faster than 800 pt/s, and it leaves with `spring.sheet` carrying the finger's speed;
 *   otherwise it springs back (`spring.snapBack`) from that speed (G5).
 * Reduced motion: fades in and out over 150 ms with no travel; the tracking stays, and a swipe
 * let go fades it out where it is.
 */
function ToastCard({
  below,
  onGone,
  onLeave,
  onMeasure,
  onPause,
  onResume,
  toast,
}: {
  /** Points from the toast's foot to the bottom of the screen: how far a swipe has to send it. */
  below: number;
  onGone: (id: number) => void;
  onMeasure: (id: number, height: number) => void;
  onLeave: (id: number, exit: ToastExit) => boolean;
  onPause: () => void;
  onResume: () => void;
  toast: ShownToast;
}) {
  const theme = useAppTheme();
  const reduced = useReducedMotion();
  const { id, leaving } = toast;
  const y = useSharedValue<number>(reduced ? 0 : motion.distance.toast);
  const opacity = useSharedValue(0);
  const size = useSharedValue(TOAST_HEIGHT);
  const start = useSharedValue(0);
  const active = useSharedValue(false);
  const swiped = useSharedValue(false);

  // Arrives on mount: the first frame already sits low and clear (the values above), so no flash.
  useEffect(() => {
    scheduleOnUI(() => {
      'worklet';
      if (reduced) {
        opacity.set(withTiming(1, FADE_REDUCED));
        return;
      }
      const timing = { duration: motion.toastIn, easing: EASE_OUT };
      opacity.set(withTiming(1, timing));
      y.set(withTiming(0, timing));
    });
  }, [opacity, reduced, y]);

  // Leaves for any reason but a swipe (the gesture plays that one), from wherever it is now.
  useEffect(() => {
    if (!leaving || leaving === 'swiped') return;
    const duration = leaving === 'replaced' ? motion.exit : motion.toastOut;
    scheduleOnUI(() => {
      'worklet';
      const done = () => {
        'worklet';
        scheduleOnRN(onGone, id);
      };
      if (reduced) {
        opacity.set(withTiming(0, FADE_REDUCED, done));
        return;
      }
      const timing = { duration, easing: EASE_OUT };
      y.set(withTiming(y.get() + motion.distance.base, timing));
      opacity.set(withTiming(0, timing, done));
    });
  }, [id, leaving, onGone, opacity, reduced, y]);

  const gesture = usePanGesture({
    activeOffsetY: [-8, 8],
    enabled: !leaving,
    failOffsetX: [-24, 24],
    onActivate: () => {
      'worklet';
      active.set(true);
    },
    // Touch-down catches the toast where it is (even mid-entrance) and stops its time.
    onBegin: () => {
      'worklet';
      if (swiped.get()) return;
      cancelAnimation(y);
      start.set(dragFromPosition(y.get(), size.get()));
      scheduleOnRN(onPause);
    },
    onDeactivate: (event) => {
      'worklet';
      if (!shouldDismiss({ distance: SWIPE_DISTANCE, position: y.get(), velocity: event.velocityY })) {
        y.set(withSpring(0, { ...(reduced ? motion.spring.settle : motion.spring.snapBack), velocity: event.velocityY }));
        return;
      }
      swiped.set(true);
      scheduleOnRN(onLeave, id, 'swiped');
      const done = () => {
        'worklet';
        scheduleOnRN(onGone, id);
      };
      if (reduced) {
        opacity.set(withTiming(0, FADE_REDUCED, done));
        return;
      }
      y.set(withSpring(size.get() + below, { ...motion.spring.sheet, velocity: event.velocityY }, done));
    },
    onFinalize: () => {
      'worklet';
      // A touch that never became a swipe let go of a toast it had caught: send it home.
      if (!active.get() && !swiped.get() && y.get() !== 0) y.set(withSpring(0, motion.spring.settle));
      active.set(false);
      if (!swiped.get()) scheduleOnRN(onResume);
    },
    onUpdate: (event) => {
      'worklet';
      y.set(dragPosition(start.get() + event.translationY, size.get()));
    },
    testID: `toast-${id}-pan`,
  });

  const look = useAnimatedStyle(() => ({ opacity: opacity.get(), transform: [{ translateY: y.get() }] }));
  const measure = (event: LayoutChangeEvent) => {
    size.set(event.nativeEvent.layout.height);
    onMeasure(id, event.nativeEvent.layout.height);
  };
  const act = () => {
    if (leaving) return;
    // Its time may have run out, or a swipe sent it off, in the frame before it was drawn leaving:
    // then the step it offered to undo is already on its way, and Undo must not pretend otherwise.
    if (onLeave(id, 'acted')) toast.action?.onPress();
  };

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        accessibilityElementsHidden={Boolean(leaving)}
        accessibilityLiveRegion={leaving ? 'none' : 'polite'}
        accessibilityRole={leaving ? undefined : 'alert'}
        importantForAccessibility={leaving ? 'no-hide-descendants' : 'auto'}
        onLayout={measure}
        pointerEvents={leaving ? 'none' : 'auto'}
        style={[
          styles.toast,
          // A toast on its way out keeps its place while the next one takes the slot.
          leaving ? styles.leaving : null,
          {
            backgroundColor: theme.color.card,
            borderColor: theme.color.border,
            borderRadius: theme.radius.surface,
            boxShadow: `0 6px 20px ${theme.color.lift}`,
          },
          look,
        ]}
        testID={`toast-${id}`}
      >
        <Lead toast={toast} />
        <View style={styles.words}>
          <Text variant="bodyStrong">{toast.text}</Text>
          {toast.detail ? (
            <Text tabular tone="muted" variant="secondary">
              {toast.detail}
            </Text>
          ) : null}
        </View>
        {toast.action ? (
          <PressableScale accessibilityLabel={toast.action.label} accessibilityRole="button" hitSlop={8} onPress={act} style={[styles.action, { minHeight: theme.minTarget }]}>
            <Text style={{ color: theme.color.accent }} variant="bodyStrong">
              {toast.action.label}
            </Text>
          </PressableScale>
        ) : null}
      </Animated.View>
    </GestureDetector>
  );
}

/** Whether a screen reader is running: a toast with an action then stays until it is used or dismissed. */
function useScreenReader() {
  const [running, setRunning] = useState(false);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isScreenReaderEnabled().then((on) => {
      if (live) setRunning(on);
    });
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', setRunning);
    return () => {
      live = false;
      subscription.remove();
    };
  }, []);
  return running;
}

/**
 * One short confirmation at a time, low on the screen and above anything docked there: "Saved on
 * this phone" when work is queued offline, "Sent" when it went straight through. Each leads with a
 * small graphic of what happened (pick 18), and may carry one action (Undo). Screen readers hear
 * it once.
 *
 * It shows for 4 s, or 5 s with an action, and the time stops while a finger is on it. A new toast
 * replaces the one showing at once (nothing queues). It can be swiped down to dismiss. With a
 * screen reader running, a toast with an action stays until it is used, swiped or replaced, so
 * there is time to reach the button. With the keyboard up, it rides above the keyboard.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const docked = useDockedClearance();
  const reading = useScreenReader();
  const [toasts, setToasts] = useState<ShownToast[]>([]);
  const nextId = useRef(0);
  const timer = useRef<ToastTimer | null>(null);
  /** Each toast on screen that has not left yet, with what to run if it leaves unused. */
  const expiries = useRef(new Map<number, (() => void) | undefined>());
  /** Toasts on their way out whose `onExpire` waits for the exit to play, with its timer. */
  const deferred = useRef(new Map<number, { expire: () => void; timer: ReturnType<typeof setTimeout> }>());

  /** Runs now what toast `id` left to run once its exit had played. */
  const flush = useCallback((id: number) => {
    const waiting = deferred.current.get(id);
    if (!waiting) return;
    deferred.current.delete(id);
    clearTimeout(waiting.timer);
    waiting.expire();
  }, []);
  /**
   * Toast `id` is leaving for `exit`: unless its action was the way out, its `onExpire` runs, once:
   * at once (`now`, or a replaced toast), else after its exit (`expireAfter`). Says whether this
   * call decided how it left; false when it had already left another way.
   */
  const settle = useCallback(
    (id: number, exit: ToastExit, now = false) => {
      if (!expiries.current.has(id)) {
        // Already on its way out with its step still waiting for the exit: a screen that needs the
        // step done now (the next mark belongs to the new stop) gets it now.
        if (now) flush(id);
        return false;
      }
      const expire = expiries.current.get(id);
      expiries.current.delete(id);
      if (exit === 'acted' || !expire) return true;
      const wait = now ? 0 : expireAfter(exit);
      if (wait === 0) {
        expire();
        return true;
      }
      deferred.current.set(id, { expire, timer: setTimeout(() => flush(id), wait) });
      return true;
    },
    [flush]
  );
  const leave = useCallback(
    (id: number, exit: ToastExit, now = false) => {
      const decided = settle(id, exit, now);
      setToasts((list) => leaveToast(list, id, exit));
      return decided;
    },
    [settle]
  );
  const show = useCallback<ShowToast>(
    (text, tone = 'done', extra = {}) => {
      nextId.current += 1;
      const id = nextId.current;
      // The one showing is replaced, and one still playing its exit is done: whatever they offered
      // to undo is kept now, before the new toast's step.
      for (const shown of [...expiries.current.keys()]) settle(shown, 'replaced');
      for (const exiting of [...deferred.current.keys()]) flush(exiting);
      expiries.current.set(id, extra.onExpire);
      setToasts((list) => showToast(list, { ...extra, id, text, tone }));
      return () => leave(id, 'timeout', true);
    },
    [flush, leave, settle]
  );
  // A step whose toast was already leaving is settled; it still happens if the layer goes first.
  useEffect(() => {
    const waiting = deferred.current;
    return () => {
      for (const id of [...waiting.keys()]) flush(id);
    };
  }, [flush]);
  const gone = useCallback((id: number) => setToasts((list) => dropToast(list, id)), []);
  const [measured, setMeasured] = useState<{ height: number; id: number } | null>(null);
  const measure = useCallback(
    (id: number, height: number) => setMeasured((last) => (last?.id === id && last.height === height ? last : { height, id })),
    []
  );
  const pause = useCallback(() => timer.current?.pause(), []);
  const resume = useCallback(() => timer.current?.resume(), []);

  const live = liveToast(toasts);
  const stays = live !== null && reading && live.action !== undefined;
  useEffect(() => {
    if (!live || stays) return;
    const running = startToastTimer(shownFor(live), () => leave(live.id, 'timeout'));
    timer.current = running;
    return () => {
      running.cancel();
      timer.current = null;
    };
  }, [leave, live, stays]);

  const bottom = insets.bottom + TAB_BAR_CLEARANCE + docked;
  // With the keyboard up, the toast rises with it, frame by frame, so it is never drawn under the
  // keyboard: an Undo there could not be reached while its time ran out. Read from the context, not
  // `useReanimatedKeyboardAnimation`, which would also switch Android to adjustResize for every screen.
  const keyboard = useKeyboardContext().reanimated;
  const clearOfKeyboard = useAnimatedStyle(() => ({ transform: [{ translateY: -keyboardLift(keyboard.height.get(), bottom) }] }));
  // Scrolling screens keep this much room below their content while the toast shows, so whatever
  // it covers (the row that rose into a deleted one's place) can be scrolled clear of it.
  const cover = live ? (measured?.id === live.id ? measured.height : TOAST_HEIGHT) + space.md : 0;
  const room = live ? bottom + cover : 0;
  return (
    <ToastContext value={show}>
      <ToastRoomContext value={room}>
        <ToastCoverContext value={cover}>{children}</ToastCoverContext>
      </ToastRoomContext>
      {toasts.length > 0 ? (
        <Animated.View pointerEvents="box-none" style={[styles.layer, { bottom, left: theme.frame, right: theme.frame }, clearOfKeyboard]} testID="toast-layer">
          <GestureHandlerRootView pointerEvents="box-none" style={styles.stack}>
            {toasts.map((toast) => (
              <ToastCard below={bottom} key={toast.id} onGone={gone} onLeave={leave} onMeasure={measure} onPause={pause} onResume={resume} toast={toast} />
            ))}
          </GestureHandlerRootView>
        </Animated.View>
      ) : null}
    </ToastContext>
  );
}

export function useToast() {
  return use(ToastContext);
}

/** Points from the bottom of the screen that the showing toast covers, with a gap; 0 with none. */
export function useToastRoom() {
  return use(ToastRoomContext);
}

/** The showing toast's own height, with the gap above it; 0 with none. */
export function useToastCover() {
  return use(ToastCoverContext);
}

const styles = StyleSheet.create({
  action: { alignItems: 'center', justifyContent: 'center', marginRight: -space.sm, paddingHorizontal: space.sm },
  badge: { alignItems: 'center', borderRadius: 16, height: 32, justifyContent: 'center', width: 32 },
  cell: { borderRadius: 2, height: 7, width: 7 },
  dot: { borderRadius: 5, borderWidth: 1.5, height: 10, width: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 2 },
  layer: { position: 'absolute' },
  leaving: { bottom: 0, position: 'absolute' },
  /**
   * The toasts' own root under the layer: as tall as what it holds, so a leaving toast keeps its
   * place, and as wide as the layer up to 420 pt (a tablet), centred.
   */
  stack: { alignSelf: 'center', maxWidth: 420, width: '100%' },
  link: { height: 1.5, width: 8 },
  stepPair: { alignItems: 'center', flexDirection: 'row' },
  steps: { alignItems: 'center', flexDirection: 'row' },
  toast: {
    alignItems: 'center',
    alignSelf: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: space.md,
    // A share of the stack, never a fixed width: with a fixed maxWidth wider than the stack, a
    // toast whose words run long is laid out at that width and spills past the screen's edges.
    maxWidth: '100%',
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  words: { flexShrink: 1, gap: 1 },
});
