import { type AppTheme, face } from '@citius/ui';
import type { NativeStackNavigationOptions } from 'expo-router';

/**
 * Every native header in the stack, in the theme's scheme.
 *
 * The title's colour is set here, not left to the tint: on iOS 26 a form sheet's header (compose)
 * otherwise drew its title in the light scheme's ink on the dark ground. The header's interface
 * style follows the theme too, since the stack has no navigation theme and would take light.
 */
export function headerOptions(theme: AppTheme): NativeStackNavigationOptions {
  return {
    headerShadowVisible: false,
    headerStyle: { backgroundColor: theme.color.paper },
    headerTintColor: theme.color.ink,
    headerTitleStyle: { ...face(theme, 'semibold'), color: theme.color.ink, fontSize: theme.type.rowTitle.fontSize },
    headerUserInterfaceStyle: theme.scheme,
  };
}
