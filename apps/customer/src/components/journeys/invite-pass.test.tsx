import { customerDarkTheme, customerTheme } from '@citius/ui';
import { act, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import { renderWithTheme } from '@/test/render';

import { InvitePass, PassChips } from './invite-pass';

jest.mock('@/i18n/i18n', () => {
  const { createI18n } = jest.requireActual('@/i18n/create-i18n');
  const { languageFor } = jest.requireActual('@/i18n/languages');
  const i18n = createI18n(languageFor('en'));
  return { useI18n: () => i18n };
});

type Box = { parent: Box | null; props: { style?: unknown } };
const paperOf = (text: string) => {
  let node: Box | null = screen.getByText(text) as unknown as Box;
  while (node && StyleSheet.flatten(node.props.style as never)?.boxShadow === undefined) node = node.parent;
  return StyleSheet.flatten(node?.props.style as never) as { backgroundColor?: string };
};

describe('the invite pass', () => {
  it('is a compact white pass, the whole of it the button, with no second button inside', async () => {
    await renderWithTheme(<InvitePass kind="entry" onPress={jest.fn()} />);
    expect(screen.getByRole('button', { name: 'I have an invite link' })).toBeOnTheScreen();
    expect(screen.queryByText('I have an invite link')).toBeNull();
    expect(paperOf('Joining a trip?').backgroundColor).toBe(customerTheme.color.raised);
  });

  it('is the dark pass card at night', async () => {
    await renderWithTheme(<InvitePass kind="entry" onPress={jest.fn()} />, customerDarkTheme);
    expect(paperOf('Joining a trip?').backgroundColor).toBe(customerDarkTheme.color.raised);
  });

  it('adds the filled action to a waiting invite, the one to take', async () => {
    await renderWithTheme(<InvitePass kind="waiting" onPress={jest.fn()} />);
    expect(screen.getByRole('button', { name: 'Open the invite' })).toBeOnTheScreen();
    expect(screen.getByText('Open')).toBeOnTheScreen();
  });

  it('keeps a long fact inside the pass, where large text would run it off the screen', async () => {
    await renderWithTheme(<PassChips labels={['9–16 Dec 2026 · 7 nights']} />);
    const chip = screen.getByText('9–16 Dec 2026 · 7 nights').parent;
    expect(StyleSheet.flatten(chip?.props.style as never)).toMatchObject({ maxWidth: '100%' });
  });
});

describe('a waiting invite after large text', () => {
  const window = Dimensions.get('window');
  const textSize = (fontScale: number) => act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
  afterEach(() => textSize(window.fontScale));

  it('gives its words the width that Open leaves', async () => {
    await textSize(3.1);
    await renderWithTheme(<InvitePass kind="waiting" onPress={jest.fn()} />);
    await textSize(1);
    const card = screen.getByText('Open').parent!.parent!;
    const words = card.children.at(-2) as typeof card;
    // Not `flex: 1`: the phone keeps that basis from the large text, as tall as the words were there.
    expect(StyleSheet.flatten(words.props.style)).toEqual({ flexGrow: 1, gap: 2, width: 0 });
  });
});
