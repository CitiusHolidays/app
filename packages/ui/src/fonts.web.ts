import { Halant_600SemiBold } from "@expo-google-fonts/halant";
import { JetBrainsMono_500Medium } from "@expo-google-fonts/jetbrains-mono";
import {
  NotoSansDevanagari_400Regular,
  NotoSansDevanagari_500Medium,
  NotoSansDevanagari_600SemiBold,
} from "@expo-google-fonts/noto-sans-devanagari";
import { useFonts } from "expo-font";

import { faces } from "./tokens";

/**
 * The web preview has no build step for fonts, so it loads the embedded files at runtime, each
 * under its PostScript name (the name `faceStyle` uses off Android). A font error falls back to
 * system type. Native builds never load this file, so the fonts are not bundled twice.
 */
const WEB_FACES = {
  [faces.alloMedium.postScriptName]: require("../fonts/allo/Allo-Medium.otf"),
  [faces.alloRegular.postScriptName]: require("../fonts/allo/Allo-Regular.otf"),
  [faces.alloSemiBold.postScriptName]: require("../fonts/allo/Allo-SemiBold.otf"),
  [faces.halantSemiBold.postScriptName]: Halant_600SemiBold,
  [faces.monoMedium.postScriptName]: JetBrainsMono_500Medium,
  [faces.notoMedium.postScriptName]: NotoSansDevanagari_500Medium,
  [faces.notoRegular.postScriptName]: NotoSansDevanagari_400Regular,
  [faces.notoSemiBold.postScriptName]: NotoSansDevanagari_600SemiBold,
};

export function useAppFonts() {
  const [loaded, error] = useFonts(WEB_FACES);
  return loaded || Boolean(error);
}
