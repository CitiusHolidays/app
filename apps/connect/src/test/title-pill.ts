import { heightsOf, space, staffThemes } from '@citius/ui';
import { act, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import { type Box, layOut } from './lay-out';

interface Role {
  fontSize: number;
  lineHeight: number;
}
interface Look {
  paddingTop?: number;
  transform?: { translateY?: number }[];
}

/** Where a text's first baseline is drawn on iOS, at normal text size: its padding and its own shift count here. */
function drawnBaseline([, top]: Box, style: unknown, face: 'display' | 'sans', { fontSize, lineHeight }: Role) {
  const { ascent, descent } = heightsOf(face);
  const { paddingTop = 0, transform = [] } = (StyleSheet.flatten(style as never) ?? {}) as Look;
  const spare = lineHeight - (ascent + descent) * fontSize;
  return top + paddingTop + transform.reduce((sum, { translateY = 0 }) => sum + translateY, 0) + lineHeight - descent * fontSize - Math.max(0, spare / 2);
}

/**
 * How the pill stands beside a page's title on an iPhone at normal text size, laid out by the phone's
 * layout engine: how far its foot and its words' baseline are above the title's baseline, in points.
 */
export async function pillBeside(title: string, says: string, width: number) {
  const words = () => screen.getByText(title, { exact: true });
  const row = () => words().parent!.parent!;
  const placed = await layOut(row, { fontScale: 1, width: width - space.lg * 2 - 8 });
  const boxOf = (element: unknown) => placed.find((view) => view.element === element)!.box;
  const { display, label } = staffThemes.light.type;
  const line = drawnBaseline(boxOf(words()), words().props.style, 'display', display);
  const [x, top, , tall] = boxOf(screen.getByTestId('hero-fresh'));
  const [, , titleWide] = boxOf(words().parent!);
  const said = screen.getByText(says);
  const above = (at: number) => Math.round((line - at) * 10) / 10;
  return { beside: x >= titleWide, foot: above(top + tall), words: above(drawnBaseline(boxOf(said), said.props.style, 'sans', label)) };
}

/** The phone at normal text size and this wide, until `done`. */
export async function normalPhone(width: number) {
  const window = Dimensions.get('window');
  const set = (next: typeof window) => act(async () => Dimensions.set({ screen: next, window: next }));
  await set({ ...window, fontScale: 1, width });
  return () => set(window);
}
