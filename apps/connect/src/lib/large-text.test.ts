import { isLargeText } from './large-text';

describe('isLargeText', () => {
  it("counts Android's Large (1.3, reported as 1.2999999523) and iOS xxxL (about 1.35) as large", () => {
    expect(isLargeText(Math.fround(1.3))).toBe(true);
    expect(isLargeText(1.2999999523)).toBe(true);
    expect(isLargeText(1.353)).toBe(true);
  });

  it('keeps the default and one step up side by side', () => {
    expect(isLargeText(1)).toBe(false);
    expect(isLargeText(1.15)).toBe(false);
    expect(isLargeText(1.235)).toBe(false);
  });
});
