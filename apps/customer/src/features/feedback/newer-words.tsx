import { Button, face, space, Surface, Text, useAppTheme } from '@citius/ui';
import { Alert, Share, StyleSheet, View } from 'react-native';

import { useI18n } from '@/i18n/i18n';
import { logEvent } from '@/lib/safe-log';

import { type FeedbackDraft, newerWords } from './draft';
import { Mark } from './mark';
import { QUESTIONS } from './questions';

const LABEL = Object.fromEntries(QUESTIONS.flatMap(({ questions }) => questions.map(({ category, label }) => [category, label])));

/**
 * Words written here that Citius does not have: which version it has, question by question, and the
 * newer words to read, to copy or share through the phone's own sheet, or to remove. They stay until
 * the traveller removes them. Nothing when Citius has all that is written.
 */
export function NewerWords({ draft, onForget }: { draft: FeedbackDraft; onForget: () => void }) {
  const theme = useAppTheme();
  const { t } = useI18n();
  const answers = newerWords(draft);
  if (!answers.length) return null;
  const written = answers.filter(({ text }) => text);
  const share = () => {
    const message = written.map(({ category, text }) => `${t(LABEL[category]!)}\n${text}`).join('\n\n');
    Share.share({ message }).catch((error: unknown) => logEvent('feedback.share-failed', error));
  };
  const forget = () =>
    Alert.alert(t('feedback.forgetTitle'), t('feedback.forgetBody'), [
      { style: 'cancel', text: t('common.cancel') },
      { onPress: onForget, style: 'destructive', text: t('feedback.remove') },
    ]);
  return (
    <Surface style={styles.card}>
      <View accessibilityLiveRegion="polite" accessible style={styles.top}>
        <Mark kind="waiting" />
        <View style={styles.grow}>
          <Text variant="bodyStrong">{t(draft.words === 'arrived' ? 'feedback.newerTitle' : 'feedback.noneSent')}</Text>
          {draft.words === 'arrived' ? (
            <Text tone="quiet" variant="secondary">
              {t('feedback.newerBody')}
            </Text>
          ) : null}
        </View>
      </View>
      {answers.map(({ category, has, text }) => (
        <View key={category} style={styles.answer}>
          <Text style={face(theme, 'semibold')} variant="label">
            {t(LABEL[category]!)}
          </Text>
          <Text selectable={Boolean(text)} tone={text ? 'ink' : 'quiet'}>
            {text || t('feedback.newerTakenOut')}
          </Text>
          {has === null ? null : (
            <Text tone="quiet" variant="secondary">
              {has ? t('feedback.newerHas', { text: has }) : t('feedback.newerHasNone')}
            </Text>
          )}
        </View>
      ))}
      <View style={styles.actions}>
        {written.length ? <Button label={t('feedback.copy')} onPress={share} /> : null}
        <Button label={t('feedback.forget')} onPress={written.length ? forget : onForget} variant="secondary" />
      </View>
    </Surface>
  );
}

const styles = StyleSheet.create({
  actions: { gap: 10 },
  answer: { gap: 2 },
  card: { gap: space.lg, marginTop: space.lg + 4 },
  grow: { flex: 1 },
  top: { flexDirection: 'row', gap: space.md },
});
