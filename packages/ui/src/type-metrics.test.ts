import { baselineDrop, capTop, displayRoom, heightsOf } from './type-metrics';
import { customerTheme, staffTheme, themeForScript } from './tokens';

/**
 * The phones' own rule, written out from React Native 0.88: Android centres the font's box in the
 * line (CustomLineHeightSpan); iOS does the same, except that a line shorter than the font's box is
 * set from the descent up (RCTAttributedTextUtils, RCTApplyBaselineOffset). A title is then moved
 * down to the middle by `Text`, so it is centred on both.
 */
it('sets two sizes of type on one baseline: each line’s baseline height over its foot', () => {
  for (const face of ['display', 'figure', 'sans'] as const) {
    const { ascent, descent } = heightsOf(face);
    const box = ascent + descent;
    // 20 points on a tight line of 1.05 times the size, and on a loose one of 2.
    const centred = (21 - box * 20) / 2 + descent * 20;
    expect(baselineDrop(face, 20, 21, 'ios')).toBeCloseTo(face === 'display' ? centred : descent * 20, 5);
    expect(baselineDrop(face, 20, 21, 'android')).toBeCloseTo(centred, 5);
    for (const os of ['ios', 'android']) expect(baselineDrop(face, 20, 40, os)).toBeCloseTo((40 - box * 20) / 2 + descent * 20, 5);
  }
});

it('finds the capitals’ top line under the top of a title’s line', () => {
  const { cap } = heightsOf('display');
  for (const os of ['ios', 'android']) expect(capTop(46, 50, os) + cap * 46 + baselineDrop('display', 46, 50, os)).toBeCloseTo(50, 5);
});

describe('room for a title on iOS (C-M1)', () => {
  const { inkBottom, inkLeft, inkRight, inkTop } = heightsOf('display');
  const titles = [customerTheme, staffTheme, themeForScript(customerTheme, 'indic')].flatMap((theme) => Object.values(theme.type).filter((role) => role.fontFamily === 'display'));

  it('holds the tallest letter and the lowest and widest Hindi marks of every title role, at any size it grows to', () => {
    for (const { fontSize, lineHeight, maxFontSizeMultiplier = 1 } of titles) {
      for (const scale of [1, maxFontSizeMultiplier]) {
        const { bottom, left, right, top } = displayRoom(fontSize, lineHeight, scale);
        // Inside its box a title still stands where iOS sets it; the box is what moves.
        const { ascent, descent } = heightsOf('display');
        const baseline = (descent * fontSize + Math.max(0, (lineHeight - (ascent + descent) * fontSize) / 2)) * scale;
        expect(lineHeight * scale - baseline + top).toBeGreaterThanOrEqual(inkTop! * fontSize * scale - 0.001);
        expect(left).toBeGreaterThanOrEqual(inkLeft! * fontSize * scale - 0.001);
        expect(right).toBeGreaterThanOrEqual(inkRight! * fontSize * scale - 0.001);
        expect(baseline + bottom).toBeGreaterThanOrEqual(inkBottom! * fontSize * scale - 0.001);
      }
    }
  });

  it('asks for none above or below where the line already has it', () => {
    expect(displayRoom(16, 40, 1)).toMatchObject({ bottom: 0, top: 0 });
  });
});
