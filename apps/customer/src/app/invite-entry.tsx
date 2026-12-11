import { Banner, Button, space, Text, TextField, useProblemIn, useShake } from '@citius/ui';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Screen } from '@/components/kit';
import { parseInviteToken } from '@/features/trips/model';
import { useI18n } from '@/i18n/i18n';

/**
 * For an invite link that opened in a browser: paste it here instead. The button always answers:
 * text that is not an invite link (or no text yet) shakes the field with the error haptic, and the
 * reason, with what to do about it, rises in under it (F3).
 */
export default function InviteEntry() {
  const { t } = useI18n();
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<'empty' | 'invalid' | null>(null);
  const { shake, style: shakeStyle } = useShake();
  const problemIn = useProblemIn();
  const submit = () => {
    const token = parseInviteToken(text);
    if (!token) {
      shake();
      setProblem(text.trim() ? 'invalid' : 'empty');
      return;
    }
    router.replace({ params: { token }, pathname: '/invite' });
  };
  return (
    <Screen contentInsetAdjustmentBehavior="automatic" form tabBar={false}>
      <View style={styles.page}>
        <Text tone="muted">{t('invite.enterBody')}</Text>
        <Animated.View style={shakeStyle}>
          <TextField
            autoCapitalize="none"
            autoCorrect={false}
            invalid={problem !== null}
            label={t('invite.enterLabel')}
            multiline
            onChangeText={(value) => {
              setText(value);
              setProblem(null);
            }}
            value={text}
          />
        </Animated.View>
        {problem ? (
          <Animated.View entering={problemIn} key={problem}>
            <Banner tone="danger">
              <Text accessibilityLiveRegion="polite" variant="secondary">
                {t(problem === 'empty' ? 'invite.enterEmpty' : 'invite.enterInvalid')}
              </Text>
            </Banner>
          </Animated.View>
        ) : null}
        <Button label={t('invite.open')} onPress={submit} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ page: { gap: space.lg, paddingTop: space.lg } });
