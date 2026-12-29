/**
 * Expo config plugin: Android breaks a text's lines at the width React Native measured for it. iOS
 * is untouched.
 *
 * React Native measures a text by its letters' advance widths and gives the view that width. From
 * Android 15 on, a TextView also counts ink that reaches past the advance (`useBoundsForWidth`, on
 * for an app that targets SDK 35 or later). The marks of Devanagari reach past it by up to a sixth of
 * the type size, so a Hindi text as wide as its words needed more than it was given: its last word
 * went to a second line that had no room ("ज़रूरत नहीं", not needed, read "ज़रूरत", needed), and a
 * paragraph could lose its last line. English did too, now and then ("All ready").
 *
 * React Native 0.88.1 has no setting for either side, so the app's theme turns the rule off for its
 * plain text. Text fields and the system's dialogs have styles of their own and stay as they are.
 * From 0.88.2 on React Native turns it off itself, in `ReactTextView`: drop this plugin then. The
 * test beside it fails on that day.
 *
 * Usage in app.json: `"../../packages/ui/plugin/with-android-text-width.js"`.
 */
const { AndroidConfig, withAndroidStyles } = require("expo/config-plugins");

const TEXT_STYLE = "Citius.Text";

/**
 * Adds the text style to a parsed `styles.xml` and points `AppTheme` at it. Running it twice gives
 * the same file.
 * @param {import("expo/config-plugins").AndroidConfig.Resources.ResourceXML} xml
 */
function applyTextWidth(xml) {
  const kept = (xml.resources.style ?? []).filter((style) => style.$.name !== TEXT_STYLE);
  xml.resources.style = [
    ...kept,
    {
      $: { name: TEXT_STYLE, parent: "@android:style/Widget.Material.TextView" },
      // Older phones do not know the attribute and skip it, which is what they did before.
      item: [AndroidConfig.Resources.buildResourceItem({ name: "android:useBoundsForWidth", targetApi: "35", value: "false" })],
    },
  ];
  return AndroidConfig.Styles.assignStylesValue(xml, {
    add: true,
    name: "android:textViewStyle",
    parent: AndroidConfig.Styles.getAppThemeGroup(),
    value: `@style/${TEXT_STYLE}`,
  });
}

/** @param {import("expo/config-plugins").ExpoConfig} config */
function withAndroidTextWidth(config) {
  return withAndroidStyles(config, (mod) => {
    mod.modResults = applyTextWidth(mod.modResults);
    return mod;
  });
}

module.exports = withAndroidTextWidth;
module.exports.applyTextWidth = applyTextWidth;
