import { Text, type TextProps, useAppTheme } from '@citius/ui';

/**
 * A name or title that may take two lines: `rowTitle` at the lead's line height (17/24), the
 * approved size for a name that wraps. A title held to one line stays `rowTitle` (17/21).
 */
export function WrappingTitle({ style, ...rest }: Omit<TextProps, 'variant'>) {
  const theme = useAppTheme();
  return <Text {...rest} style={[{ lineHeight: theme.type.body.lineHeight }, style]} variant="rowTitle" />;
}
