import { EASE_OUT, Icon, motion, space, Text, useAppTheme } from '@citius/ui';
import { createContext, type ReactNode, use, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDockedClearance } from '@/lib/bottom-chrome';

const SHOWN_MS = 2800;
const ENTER = FadeInDown.duration(motion.shipped.toastIn).easing(EASE_OUT).withInitialValues({ transform: [{ translateY: 16 }] });
const EXIT = FadeOutDown.duration(motion.shipped.toastOut).easing(EASE_OUT);
/** Sits above the floating tab bar. */
const TAB_BAR_CLEARANCE = 92;

/**
 * A small picture of what happened, leading the toast (board pick 18): a grid of ticks for a count
 * ("Everyone's here", 14 of 14), or the steps of a send, stalled or under way.
 */
export type ToastGraphic =
  | { kind: 'ticks'; on: number; total: number }
  | { kind: 'steps'; stalled?: boolean; step: number; steps: number };

interface ToastExtra {
  /** A second, quieter line. */
  detail?: string;
  graphic?: ToastGraphic;
}

interface Toast extends ToastExtra {
  id: number;
  text: string;
  tone: 'done' | 'saved';
}

type ShowToast = (text: string, tone?: Toast['tone'], extra?: ToastExtra) => void;
const ToastContext = createContext<ShowToast>(() => undefined);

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

function Lead({ toast }: { toast: Toast }) {
  const theme = useAppTheme();
  if (toast.graphic?.kind === 'ticks') return <TickGrid on={toast.graphic.on} total={toast.graphic.total} />;
  if (toast.graphic?.kind === 'steps') return <Steps stalled={toast.graphic.stalled} step={toast.graphic.step} steps={toast.graphic.steps} />;
  const done = toast.tone === 'done';
  return (
    <View style={[styles.badge, { backgroundColor: done ? theme.color.successSoft : theme.color.inset }]}>
      <Icon
        color={done ? theme.color.success : theme.color.muted}
        ios={done ? 'checkmark' : 'iphone.and.arrow.forward'}
        md={done ? 'check' : 'save'}
        size={16}
      />
    </View>
  );
}

/**
 * One short confirmation at a time, low on the screen and above anything docked there: "Saved on
 * this phone" when work is queued offline, "Sent" when it went straight through. Each leads with a
 * small graphic of what happened (pick 18). Screen readers hear it once. It never blocks a tap.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const docked = useDockedClearance();
  const [toast, setToast] = useState<Toast | null>(null);
  const show = useMemo<ShowToast>(() => (text, tone = 'done', extra = {}) => setToast({ ...extra, id: Date.now(), text, tone }), []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <ToastContext value={show}>
      {children}
      <View pointerEvents="none" style={{ bottom: insets.bottom + TAB_BAR_CLEARANCE + docked, left: theme.frame, position: 'absolute', right: theme.frame }}>
        {toast ? (
          <Animated.View
            accessibilityLiveRegion="polite"
            accessibilityRole="alert"
            entering={ENTER}
            exiting={EXIT}
            key={toast.id}
            style={[
              styles.toast,
              {
                backgroundColor: theme.color.card,
                borderColor: theme.color.border,
                borderRadius: theme.radius.surface,
                boxShadow: `0 6px 20px ${theme.color.lift}`,
              },
            ]}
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
          </Animated.View>
        ) : null}
      </View>
    </ToastContext>
  );
}

export function useToast() {
  return use(ToastContext);
}

const styles = StyleSheet.create({
  badge: { alignItems: 'center', borderRadius: 16, height: 32, justifyContent: 'center', width: 32 },
  cell: { borderRadius: 2, height: 7, width: 7 },
  dot: { borderRadius: 5, borderWidth: 1.5, height: 10, width: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 2 },
  link: { height: 1.5, width: 8 },
  stepPair: { alignItems: 'center', flexDirection: 'row' },
  steps: { alignItems: 'center', flexDirection: 'row' },
  toast: {
    alignItems: 'center',
    alignSelf: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: space.md,
    maxWidth: 420,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  words: { flexShrink: 1, gap: 1 },
});
