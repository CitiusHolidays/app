import { space, Text, type TextProps, useAppTheme, useLargeText, wholeWordScale } from '@citius/ui';
import { useWindowDimensions } from 'react-native';

/** The width a card on the page has for its words, less what stands beside them (`taken`). */
export function useCardRoom(taken = 0) {
  const theme = useAppTheme();
  return useWindowDimensions().width - theme.frame * 2 - space.lg * 2 - taken;
}

/**
 * Text that never breaks inside a word ("Passpo / rt"): at a large text size it stops growing where its longest word
 * just fills the card. `taken` is the room something beside it has.
 */
export function WholeText({ children, taken, variant = 'body', ...rest }: Omit<TextProps, 'children' | 'maxFontSizeMultiplier'> & { children: string; taken?: number }) {
  const theme = useAppTheme();
  const large = useLargeText();
  const room = useCardRoom(taken);
  const cap = large ? { maxFontSizeMultiplier: wholeWordScale(children, room, theme.type[variant].fontSize) } : null;
  return (
    <Text variant={variant} {...rest} {...cap}>
      {children}
    </Text>
  );
}
