import { verticalGradient } from './gradient';

/** Where each colour sits, as the style gives it to React Native. */
function positions(colors: string[], locations?: number[]) {
  const layers = verticalGradient(colors, locations).backgroundImage as unknown as { colorStops: { positions: string[] }[] }[];
  return layers.flatMap((layer) => layer.colorStops.map((stop) => stop.positions[0]));
}

describe('verticalGradient', () => {
  it('runs top to bottom with each colour at its location', () => {
    expect(verticalGradient(['rgba(11, 16, 38, 0.55)', 'rgba(11, 16, 38, 0)', 'rgba(11, 16, 38, 0.94)'], [0, 0.42, 1])).toEqual({
      backgroundImage: [
        {
          colorStops: [
            { color: 'rgba(11, 16, 38, 0.55)', positions: ['0%'] },
            { color: 'rgba(11, 16, 38, 0)', positions: ['42%'] },
            { color: 'rgba(11, 16, 38, 0.94)', positions: ['100%'] },
          ],
          direction: 'to bottom',
          type: 'linear-gradient',
        },
      ],
    });
  });

  it('spreads the colours evenly when no locations are given', () => {
    expect(positions(['#000000', '#00000080', '#00000000'])).toEqual(['0%', '50%', '100%']);
  });

  it('keeps a fractional location without float noise', () => {
    expect(positions(['#000', '#0000', '#000'], [0, 59 / 107, 1])).toEqual(['0%', '55.14%', '100%']);
  });
});
