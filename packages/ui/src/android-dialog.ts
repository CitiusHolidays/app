import { type AppTheme, customerThemes, staffThemes, type ThemePair } from "./tokens";

/**
 * Android's system dialog (`Alert.alert`) in the app's colours. The config plugin in
 * `packages/ui/plugin` writes these to `values/colors.xml` (light) and `values-night/colors.xml`
 * (dark). It runs in Node at prebuild and cannot read this file, so `bun run dialog-colors` (in
 * `packages/ui`) writes them to `plugin/dialog-colors.json`, and `android-dialog.test.ts` fails
 * when that file and the tokens drift apart.
 */

/** The Android colour resource each dialog part reads, and the theme colour it takes. */
export const dialogColorRoles = {
  /** The dialog's sheet: the theme's surface (white in light, the card step in dark). */
  citius_dialog_surface: "surface",
  /** The title. */
  citius_dialog_title: "ink",
  /** The message under the title (M3's supporting text). */
  citius_dialog_body: "muted",
  /** Button text: the app's accent, Citius blue (a light step of it in the dark). */
  citius_dialog_action: "accent",
} as const satisfies Record<string, keyof AppTheme["color"]>;

export type DialogColorName = keyof typeof dialogColorRoles;
export type DialogColors = Record<DialogColorName, string>;

/** Which app's themes the plugin uses: `staff` for Connect, `customer` for the customer app. */
export type DialogPalette = "staff" | "customer";

function colorsFor(theme: AppTheme): DialogColors {
  const entries = Object.entries(dialogColorRoles).map(([name, role]) => {
    const value = theme.color[role];
    // Android colour resources are #rrggbb (or #aarrggbb); the dialog parts are all opaque tokens.
    if (!/^#[0-9a-f]{6}$/i.test(value)) {
      throw new Error(`${theme.name}: ${role} is ${value}, not an opaque #rrggbb colour`);
    }
    return [name, value.toLowerCase()];
  });
  return Object.fromEntries(entries) as DialogColors;
}

function pairFor(themes: ThemePair) {
  return { dark: colorsFor(themes.dark), light: colorsFor(themes.light) };
}

/** The dialog colours for both apps, light and dark: the content of `plugin/dialog-colors.json`. */
export function androidDialogColors(): Record<DialogPalette, { dark: DialogColors; light: DialogColors }> {
  return { customer: pairFor(customerThemes), staff: pairFor(staffThemes) };
}
