import { useAppTheme } from '@citius/ui';

/**
 * The pull-to-refresh spinner in the scheme's colours, for a `RefreshControl`: Android draws it
 * on a disc that is white by default, iOS beside the content (over a photo, `onPhoto`, in white).
 */
export function useRefreshColours(onPhoto = false) {
  const theme = useAppTheme();
  return {
    colors: [theme.color.link],
    progressBackgroundColor: theme.color.raised,
    tintColor: onPhoto ? theme.color.onGlass : theme.color.quiet,
  };
}
