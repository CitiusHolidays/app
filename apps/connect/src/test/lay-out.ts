import { faces } from '@citius/ui';
import { act, fireEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

/**
 * Where a drawn part of a screen stands on the phone: laid out by Yoga, React Native's own layout
 * engine, with its real styles and the fonts' real widths (`layout.mjs`, the same as Citius').
 */

const { execFileSync } = jest.requireActual<{ execFileSync: (file: string, args: string[], options: object) => string }>('node:child_process');
// Jest runs from the app's folder.
const APP = process.cwd();
const FONTS = Object.fromEntries(Object.values(faces).flatMap((face) => (/\/fonts\/(allo|halant)\//.test(face.file) ? [[face.postScriptName, `${APP}/../../${face.file}`]] : [])));

type Element = Parameters<typeof fireEvent>[0];
export type Box = readonly [x: number, y: number, width: number, height: number];
export interface Placed {
  box: Box;
  element: Element;
  parent: Placed | null;
}

const isElement = (child: unknown): child is Element => typeof child === 'object' && child !== null;
const wordsOf = (element: Element): string => element.children.map((child) => (isElement(child) ? wordsOf(child) : child)).join('');

/** What is laid out stands in a screen: Yoga works out a share of a height only inside a parent that has one. */
const SCREEN = { height: 874 };

function measure(root: Element, phone: { fontScale: number; width: number }): Placed[] {
  const placed: Placed[] = [];
  const describe = (element: Element, parent: Placed | null): object => {
    const id = placed.length;
    const here: Placed = { box: [0, 0, 0, 0], element, parent };
    placed.push(here);
    const style = { ...(StyleSheet.flatten(element.props.style) as object) };
    // Jest's scroll view leaves out the styles the phone's own gives it and its content.
    const sideways = element.type === 'RCTScrollView' ? element.props.horizontal : parent?.element.type === 'RCTScrollView' && parent.element.props.horizontal;
    if (sideways) Object.assign(style, { flexDirection: 'row' });
    if (element.type === 'RCTScrollView') Object.assign(style, { overflow: 'scroll' });
    if (element.type === 'Text') return { id, lines: element.props.numberOfLines, maxScale: element.props.maxFontSizeMultiplier, style, text: wordsOf(element) };
    return { children: element.children.filter(isElement).map((child) => describe(child, here)), id, style };
  };
  const input = JSON.stringify({ fonts: FONTS, trees: [{ ...phone, root: { children: [describe(root, null)], id: 'screen', style: SCREEN } }] });
  const [boxes] = JSON.parse(execFileSync(process.execPath, [`${APP}/src/test/layout.mjs`], { encoding: 'utf8', input, maxBuffer: 1e9 })) as [Record<string, Box>];
  placed.forEach((view, id) => {
    view.box = boxes[id]!;
  });
  return placed;
}

/** Lays `find()` out and tells each view its box, as the phone does, until nothing changes any more. */
export async function layOut(find: () => Element, phone: { fontScale: number; width: number }): Promise<Placed[]> {
  let last = '';
  for (let round = 0; round < 6; round += 1) {
    const placed = measure(find(), phone);
    const now = JSON.stringify(placed.map(({ box }) => box));
    if (now === last) return placed;
    last = now;
    await act(async () => undefined);
    for (const { box: [x, y, width, height], element, parent } of placed) {
      if (typeof element.props.onLayout !== 'function') continue;
      const [left, top] = parent?.box ?? [0, 0];
      await fireEvent(element, 'layout', { nativeEvent: { layout: { height, width, x: x - left, y: y - top } } });
    }
  }
  throw new Error('The layout never settled');
}
