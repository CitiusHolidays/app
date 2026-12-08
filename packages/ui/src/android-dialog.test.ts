import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { AndroidConfig, XML } from 'expo/config-plugins';

import withAndroidDialogTheme, {
  applyDialogColors,
  applyDialogStyles,
  DIALOG_PARENT,
  DIALOG_THEME,
  dialogBackgroundXml,
} from '../plugin/with-android-dialog-theme';
import { androidDialogColors, dialogColorRoles, type DialogColors } from './android-dialog';
import { customerThemes, staffThemes } from './tokens';

type ResourceXML = AndroidConfig.Resources.ResourceXML;

const pluginDir = join(__dirname, '..', 'plugin');
const committed = JSON.parse(readFileSync(join(pluginDir, 'dialog-colors.json'), 'utf8'));

/** WCAG 2 contrast ratio of two #rrggbb colours. */
function contrast(a: string, b: string) {
  const channel = (value: number) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = (hex: string) => {
    const n = Number.parseInt(hex.slice(1), 16);
    return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
  };
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** The styles.xml `expo prebuild` writes for both apps before any plugin of ours runs. */
const PREBUILD_STYLES = `<resources xmlns:tools="http://schemas.android.com/tools">
  <style name="AppTheme" parent="Theme.AppCompat.DayNight.NoActionBar">
    <item name="android:editTextBackground">@drawable/rn_edit_text_material</item>
    <item name="colorPrimary">@color/colorPrimary</item>
  </style>
  <style name="Theme.App.SplashScreen" parent="Theme.SplashScreen">
    <item name="postSplashScreenTheme">@style/AppTheme</item>
  </style>
</resources>`;

const parse = async (xml: string) => (await XML.parseXMLAsync(xml)) as ResourceXML;
const format = (xml: ResourceXML) => XML.format(xml);

describe('Android dialog colours', () => {
  it('match the tokens: run `bun run dialog-colors` in packages/ui after changing one', () => {
    expect(committed).toEqual(androidDialogColors());
  });

  it('take the surface, ink, muted and accent of each app, light and dark', () => {
    const colors = androidDialogColors();
    for (const [palette, themes] of [['staff', staffThemes], ['customer', customerThemes]] as const) {
      for (const scheme of ['light', 'dark'] as const) {
        const theme = themes[scheme].color;
        expect(colors[palette][scheme]).toEqual({
          citius_dialog_action: theme.accent,
          citius_dialog_body: theme.muted,
          citius_dialog_surface: scheme === 'dark' ? theme.darkRaised : theme.surface,
          citius_dialog_title: theme.ink,
        });
      }
    }
  });

  it.each([
    ['staff', staffThemes],
    ['customer', customerThemes],
  ] as const)('%s dark: the dialog stands clear of the dimmed screen behind it', (palette, themes) => {
    // Android dims the screen behind a dialog with black at 60% (the theme's backgroundDimAmount).
    const dim = (hex: string) =>
      `#${[1, 3, 5].map((at) => Math.round(Number.parseInt(hex.slice(at, at + 2), 16) * 0.4).toString(16).padStart(2, '0')).join('')}`;
    const behind = dim(themes.dark.color.ground);
    const surface = androidDialogColors()[palette].dark.citius_dialog_surface;
    expect(contrast(surface, behind)).toBeGreaterThanOrEqual(1.4);
  });

  describe.each([
    ['staff', 'light'],
    ['staff', 'dark'],
    ['customer', 'light'],
    ['customer', 'dark'],
  ] as const)('%s %s', (palette, scheme) => {
    const colors: DialogColors = androidDialogColors()[palette][scheme];
    it.each(['citius_dialog_title', 'citius_dialog_body', 'citius_dialog_action'] as const)(
      '%s reads at 4.5:1 or more on the dialog surface',
      (name) => {
        expect(contrast(colors[name], colors.citius_dialog_surface)).toBeGreaterThanOrEqual(4.5);
      },
    );
  });
});

describe('with-android-dialog-theme styles', () => {
  it('adds a Material 3 DayNight dialog theme and a date picker theme in the same colours, and points AppTheme at both', async () => {
    const out = format(applyDialogStyles(await parse(PREBUILD_STYLES)));
    expect(out).toBe(`<resources xmlns:tools="http://schemas.android.com/tools">
  <style name="AppTheme" parent="Theme.AppCompat.DayNight.NoActionBar">
    <item name="android:editTextBackground">@drawable/rn_edit_text_material</item>
    <item name="colorPrimary">@color/colorPrimary</item>
    <item name="alertDialogTheme">@style/Theme.Citius.Dialog</item>
    <item name="android:datePickerDialogTheme">@style/Theme.Citius.DatePicker</item>
  </style>
  <style name="Theme.App.SplashScreen" parent="Theme.SplashScreen">
    <item name="postSplashScreenTheme">@style/AppTheme</item>
  </style>
  <style name="Theme.Citius.Dialog" parent="Theme.Material3.DayNight.Dialog.Alert">
    <item name="colorPrimary">@color/citius_dialog_action</item>
    <item name="colorSurface">@color/citius_dialog_surface</item>
    <item name="colorOnSurface">@color/citius_dialog_title</item>
    <item name="android:colorBackground">@color/citius_dialog_surface</item>
    <item name="android:windowBackground">@drawable/citius_dialog_background</item>
    <item name="dialogCornerRadius">28dp</item>
    <item name="android:textColorPrimary">@color/citius_dialog_body</item>
    <item name="android:windowTitleStyle">@style/Citius.Dialog.Title</item>
    <item name="buttonBarPositiveButtonStyle">@style/Citius.Dialog.Button</item>
    <item name="buttonBarNegativeButtonStyle">@style/Citius.Dialog.Button</item>
    <item name="buttonBarNeutralButtonStyle">@style/Citius.Dialog.Button</item>
  </style>
  <style name="Citius.Dialog.Button" parent="Widget.Material3.Button.TextButton.Dialog">
    <item name="android:textAllCaps">false</item>
    <item name="android:textColor">@color/citius_dialog_action</item>
  </style>
  <style name="Citius.Dialog.Title" parent="RtlOverlay.DialogWindowTitle.AppCompat">
    <item name="android:textColor">@color/citius_dialog_title</item>
  </style>
  <style name="Theme.Citius.DatePicker" parent="Theme.AppCompat.DayNight.Dialog">
    <item name="colorAccent">@color/citius_dialog_action</item>
    <item name="android:colorAccent">@color/citius_dialog_action</item>
    <item name="colorControlActivated">@color/citius_dialog_action</item>
    <item name="android:colorBackground">@color/citius_dialog_surface</item>
    <item name="android:windowBackground">@drawable/citius_dialog_background</item>
    <item name="android:textColorPrimary">@color/citius_dialog_title</item>
    <item name="android:textColorSecondary">@color/citius_dialog_body</item>
    <item name="android:buttonBarButtonStyle">@style/Citius.DatePicker.Button</item>
  </style>
  <style name="Citius.DatePicker.Button" parent="android:Widget.Material.Button.Borderless.Colored">
    <item name="android:textAllCaps">false</item>
    <item name="android:textColor">@color/citius_dialog_action</item>
  </style>
</resources>`);
    expect(DIALOG_THEME).toBe('Theme.Citius.Dialog');
    expect(DIALOG_PARENT).toBe('Theme.Material3.DayNight.Dialog.Alert');
  });

  it('gives the same file when prebuild runs again over its own output', async () => {
    const once = format(applyDialogStyles(await parse(PREBUILD_STYLES)));
    const twice = format(applyDialogStyles(await parse(once)));
    expect(twice).toBe(once);
  });

  it('only refers to colours it writes in both appearances', async () => {
    const out = format(applyDialogStyles(await parse(PREBUILD_STYLES))) + dialogBackgroundXml();
    const referenced = new Set([...out.matchAll(/@color\/(citius_\w+)/g)].map((match) => match[1]));
    expect([...referenced].sort()).toEqual(Object.keys(dialogColorRoles).sort());
    for (const palette of Object.values(committed) as { dark: object; light: object }[]) {
      expect(Object.keys(palette.light).sort()).toEqual([...referenced].sort());
      expect(Object.keys(palette.dark).sort()).toEqual([...referenced].sort());
    }
  });
});

describe('with-android-dialog-theme colours and shape', () => {
  it('adds the colours beside the ones already there', async () => {
    const before = await parse('<resources>\n  <color name="colorPrimary">#023c69</color>\n</resources>');
    const out = format(applyDialogColors(before, committed.staff.dark));
    expect(out).toBe(`<resources>
  <color name="colorPrimary">#023c69</color>
  <color name="citius_dialog_surface">${committed.staff.dark.citius_dialog_surface}</color>
  <color name="citius_dialog_title">${committed.staff.dark.citius_dialog_title}</color>
  <color name="citius_dialog_body">${committed.staff.dark.citius_dialog_body}</color>
  <color name="citius_dialog_action">${committed.staff.dark.citius_dialog_action}</color>
</resources>`);
  });

  it('draws the surface with M3 corners', () => {
    const background = dialogBackgroundXml();
    expect(background).toContain('<corners android:radius="28dp" />');
    expect(background).toContain('<solid android:color="@color/citius_dialog_surface" />');
  });

  it('needs to be told which app it is for', () => {
    expect(() => withAndroidDialogTheme({ name: 'x', slug: 'x' }, {})).toThrow('palette must be "staff" or "customer"');
  });
});
