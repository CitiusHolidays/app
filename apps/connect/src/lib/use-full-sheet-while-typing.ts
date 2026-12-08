import { useNavigation } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { KeyboardEvents } from 'react-native-keyboard-controller';

import { COMPOSE_WRITING_DETENTS } from './sheet-options';

/**
 * A form sheet with a smaller detent grows to full height as the keyboard starts to rise, so the
 * field, what is under it and the keyboard all fit; it stays full while the sheet is open, so
 * putting the keyboard away never drops what was written below the fold (iOS; Android sheets do
 * not get here, see `composeOptions`).
 */
export function useFullSheetWhileTyping() {
  const navigation = useNavigation();
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const subscription = KeyboardEvents.addListener('keyboardWillShow', () => {
      navigation.setOptions({ sheetAllowedDetents: COMPOSE_WRITING_DETENTS });
    });
    return () => subscription.remove();
  }, [navigation]);
}
