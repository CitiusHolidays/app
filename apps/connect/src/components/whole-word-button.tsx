import { Button, type ButtonProps, space, ThemeProvider, useAppTheme } from '@citius/ui';
import { useWindowDimensions } from 'react-native';

/** The widest a letter of a button's label runs on average, in ems: "headcount" in Allo SemiBold is 0.567. */
const LETTER = 0.58;
/** A `Button`'s own side padding at large text, and its outline, on both sides. */
const BUTTON_EDGES = (space.sm + 1) * 2;

/**
 * The largest text size at which `label`'s longest word still fits one line of a button `width`
 * points wide. Past it the phone breaks inside the word ("Take headcoun / t").
 */
function wholeWordScale(label: string, width: number, fontSize: number) {
  const longest = Math.max(...label.split(/\s+/).map((word) => word.length));
  return (width - BUTTON_EDGES) / (longest * LETTER * fontSize);
}

/**
 * The kit's `Button` for a label with a long word: the words grow with the phone's text size until
 * the longest one fills the button, and stop there. `inset` is the room from the screen's edge to
 * the button, one side.
 */
export function WholeWordButton({ inset, ...button }: ButtonProps & { inset: number }) {
  const theme = useAppTheme();
  const { width } = useWindowDimensions();
  const { bodyStrong } = theme.type;
  const maxFontSizeMultiplier = Math.max(1, wholeWordScale(button.label, width - inset * 2, bodyStrong.fontSize));
  return (
    <ThemeProvider theme={{ ...theme, type: { ...theme.type, bodyStrong: { ...bodyStrong, maxFontSizeMultiplier } } }}>
      <Button {...button} />
    </ThemeProvider>
  );
}
