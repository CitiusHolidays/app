import { useFonts } from "expo-font";

/**
 * Written by `bun run type` from `typefaces.ts`: change it there. The web preview has no build
 * step for fonts, so it loads the embedded files at runtime, each under its PostScript name (the
 * name `faceStyle` uses off Android). A font error falls back to system type. Native builds never
 * load this file, so the fonts are not bundled twice; each file is required on its own, as the
 * packages' indexes would pull in every weight.
 */
const WEB_FACES = {
  "Allo-Regular": require("../fonts/allo/Allo-Regular.otf"),
  "Allo-Medium": require("../fonts/allo/Allo-Medium.otf"),
  "Allo-SemiBold": require("../fonts/allo/Allo-SemiBold.otf"),
  "Halant-Regular": require("../fonts/halant/Halant-Regular.ttf"),
  "NotoSansDevanagari-Regular": require("@expo-google-fonts/noto-sans-devanagari/400Regular/NotoSansDevanagari_400Regular.ttf"),
  "NotoSansDevanagari-Medium": require("@expo-google-fonts/noto-sans-devanagari/500Medium/NotoSansDevanagari_500Medium.ttf"),
  "NotoSansDevanagari-SemiBold": require("@expo-google-fonts/noto-sans-devanagari/600SemiBold/NotoSansDevanagari_600SemiBold.ttf"),
  "JetBrainsMono-Medium": require("@expo-google-fonts/jetbrains-mono/500Medium/JetBrainsMono_500Medium.ttf"),
};

export function useAppFonts() {
  const [loaded, error] = useFonts(WEB_FACES);
  return loaded || Boolean(error);
}
