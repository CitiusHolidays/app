import { act, fireEvent, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text } from 'react-native';

import { renderWithTheme } from '@/test/render';

import { ToastProvider, useToast } from './toast';

const { readdirSync, readFileSync } = jest.requireActual<{
  readdirSync: (path: string, options: { recursive: true }) => string[];
  readFileSync: (path: string, encoding: 'utf8') => string;
}>('node:fs');

jest.mock('react-native-gesture-handler', () => {
  const { View } = jest.requireActual('react-native');
  return {
    GestureDetector: ({ children }: { children: ReactNode }) => children,
    // On Android this view ignores `pointerEvents` (its view manager has no such prop) and takes
    // every touch in its box.
    GestureHandlerRootView: (props: object) => <View {...props} pointerEvents="auto" testID="takes-every-touch" />,
    useLongPressGesture: () => ({}),
    usePanGesture: () => ({}),
  };
});

/** An element as it was drawn. */
interface Drawn {
  children: (Drawn | string)[] | null;
  props: { pointerEvents?: string; style?: unknown; testID?: string };
}
const kids = (node: Drawn) => (node.children ?? []).filter((child): child is Drawn => typeof child !== 'string');
const isCard = (node: Drawn) => /^toast-\d+$/.test(node.props.testID ?? '');

/** Every view a finger can land on, as Android looks for it, down to the toasts' cards; a gesture root counts as its card when it is only as large. */
function takers(node: Drawn): string[] {
  const { pointerEvents = 'auto', style, testID } = node.props;
  if (pointerEvents === 'none') return [];
  if (isCard(node)) return [testID!];
  const only = kids(node);
  if (testID === 'takes-every-touch' && only.length === 1 && isCard(only[0]!) && Object.keys(StyleSheet.flatten(style as never) ?? {}).length === 0) return [only[0]!.props.testID!];
  return [...(pointerEvents === 'box-none' ? [] : [`room: ${testID ?? 'a view'}`]), ...only.flatMap(takers)];
}
const onLayer = () => {
  const find = (node: Drawn): Drawn[] => (node.props.testID === 'toast-layer' ? [node] : kids(node).flatMap(find));
  return [screen.toJSON() as unknown as Drawn | Drawn[]].flat().flatMap(find).flatMap(takers);
};

function Asker() {
  const toast = useToast();
  return (
    <Pressable onPress={() => toast('Expense deleted', 'removed', { action: { label: 'Undo', onPress: () => undefined } })}>
      <Text>Delete</Text>
    </Pressable>
  );
}

describe('a finger near a toast', () => {
  it('reaches the page everywhere but on the card itself, on Android too, also while one toast replaces another', async () => {
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
    await renderWithTheme(
      <ToastProvider>
        <Asker />
      </ToastProvider>
    );
    await act(async () => fireEvent.press(screen.getByText('Delete')));
    expect(onLayer()).toEqual(['toast-1']);
    // The first is on its way out, over or under the second: it takes nothing.
    await act(async () => fireEvent.press(screen.getByText('Delete')));
    expect(onLayer()).toEqual(['toast-2']);
  });
});

describe('a gesture root', () => {
  /** A root told what to do with touches; an arrow function in a prop does not end the tag. */
  const TOLD = /<GestureHandlerRootView\b(?:=>|[^>])*?\bpointerEvents\b/;
  // Jest runs from the app's folder.
  const REPO = `${process.cwd()}/../..`;
  const files = ['apps', 'packages'].flatMap((top) =>
    readdirSync(`${REPO}/${top}`, { withFileTypes: true } as never).flatMap((entry) => {
      const { name } = entry as unknown as { name: string };
      const src = `${top}/${name}/src`;
      try {
        return readdirSync(`${REPO}/${src}`, { recursive: true }).map((path) => `${src}/${path}`);
      } catch {
        return []; // no source folder
      }
    })
  ).filter((path) => /\.tsx$/.test(path) && !/\.test\.tsx$/.test(path));

  it('is recognised when it is given pointerEvents, on one line or many', () => {
    expect('<GestureHandlerRootView pointerEvents="box-none">').toMatch(TOLD);
    expect('<GestureHandlerRootView\n  onLayout={(event) => size(event)}\n  pointerEvents="none"\n>').toMatch(TOLD);
    expect('<GestureHandlerRootView style={styles.root}>\n  <View pointerEvents="none" />').not.toMatch(TOLD);
  });

  it('is never given pointerEvents, which Android ignores: a page under it goes dead', () => {
    expect(files.filter((path) => path.startsWith('apps/customer/')).length).toBeGreaterThan(50);
    expect(files.some((path) => path.startsWith('packages/ui/'))).toBe(true);
    expect(files.filter((path) => TOLD.test(readFileSync(`${REPO}/${path}`, 'utf8')))).toEqual([]);
  });
});
