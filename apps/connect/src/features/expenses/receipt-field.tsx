import { Button, EASE_OUT, Icon, motion, PressableScale, space, Text, useAppTheme } from '@citius/ui';
import { Image } from 'expo-image';
import type { ComponentProps, ComponentRef, Ref } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Keyframe } from 'react-native-reanimated';

import type { ReceiptFile } from './outbox';

/** The cropped photo settling in where the camera button was: 0.96 to 1 as it fades, 250 ms. */
const PHOTO_IN = new Keyframe({
  0: { opacity: 0, transform: [{ scale: motion.scale.surface }] },
  100: { easing: EASE_OUT, opacity: 1, transform: [{ scale: 1 }] },
}).duration(motion.fast);

/**
 * The receipt on the new-expense form: a large camera button until there is a photo, then the
 * photo, with Retake and Library under it. `style` carries the shake when the receipt is missing;
 * `ref` reaches the block, to scroll it into view first. `invalid` (a save refused for want of a
 * photo) draws the camera button's edge in the danger colour.
 */
export function ReceiptField({
  invalid = false,
  onChoose,
  onTake,
  receipt,
  ref,
  style,
}: {
  invalid?: boolean;
  onChoose: () => void;
  onTake: () => void;
  receipt: ReceiptFile | null;
  ref?: Ref<ComponentRef<typeof View>>;
  style?: ComponentProps<typeof Animated.View>['style'];
}) {
  const theme = useAppTheme();
  const tile = [styles.tile, { backgroundColor: theme.color.inset, borderColor: invalid ? theme.color.danger : theme.color.controlBorder, borderRadius: theme.radius.inset }];
  return (
    <Animated.View ref={ref} style={[styles.stack, style]}>
      <Text accessibilityElementsHidden importantForAccessibility="no" variant="label">
        Receipt
      </Text>
      {receipt ? (
        <Animated.View entering={PHOTO_IN} style={[tile, styles.photoTile, { borderColor: theme.color.rule }]}>
          <Image
            accessibilityLabel="Receipt photo"
            contentFit="contain"
            source={{ uri: receipt.uri }}
            style={[styles.photo, { borderRadius: theme.radius.control }]}
          />
        </Animated.View>
      ) : (
        <PressableScale accessibilityHint="Opens the camera" accessibilityLabel="Take receipt photo" accessibilityRole="button" onPress={onTake} style={[tile, styles.cameraTile]}>
          <View style={[styles.cameraBadge, { backgroundColor: theme.color.card, borderColor: theme.color.border }]}>
            <Icon ios="camera" md="photo_camera" size={22} />
          </View>
          <Text variant="bodyStrong">Take receipt photo</Text>
          <Text tone="muted" variant="secondary">
            The whole receipt, flat and in focus
          </Text>
        </PressableScale>
      )}
      <View style={styles.actions}>
        {receipt ? (
          <View style={styles.action}>
            <Button label="Retake" onPress={onTake} variant="secondary" />
          </View>
        ) : null}
        <View style={styles.action}>
          <Button label={receipt ? 'Library' : 'Choose from library'} onPress={onChoose} variant="secondary" />
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  action: { flex: 1 },
  actions: { flexDirection: 'row', gap: space.sm },
  cameraBadge: { alignItems: 'center', borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, height: 48, justifyContent: 'center', width: 48 },
  cameraTile: { borderStyle: 'dashed', borderWidth: 1.5, minHeight: 168, padding: space.lg },
  photo: { aspectRatio: 3 / 4, maxHeight: 320, width: '100%' },
  photoTile: { borderStyle: 'solid', borderWidth: StyleSheet.hairlineWidth, padding: space.sm },
  stack: { gap: space.sm },
  tile: { alignItems: 'center', gap: space.sm, justifyContent: 'center' },
});
