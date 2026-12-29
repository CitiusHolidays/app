import { faces } from '@citius/ui';
import { StyleSheet, type ViewStyle } from 'react-native';

/**
 * Fingers on a drawn screen, by the phone's own rules: every view is laid out by Yoga with its real
 * styles and the fonts' real widths (`layout.mjs`), the touch goes to the view React Native's hit
 * test finds, and from there to the button that takes it, whose own press code (`Pressability`)
 * decides whether it was a press, measuring the box that button really has.
 */

const { execFileSync } = jest.requireActual<{ execFileSync: (file: string, args: string[], options: object) => string }>('node:child_process');
// Jest runs from the app's folder.
const APP = process.cwd();
/** The font files, by the name each system asks for a face with: iPhone its own name, Android its family and weight. */
const FONTS = Object.fromEntries(
  Object.values(faces)
    .filter(({ file }) => /\/fonts\/(allo|halant)\//.test(file))
    .flatMap(({ family, file, postScriptName, weight }) => [postScriptName, `${family} ${weight}`].map((name) => [name, `${APP}/../../${file}`]))
);

export interface Drawn {
  children: (Drawn | string)[] | null;
  props: Record<string, unknown>;
  type: string;
}
export type Point = readonly [x: number, y: number];
export type Box = readonly [x: number, y: number, width: number, height: number];

export interface Placed {
  box: Box;
  children: Placed[];
  drawn: Drawn;
  parent: Placed | null;
  style: ViewStyle & Record<string, unknown>;
}

export const wordsOf = (drawn: Drawn): string => (drawn.children ?? []).map((child) => (typeof child === 'string' ? child : wordsOf(child))).join('');

/**
 * Lays screens out, each `drawn` from the test's own render at the width it was rendered for. Boxes
 * are where things stand on the screen, with a sideways list moved by `scrolled`, and end on whole
 * pixels, `pixels` to a point.
 */
export function layOut(screens: readonly { drawn: Drawn; fontScale: number; pixels?: number; scrolled?: number; width: number }[]): Placed[] {
  let next = 0;
  const describe = (drawn: Drawn, parent: Placed | null): { placed: Placed; spec: object; id: number } => {
    next += 1;
    const id = next;
    const style = { ...(StyleSheet.flatten(drawn.props.style as never) as object) } as Placed['style'];
    // Jest's scroll view leaves out the styles the phone's own gives it and its content.
    const sideways = drawn.type === 'RCTScrollView' ? drawn.props.horizontal : parent?.drawn.type === 'RCTScrollView' && parent.drawn.props.horizontal;
    if (sideways) Object.assign(style, { flexDirection: 'row' });
    if (drawn.type === 'RCTScrollView') Object.assign(style, { overflow: 'scroll' });
    const placed: Placed = { box: [0, 0, 0, 0], children: [], drawn, parent, style };
    byId.set(id, placed);
    if (drawn.type === 'Text') return { id, placed, spec: { id, lines: drawn.props.numberOfLines, maxScale: drawn.props.maxFontSizeMultiplier, style, text: wordsOf(drawn) } };
    const children = (drawn.children ?? []).filter((child): child is Drawn => typeof child !== 'string').map((child) => describe(child, placed));
    placed.children = children.map((child) => child.placed);
    return { id, placed, spec: { children: children.map((child) => child.spec), id, style } };
  };
  const byId = new Map<number, Placed>();
  const described = screens.map(({ drawn, ...phone }) => ({ ...describe(drawn, null), phone }));
  const input = JSON.stringify({ fonts: FONTS, trees: described.map(({ phone, spec }) => ({ ...phone, root: spec })) });
  const boxes = JSON.parse(execFileSync(process.execPath, [`${APP}/src/test/layout.mjs`], { encoding: 'utf8', input, maxBuffer: 1e9 })) as Record<string, Box>[];
  for (const tree of boxes) for (const [id, box] of Object.entries(tree)) byId.get(Number(id))!.box = box;
  for (const [index, { placed }] of described.entries()) {
    const list = all(placed).find(({ drawn }) => drawn.type === 'RCTScrollView' && drawn.props.horizontal);
    for (const view of list?.children.flatMap(all) ?? []) view.box = [view.box[0] - (screens[index]!.scrolled ?? 0), view.box[1], view.box[2], view.box[3]];
  }
  return described.map(({ placed }) => placed);
}

/** Every view under `from`, itself first. */
export function all(from: Placed): Placed[] {
  return [from, ...from.children.flatMap(all)];
}

/** Whether a point is in a box. */
export const holds = ([left, top, width, height]: Box, [x, y]: Point) => x >= left && x < left + width && y >= top && y < top + height;

const clear = (colour: unknown) => colour === undefined || colour === null || colour === 'transparent';

/**
 * Whether a view is there on the phone at all. React Native leaves out one that only lays its
 * children out (`ViewShadowNode::initialize`), and a finger between those children lands on
 * whatever is behind it.
 */
function isThere({ drawn: { props, type }, style }: Placed): boolean {
  if (type !== 'View') return true;
  return (
    props.collapsable === false ||
    ['box-only', 'none'].includes((props.pointerEvents ?? style.pointerEvents) as string) ||
    Boolean(props.nativeID || props.accessible || props.testID || props.focusable || props.accessibilityElementsHidden || props.needsOffscreenAlphaCompositing) ||
    (props.importantForAccessibility ?? 'auto') !== 'auto' ||
    // Being told its size does not make a view; being told of touches does.
    Object.keys(props).some((name) => /^on(Click|Responder|StartShould|MoveShould|Touch|Pointer)/.test(name)) ||
    (style.opacity ?? 1) !== 1 ||
    style.zIndex !== undefined ||
    style.overflow === 'hidden' ||
    !clear(style.backgroundColor) ||
    Boolean(style.boxShadow || style.backgroundImage || style.borderWidth)
  );
}

/**
 * The view a finger lands on, as Android looks for it (`TouchTargetHelper`): the last drawn first,
 * a child outside its parent's box too unless the parent clips, whatever its opacity. iPhone does
 * the same but passes over what is clear.
 */
export function hit(view: Placed, at: Point): Placed | null {
  const events = (view.drawn.props.pointerEvents ?? view.style.pointerEvents ?? 'auto') as string;
  if (events === 'none') return null;
  const inside = holds(view.box, at);
  const clips = view.style.overflow === 'hidden' || view.style.overflow === 'scroll';
  if (events !== 'box-only' && (inside || !clips)) {
    for (const child of [...view.children].reverse()) {
      const found = hit(child, at);
      if (found) return found;
    }
  }
  return inside && events !== 'box-none' && isThere(view) ? view : null;
}

/** The button that takes a touch landing at `at`, if any does. */
export function taker(root: Placed, at: Point): Placed | null {
  let view = hit(root, at);
  while (view && !(view.drawn.props.onStartShouldSetResponder as (() => boolean) | undefined)?.()) view = view.parent;
  return view;
}

/**
 * A finger down at the first point, along the rest, and up at the last. `slides`: the row takes the
 * touch at the last point, as a scroll view does once a finger has moved far enough, if the button
 * lets it.
 */
export function finger(button: Placed, path: readonly Point[], { slides = false } = {}) {
  const [left, top, width, height] = button.box;
  const host = { measure: (done: (...sides: number[]) => void) => done(0, 0, width, height, left, top) };
  const { props } = button.drawn;
  const send = (name: string, [pageX, pageY]: Point) => {
    const touch = { pageX, pageY };
    (props[name] as (event: unknown) => void)({ currentTarget: host, nativeEvent: { ...touch, changedTouches: [touch], touches: name === 'onResponderRelease' ? [] : [touch] }, persist: () => undefined, target: host });
  };
  send('onResponderGrant', path[0]!);
  for (const point of path.slice(1)) send('onResponderMove', point);
  const taken = slides && (props.onResponderTerminationRequest as () => boolean)();
  send(taken ? 'onResponderTerminate' : 'onResponderRelease', path.at(-1)!);
}
