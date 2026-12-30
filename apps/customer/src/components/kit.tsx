import { RoundButton, space, TAB_BAR_CLEARANCE, useAppTheme } from '@citius/ui';
import type { ReactNode } from 'react';
import { Platform, ScrollView, type ScrollViewProps, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { StatusBarBackdrop, useScrollY } from '@/components/journeys/top-backdrop';
import { dialled } from '@/features/travel/phone-number';
import { statusVeilRange, tabScrollRest, veilIn } from '@/components/status-veil';
import { openUrl } from '@/lib/open-url';
import { useRevealEndOnKeyboard } from '@/lib/use-reveal-end-on-keyboard';

/**
 * The customer app's own pieces: the scrolling screen (it keeps a form's last button above the
 * keyboard) and the Call button that opens the phone app. The shared kit (rows, fields, icons,
 * states, placeholders) lives in `@citius/ui`.
 */

/**
 * A scrolling screen on the page's paper, opening with an optional `header`. A tab screen has no
 * header bar, so its content scrolls up under the clock: the ground's veil comes in behind the
 * status bar as the first piece reaches it.
 */
export function Screen({
  children,
  form = false,
  header,
  tabBar = true,
  ...rest
}: ScrollViewProps & {
  children: ReactNode;
  /** A screen with a text field: it stays above the keyboard, with its last button in sight. */
  form?: boolean;
  header?: ReactNode;
  /** False for stack screens without the tab bar underneath. */
  tabBar?: boolean;
}) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const opens = Boolean(header);
  const { keyboardInset, props: reveal } = useRevealEndOnKeyboard({ active: form, pad: Platform.OS === 'android' });
  const props: ScrollViewProps = {
    // iOS insets the scroll view by the keyboard itself, which is right inside sheets too.
    automaticallyAdjustKeyboardInsets: form,
    contentContainerStyle: {
      gap: space.lg + 4,
      paddingBottom: insets.bottom + (tabBar ? TAB_BAR_CLEARANCE : space.xxl) + keyboardInset,
      paddingHorizontal: theme.frame,
      // iOS tab screens let the system inset the content for the status bar ('automatic');
      // Android tab screens and header-less stack screens pad for it themselves.
      paddingTop: !tabBar && opens ? insets.top + space.lg : tabBar && Platform.OS !== 'ios' ? insets.top + space.md : space.sm,
    },
    contentInsetAdjustmentBehavior: tabBar ? 'automatic' : 'never',
    keyboardShouldPersistTaps: 'handled',
    style: { backgroundColor: theme.color.paper },
  };
  if (tabBar) {
    return (
      <TabScroll {...props} {...rest}>
        {header}
        {children}
      </TabScroll>
    );
  }
  return (
    <ScrollView {...props} {...(form ? reveal : null)} {...rest}>
      {header}
      {children}
    </ScrollView>
  );
}

/** A tab screen's scroll with the ground's veil behind the status bar (see `status-veil.ts`). */
function TabScroll({ children, ...props }: ScrollViewProps & { children: ReactNode }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { onScroll, scrollY } = useScrollY();
  const { gap, rest } = tabScrollRest(Platform.OS, insets.top, space.sm, space.md);
  return (
    <View style={{ backgroundColor: theme.color.paper, flex: 1 }}>
      <Animated.ScrollView {...props} onScroll={onScroll} scrollEventThrottle={16}>
        {children}
      </Animated.ScrollView>
      <StatusBarBackdrop scrollY={scrollY} stops={veilIn(statusVeilRange(gap, rest))} />
    </View>
  );
}

/** A round call button with a phone glyph; it opens the phone app. Nothing at all for a number that cannot be dialled as written (`dialled`): show the number beside it. */
export function CallButton({ label, phone }: { label: string; phone: string }) {
  const number = dialled(phone);
  if (!number) return null;
  return (
    <RoundButton
      accessibilityLabel={label}
      hitSlop={4}
      icon={{ ios: 'phone', md: 'call' }}
      onPress={() => openUrl(`tel:${number}`)}
      tint="link"
    />
  );
}
