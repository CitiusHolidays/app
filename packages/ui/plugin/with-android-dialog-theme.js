/**
 * Expo config plugin: Android's system dialog (`Alert.alert`) in the app's colours, M3's shape and
 * the phone's light or dark setting. iOS is untouched.
 *
 * React Native draws `Alert.alert` with AppCompat's `AlertDialog`, which takes its theme from the
 * activity theme's `alertDialogTheme`. Neither app set one, so it fell back to AppCompat's grey
 * dialog with teal all-caps buttons. This plugin adds `Theme.Citius.Dialog` (Material 3 DayNight)
 * and points `AppTheme` at it:
 * - colours from `packages/ui/src/tokens.ts`, light in `values/colors.xml` and dark in
 *   `values-night/colors.xml` (`dialog-colors.json`, written by `bun run dialog-colors`);
 * - a 28dp corner (M3's extra-large shape) on the dialog's surface;
 * - sentence-case buttons in the app's accent;
 * - the same for the calendar date picker (`DateTimePickerAndroid`), `Theme.Citius.DatePicker`:
 *   Android's own date dialog reads `android:datePickerDialogTheme`, not `alertDialogTheme`, so
 *   without it the calendar header and the chosen day were the platform's default teal.
 *
 * Usage in app.json: `["../../packages/ui/plugin/with-android-dialog-theme.js", { "palette": "staff" }]`
 * (`staff` for Connect, `customer` for the customer app).
 */
const fs = require("node:fs");
const path = require("node:path");

const {
  AndroidConfig,
  withAndroidColors,
  withAndroidColorsNight,
  withAndroidStyles,
  withDangerousMod,
} = require("expo/config-plugins");

const dialogColors = require("./dialog-colors.json");

const DIALOG_THEME = "Theme.Citius.Dialog";
const DIALOG_PARENT = "Theme.Material3.DayNight.Dialog.Alert";
const BUTTON_STYLE = "Citius.Dialog.Button";
const TITLE_STYLE = "Citius.Dialog.Title";
const DATE_PICKER_THEME = "Theme.Citius.DatePicker";
const DATE_PICKER_BUTTON_STYLE = "Citius.DatePicker.Button";
const BACKGROUND = "citius_dialog_background";
/** M3's extra-large corner, the dialog's shape. */
const CORNER_RADIUS = "28dp";
/** AppCompat's own dialog inset, kept so the dialog is as wide as before. */
const INSET = "16dp";

/**
 * @typedef {{ name: string; parent: string; items: [name: string, value: string][] }} StyleSpec
 * @typedef {"staff" | "customer"} Palette
 */

/** @type {StyleSpec[]} The styles the plugin adds, in the order they are written. */
const DIALOG_STYLES = [
  {
    name: DIALOG_THEME,
    parent: DIALOG_PARENT,
    items: [
      // Button text and the button's pressed ripple (M3's text button reads colorPrimary).
      ["colorPrimary", "@color/citius_dialog_action"],
      ["colorSurface", "@color/citius_dialog_surface"],
      ["colorOnSurface", "@color/citius_dialog_title"],
      ["android:colorBackground", "@color/citius_dialog_surface"],
      ["android:windowBackground", `@drawable/${BACKGROUND}`],
      ["dialogCornerRadius", CORNER_RADIUS],
      // The message: AppCompat draws it in ?android:textColorPrimary.
      ["android:textColorPrimary", "@color/citius_dialog_body"],
      // The title: React Native's own title view takes ?android:windowTitleStyle.
      ["android:windowTitleStyle", `@style/${TITLE_STYLE}`],
      ["buttonBarPositiveButtonStyle", `@style/${BUTTON_STYLE}`],
      ["buttonBarNegativeButtonStyle", `@style/${BUTTON_STYLE}`],
      ["buttonBarNeutralButtonStyle", `@style/${BUTTON_STYLE}`],
    ],
  },
  {
    name: BUTTON_STYLE,
    parent: "Widget.Material3.Button.TextButton.Dialog",
    items: [
      ["android:textAllCaps", "false"],
      ["android:textColor", "@color/citius_dialog_action"],
    ],
  },
  {
    name: TITLE_STYLE,
    parent: "RtlOverlay.DialogWindowTitle.AppCompat",
    items: [["android:textColor", "@color/citius_dialog_title"]],
  },
  {
    // Android's calendar dialog: the header and the chosen day take the accent, the days the
    // title colour, on the same rounded surface as the alert dialog.
    name: DATE_PICKER_THEME,
    parent: "Theme.AppCompat.DayNight.Dialog",
    items: [
      ["colorAccent", "@color/citius_dialog_action"],
      ["android:colorAccent", "@color/citius_dialog_action"],
      ["colorControlActivated", "@color/citius_dialog_action"],
      ["android:colorBackground", "@color/citius_dialog_surface"],
      ["android:windowBackground", `@drawable/${BACKGROUND}`],
      ["android:textColorPrimary", "@color/citius_dialog_title"],
      ["android:textColorSecondary", "@color/citius_dialog_body"],
      ["android:buttonBarButtonStyle", `@style/${DATE_PICKER_BUTTON_STYLE}`],
    ],
  },
  {
    name: DATE_PICKER_BUTTON_STYLE,
    parent: "android:Widget.Material.Button.Borderless.Colored",
    items: [
      ["android:textAllCaps", "false"],
      ["android:textColor", "@color/citius_dialog_action"],
    ],
  },
];

