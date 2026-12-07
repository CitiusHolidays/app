import { RoundButton } from '@citius/ui';

import { useI18n } from '@/i18n/i18n';
import { closeScreen } from '@/lib/navigation';

/**
 * The round Back (or Close) button for screens without a header: glass over a photo, card on the
 * cream ground. It leaves the screen, or goes to Journeys after a cold start from a link.
 */
export function RoundBackButton({ close, onPaper }: { close?: boolean; onPaper?: boolean }) {
  const { t } = useI18n();
  return (
    <RoundButton
      accessibilityLabel={t(close ? 'common.close' : 'common.back')}
      glass={!onPaper}
      hitSlop={8}
      icon={close ? { ios: 'xmark', md: 'close' } : { ios: 'chevron.left', md: 'arrow_back' }}
      onPress={closeScreen}
    />
  );
}
