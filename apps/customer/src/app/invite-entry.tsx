import { Banner, Button, space, Text, TextField, useProblemIn, useShake } from '@citius/ui';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Screen } from '@/components/kit';
import { parseInviteToken } from '@/features/trips/model';
import { useI18n } from '@/i18n/i18n';

/**
 * For an invite link that opened in a browser: paste it here instead. Text that is not an invite
 * link shakes the field with the error haptic, and the reason rises in under it (F3).
 */
export default function InviteEntry() {
  const { t } = useI18n();
  const [text, setText] = useState('');
  const [invalid, setInvalid] = useState(false);
  const { shake, style: shakeStyle } = useShake();
  const problemIn = useProblemIn();
  const submit = () => {
    const token = parseInviteToken(text);
    if (!token) {
      shake();
      setInvalid(true);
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
            label={t('invite.enterLabel')}
            multiline
            onChangeText={(value) => {
              setText(value);
              setInvalid(false);
            }}
            value={text}
          />
        </Animated.View>
        {invalid ? (
          <Animated.View entering={problemIn}>
            <Banner tone="danger">
              <Text accessibilityLiveRegion="polite" variant="secondary">
                {t('invite.enterInvalid')}
              </Text>
            </Banner>
          </Animated.View>
        ) : null}
        <Button disabled={!text.trim()} label={t('invite.open')} onPress={submit} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ page: { gap: space.lg, paddingTop: space.lg } });