/** What `AppTheme` gains. */
const APP_THEME_ITEMS = /** @type {[string, string][]} */ ([
  ["alertDialogTheme", `@style/${DIALOG_THEME}`],
  ["android:datePickerDialogTheme", `@style/${DATE_PICKER_THEME}`],
]);

/**
 * @param {unknown} palette
 * @returns {Palette}
 */
function assertPalette(palette) {
  if (palette !== "staff" && palette !== "customer") {
    throw new Error(`with-android-dialog-theme: palette must be "staff" or "customer", got ${JSON.stringify(palette)}`);
  }
  return palette;
}

/**
 * Adds the dialog styles to a parsed `styles.xml` and points `AppTheme` at the dialog theme.
 * Running it twice gives the same file: each added style replaces one of the same name.
 * @param {import("expo/config-plugins").AndroidConfig.Resources.ResourceXML} xml
 */
function applyDialogStyles(xml) {
  const names = new Set(DIALOG_STYLES.map((style) => style.name));
  const kept = (xml.resources.style ?? []).filter((style) => !names.has(style.$.name));
  const added = DIALOG_STYLES.map((style) => ({
    $: { name: style.name, parent: style.parent },
    item: style.items.map(([name, value]) => AndroidConfig.Resources.buildResourceItem({ name, value })),
  }));
  xml.resources.style = [...kept, ...added];
  for (const [name, value] of APP_THEME_ITEMS) {
    xml = AndroidConfig.Styles.assignStylesValue(xml, {
      add: true,
      name,
      parent: AndroidConfig.Styles.getAppThemeGroup(),
      value,
    });
  }
  return xml;
}

/**
 * Adds one appearance's dialog colours to a parsed `colors.xml`.
 * @param {import("expo/config-plugins").AndroidConfig.Resources.ResourceXML} xml
 * @param {Record<string, string>} colors
 */
function applyDialogColors(xml, colors) {
  for (const [name, value] of Object.entries(colors)) {
    xml = AndroidConfig.Colors.assignColorValue(xml, { name, value });
  }
  return xml;
}

/** The dialog's surface: the surface colour with M3's corner, inset like AppCompat's own. */
function dialogBackgroundXml() {
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    "<!-- Written by packages/ui/plugin/with-android-dialog-theme.js. -->",
    '<inset xmlns:android="http://schemas.android.com/apk/res/android"',
    `    android:insetLeft="${INSET}"`,
    `    android:insetTop="${INSET}"`,
    `    android:insetRight="${INSET}"`,
    `    android:insetBottom="${INSET}">`,
    '  <shape android:shape="rectangle">',
    `    <corners android:radius="${CORNER_RADIUS}" />`,
    '    <solid android:color="@color/citius_dialog_surface" />',
    "  </shape>",
    "</inset>",
    "",
  ].join("\n");
}

/**
 * @param {import("expo/config-plugins").ExpoConfig} config
 * @param {{ palette?: Palette }} [options]
 */
function withAndroidDialogTheme(config, options = {}) {
  const palette = assertPalette(options.palette);
  const { dark, light } = dialogColors[palette];

  config = withAndroidColors(config, (mod) => {
    mod.modResults = applyDialogColors(mod.modResults, light);
    return mod;
  });
  config = withAndroidColorsNight(config, (mod) => {
    mod.modResults = applyDialogColors(mod.modResults, dark);
    return mod;
  });
  config = withAndroidStyles(config, (mod) => {
    mod.modResults = applyDialogStyles(mod.modResults);
    return mod;
  });
  config = withDangerousMod(config, [
    "android",
    async (mod) => {
      const res = await AndroidConfig.Paths.getResourceFolderAsync(mod.modRequest.projectRoot);
      const drawable = path.join(res, "drawable");
      await fs.promises.mkdir(drawable, { recursive: true });
      await fs.promises.writeFile(path.join(drawable, `${BACKGROUND}.xml`), dialogBackgroundXml());
      return mod;
    },
  ]);
  return config;
}

module.exports = withAndroidDialogTheme;
module.exports.applyDialogColors = applyDialogColors;
module.exports.applyDialogStyles = applyDialogStyles;
module.exports.dialogBackgroundXml = dialogBackgroundXml;
module.exports.DIALOG_PARENT = DIALOG_PARENT;
module.exports.DIALOG_THEME = DIALOG_THEME;
module.exports.DATE_PICKER_THEME = DATE_PICKER_THEME;
