import { fireEvent, render, screen } from '@testing-library/react-native';
import { ThemeProvider } from '@citius/ui';
import { StyleSheet } from 'react-native';

import { connectThemes } from '@/lib/theme';

import { FreshnessStamp } from './freshness';

const mockSession = { online: true };
jest.mock('@/features/gate/reach', () => ({ useCanReachServer: () => mockSession.online }));

/** The box the stamp measures: the nearest view above `node` that reports its layout. */
function measured(node: ReturnType<typeof screen.getByText>) {
  let at = node.parent;
  while (at && !at.props.onLayout) at = at.parent;
  if (!at) throw new Error('no measured box');
  return at;
}

const stamp = () => (
  <ThemeProvider theme={connectThemes.light}>
    <FreshnessStamp gap={16} savedAt={Date.now()} />
  </ThemeProvider>
);

const position = (node: ReturnType<typeof measured>) => (StyleSheet.flatten(node.props.style) as { position?: string }).position;

describe('the freshness stamp’s room', () => {
  afterEach(() => {
    mockSession.online = true;
  });

  it('lays out in the flow until it is measured, so a screen opened with the pill shows it on its first frame', async () => {
    await render(stamp());
    expect(position(measured(screen.getByText(/Saved, updated/)))).toBe('relative');
  });

  it('takes what it holds out of the flow once it holds a height, so a notice arriving later measures its own height', async () => {
    const view = await render(stamp());
    fireEvent(measured(screen.getByText(/Saved, updated/)), 'layout', { nativeEvent: { layout: { height: 30 } } });
    mockSession.online = false;
    await view.rerender(stamp());
    // Left in the flow inside the room's fixed, clipping height, it would be measured 30 points at most.
    expect(position(measured(screen.getByText(/^Offline/)))).toBe('absolute');
  });
});
