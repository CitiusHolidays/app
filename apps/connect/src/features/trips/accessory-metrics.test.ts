import { ACCESSORY_CLEARANCE, ACCESSORY_HEIGHT, DOCK_GAP, dockBottoms, guessBarTop } from './accessory-metrics';

describe('where the tab accessory docks', () => {
  it('sits one gap above the tab bar, wherever the bar starts', () => {
    // Android, gesture or 3-button navigation: the screen already ends at the bar.
    expect(dockBottoms(0, true).accessory).toBe(DOCK_GAP);
    // iOS before 26 with a home indicator: 49pt bar over a 34pt indicator.
    expect(dockBottoms(83, true).accessory).toBe(83 + DOCK_GAP);
    // iOS without a home indicator.
    expect(dockBottoms(49, true).accessory).toBe(49 + DOCK_GAP);
  });

  it('never counts the navigation bar twice on Android (the pill was 110dp up the screen)', () => {
    expect(dockBottoms(guessBarTop('android', 24), true).accessory).toBe(8);
    expect(dockBottoms(guessBarTop('android', 48), true).accessory).toBe(8);
  });

  it('first guesses the iOS bar over the home indicator', () => {
    expect(guessBarTop('ios', 34)).toBe(83);
    expect(guessBarTop('ios', 0)).toBe(49);
  });

  it('stacks the orb pill one gap above the capsule, or takes its place', () => {
    expect(dockBottoms(0, true).pill).toBe(DOCK_GAP + ACCESSORY_HEIGHT + DOCK_GAP);
    expect(dockBottoms(0, false).pill).toBe(DOCK_GAP);
    expect(dockBottoms(83, false).pill).toBe(83 + DOCK_GAP);
  });

  it('leaves room for the last block to scroll past the capsule', () => {
    const { accessory } = dockBottoms(0, true);
    expect(ACCESSORY_CLEARANCE).toBeGreaterThanOrEqual(accessory + ACCESSORY_HEIGHT);
  });
});
