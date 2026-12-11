import { staffThemes } from '@citius/ui';

import { headerOptions } from './header-options';

describe('headerOptions', () => {
  it('draws the title in the dark ink, and the header in the dark style, in the dark', () => {
    const dark = staffThemes.dark;
    const options = headerOptions(dark);
    expect(options.headerTitleStyle).toEqual(expect.objectContaining({ color: dark.color.ink }));
    expect(options.headerUserInterfaceStyle).toBe('dark');
    expect(options.headerStyle).toEqual({ backgroundColor: dark.color.ground });
  });

  it('draws the title in the light ink in the light', () => {
    const light = staffThemes.light;
    const options = headerOptions(light);
    expect(options.headerTitleStyle).toEqual(expect.objectContaining({ color: light.color.ink }));
    expect(options.headerUserInterfaceStyle).toBe('light');
  });
});
