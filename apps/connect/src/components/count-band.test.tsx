import { fireEvent, screen, within } from '@testing-library/react-native';

import type { TripPack } from '@/features/trip-pack/trip-pack';
import { darkTheme, faintWords, lightColoursDrawn, renderWithTheme } from '@/test/render';

import { CountBand } from './count-band';

type Pack = Pick<TripPack, 'batches' | 'complete' | 'roster'>;
/** People per batch id; '' is no bus. The first `here` of each are marked. */
function band(groups: Record<string, { here: number; total: number }>, { answer = '', complete = true, label = (id: string) => id } = {}) {
  const roster = Object.entries(groups).flatMap(([batchId, { total }]) =>
    Array.from({ length: total }, (_, index) => ({ batchId, batchLabel: batchId, callingStatus: '', guestType: '', id: `${batchId}_${index}`, name: 'Sample', passportStatus: '', phone: '', travelling: true, visaStatus: '' }))
  );
  const pack: Pack = { batches: Object.keys(groups).filter(Boolean).map((id) => ({ id, label: label(id) })), complete, roster };
  const presentIds = new Set(Object.entries(groups).flatMap(([batchId, { here }]) => Array.from({ length: here }, (_, index) => `${batchId}_${index}`)));
  return { count: { answer, presentIds, stopLabel: 'Gondola base' }, pack };
}
const onPress = jest.fn();
const draw = (sample: ReturnType<typeof band>, theme?: typeof darkTheme) => renderWithTheme(<CountBand {...sample} onPress={onPress} />, theme);
/** Each group's caption, whole. */
const said = (captions: string[]) => {
  const coaches = screen.getAllByTestId('band-coach');
  expect(coaches).toHaveLength(captions.length);
  captions.forEach((caption, index) => expect(coaches[index]).toHaveTextContent(caption));
};

describe('count band', () => {
  it('shows the trip’s count and every group’s own, which add up to it', async () => {
    await draw(band({ '': { here: 4, total: 6 }, K01: { here: 42, total: 42 }, K02: { here: 38, total: 42 } }, { answer: '84 of 90 here' }));
    expect(screen.getByText('84')).toBeOnTheScreen();
    expect(screen.getByText('of 90 here')).toBeOnTheScreen();
    said(['K01 all here', 'K02 38/42', 'No bus 4/6']);
    // One bar is one person, so nothing needs explaining.
    expect(screen.queryByText(/^Each bar/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Gondola base. 84 of 90 here' }));
    expect(onPress).toHaveBeenCalled();
  });

  it('never says all here over a roster that came down only in part', async () => {
    await draw(band({ K01: { here: 3, total: 3 } }, { answer: '3 of 3 here', complete: false }));
    said(['K01 3/3']);
  });

  it('gives every group’s bars one worth, at most ten bars, and says it once', async () => {
    await draw(band({ K01: { here: 8, total: 160 }, K02: { here: 7, total: 45 } }, { answer: '15 of 205 here' }));
    const bars = screen.getAllByTestId('band-coach').map((coach) => within(coach).getAllByTestId('coach-bar', { includeHiddenElements: true }).length);
    expect(bars).toEqual([8, 3]);
    expect(screen.getAllByText('Each bar is 20 people')).toHaveLength(1);
  });

  it('calls coaches as the day plan does, and a trip without batches Everyone', async () => {
    const view = await draw(band({ a: { here: 0, total: 2 }, b: { here: 0, total: 2 } }, { answer: '0 of 4 here', label: () => 'Batch' }));
    said(['Coach 1 0/2', 'Coach 2 0/2']);
    await view.unmount();
    await draw(band({ '': { here: 1, total: 2 } }, { answer: '1 of 2 here' }));
    said(['Everyone 1/2']);
  });

  it('keeps the seal for everyone here', async () => {
    await draw(band({ K01: { here: 2, total: 2 } }, { answer: 'All 2 here' }));
    expect(screen.getByText('All')).toBeOnTheScreen();
    expect(screen.getByTestId('everyone-seal', { includeHiddenElements: true })).toBeOnTheScreen();
  });

  it('is drawn from the dark tokens alone in the dark', async () => {
    await draw(band({ K01: { here: 1, total: 2 } }, { answer: '1 of 2 here' }), darkTheme);
    expect(lightColoursDrawn()).toEqual([]);
    expect(faintWords(darkTheme)).toEqual([]);
  });
});
