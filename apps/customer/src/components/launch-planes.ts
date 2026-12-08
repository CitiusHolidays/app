/** How far the planes rise on their one breath while the app loads. */
const HOVER_PT = 4;

/**
 * Where a plane is drawn: its breath while the app loads (`hover`, 0–1), fading in place as the
 * launch leaves (`exit`, 0–1). It never travels on the way out (F14): only the breath, which the
 * exit takes back, moves it.
 */
export function planeFrame(exit: number, hover: number, sway: number) {
  'worklet';
  const breathe = (1 - exit) * hover;
  return {
    opacity: 1 - exit,
    transform: [{ translateX: breathe * sway }, { translateY: -breathe * HOVER_PT }],
  };
}
