import { InstrumentSerif_400Regular } from '@expo-google-fonts/instrument-serif';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from '@expo-google-fonts/inter';
import { JetBrainsMono_500Medium } from '@expo-google-fonts/jetbrains-mono';
import { useFonts } from 'expo-font';

const FACES = {
  InstrumentSerif_400Regular,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  JetBrainsMono_500Medium,
};

/** The web preview has no build step for fonts, so it loads them (a font error falls back to system type). */
export function useAppFonts() {
  const [loaded, error] = useFonts(FACES);
  return loaded || Boolean(error);
}
