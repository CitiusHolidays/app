import { completionToast, sealInView } from './completion';

const SCREEN = { height: 700, y: 100 };

describe('headcount completion', () => {
  it('sees the seal when the count is on screen, or at least half of it is', () => {
    expect(sealInView({ height: 200, y: 120 }, SCREEN)).toBe(true);
    expect(sealInView({ height: 200, y: 0 }, SCREEN)).toBe(true);
    expect(sealInView({ height: 200, y: 650 }, SCREEN)).toBe(true);
  });

  it('does not see it once the count is scrolled away, mostly under the header, or not measured', () => {
    expect(sealInView({ height: 200, y: -400 }, SCREEN)).toBe(false);
    expect(sealInView({ height: 200, y: -10 }, SCREEN)).toBe(false);
    expect(sealInView({ height: 200, y: 900 }, SCREEN)).toBe(false);
    expect(sealInView(null, SCREEN)).toBe(false);
    expect(sealInView({ height: 200, y: 120 }, null)).toBe(false);
  });

  it('toasts the last tap only when the seal is out of sight: one message for one event', () => {
    expect(completionToast(sealInView({ height: 200, y: 120 }, SCREEN))).toBe(false);
    expect(completionToast(sealInView({ height: 200, y: -400 }, SCREEN))).toBe(true);
  });
});
