import { headerOptions } from './header-options';
import { connectThemes } from './theme';

describe('headerOptions', () => {
  it('draws the title in the dark ink, and the header in the dark style, in the dark', () => {
    const dark = connectThemes.dark;
    const options = headerOptions(dark);
    expect(options.headerTitleStyle).toEqual(expect.objectContaining({ color: dark.color.ink }));
    expect(options.headerUserInterfaceStyle).toBe('dark');
    expect(options.headerStyle).toEqual({ backgroundColor: dark.color.paper });
  });

  it('draws the title in the light ink in the light', () => {
    const light = connectThemes.light;
    const options = headerOptions(light);
    expect(options.headerTitleStyle).toEqual(expect.objectContaining({ color: light.color.ink }));
    expect(options.headerUserInterfaceStyle).toBe('light');
  });
});
