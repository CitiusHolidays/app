import { useFonts } from "expo-font";

import { faces } from "./tokens";

/**
 * The web preview has no build step for fonts, so it loads the embedded files at runtime, each
 * under its PostScript name (the name `faceStyle` uses off Android). A font error falls back to
 * system type. Native builds never load this file, so the fonts are not bundled twice; each file
 * is required on its own, as the packages' indexes would pull in every weight.
 */
const WEB_FACES = {
  [faces.alloMedium.postScriptName]: require("../fonts/allo/Allo-Medium.otf"),
  [faces.alloRegular.postScriptName]: require("../fonts/allo/Allo-Regular.otf"),
  [faces.alloSemiBold.postScriptName]: require("../fonts/allo/Allo-SemiBold.otf"),
  [faces.halantSemiBold.postScriptName]: require("@expo-google-fonts/halant/600SemiBold/Halant_600SemiBold.ttf"),
  [faces.monoMedium.postScriptName]: require("@expo-google-fonts/jetbrains-mono/500Medium/JetBrainsMono_500Medium.ttf"),
  [faces.notoMedium.postScriptName]: require("@expo-google-fonts/noto-sans-devanagari/500Medium/NotoSansDevanagari_500Medium.ttf"),
  [faces.notoRegular.postScriptName]: require("@expo-google-fonts/noto-sans-devanagari/400Regular/NotoSansDevanagari_400Regular.ttf"),
  [faces.notoSemiBold.postScriptName]: require("@expo-google-fonts/noto-sans-devanagari/600SemiBold/NotoSansDevanagari_600SemiBold.ttf"),
};

export function useAppFonts() {
  const [loaded, error] = useFonts(WEB_FACES);
  return loaded || Boolean(error);
}
