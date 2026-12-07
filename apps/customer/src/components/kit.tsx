import { RoundButton, space, TAB_BAR_CLEARANCE, useAppTheme } from '@citius/ui';
import type { ReactNode } from 'react';
import { Platform, ScrollView, type ScrollViewProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { openUrl } from '@/lib/open-url';
import { useRevealEndOnKeyboard } from '@/lib/use-reveal-end-on-keyboard';

/**
 * The customer app's own pieces: the scrolling screen (it keeps a form's last button above the
 * keyboard) and the Call button that opens the phone app. The shared kit (rows, fields, icons,
 * states, placeholders) lives in `@citius/ui`.
 */

/** A scrolling screen on the stone ground, opening with an optional `header`. */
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
  return (
    <ScrollView
      // iOS insets the scroll view by the keyboard itself, which is right inside sheets too.
      automaticallyAdjustKeyboardInsets={form}
      contentContainerStyle={{
        gap: space.lg + 4,
        paddingBottom: insets.bottom + (tabBar ? TAB_BAR_CLEARANCE : space.xxl) + keyboardInset,
        paddingHorizontal: theme.frame,
        // iOS tab screens let the system inset the content for the status bar ('automatic');
        // Android tab screens and header-less stack screens pad for it themselves.
        paddingTop: !tabBar && opens ? insets.top + space.lg : tabBar && Platform.OS !== 'ios' ? insets.top + space.md : space.sm,
      }}
      contentInsetAdjustmentBehavior={tabBar ? 'automatic' : 'never'}
      keyboardShouldPersistTaps="handled"
      style={{ backgroundColor: theme.color.ground }}
      {...(form ? reveal : null)}
      {...rest}
    >
      {header}
      {children}
    </ScrollView>
  );
}

/** A round call button with a phone glyph; it opens the phone app. */
export function CallButton({ label, phone }: { label: string; phone: string }) {
  return (
    <RoundButton
      accessibilityLabel={label}
      hitSlop={4}
      icon={{ ios: 'phone.fill', md: 'call' }}
      onPress={() => openUrl(`tel:${phone.replace(/[^\d+]/g, '')}`)}
      tint="primary"
    />
  );
}
