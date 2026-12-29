import { FEEDBACK_PHOTO_LIMIT } from '@citius/backend/customer';
import { face, Icon, PressableScale, space, Text, useAppTheme, useLargeText } from '@citius/ui';
import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, useWindowDimensions, View } from 'react-native';

import { corners } from '@/components/corners';
import { useI18n } from '@/i18n/i18n';

import type { DraftPhoto } from './draft';
import { FocusRing } from './focus-ring';
import { photoUri } from './photo-files';
import { isFinal } from './problems';

const GAP = 10;
/** A tile's shape: the plane window's own, 74 by 96 with its round corners. */
const TILE = { corner: 30 / 74, height: 96 / 74 } as const;

/** A cross: how wide it is, and how far it sticks out of its photo's corner. */
const CROSS = 32;
export const CROSS_OUT = 5;

/** Four photos to a line, or two when the words on them need the room. `inset` is what stands either side of the strip. */
function useTile(inset: number) {
  const { width } = useWindowDimensions();
  const across = useLargeText() ? 2 : 4;
  const tile = Math.floor((width - inset * 2 - GAP * (across - 1)) / across);
  return { borderRadius: Math.round(tile * TILE.corner), height: Math.round(tile * TILE.height), width: tile };
}

function Photo({ children, label, photo, size }: { children?: ReactNode; label: string; photo: DraftPhoto; size: ReturnType<typeof useTile> }) {
  const theme = useAppTheme();
  return (
    <View style={size}>
      <Image
        accessibilityLabel={label}
        accessible
        contentFit="cover"
        recyclingKey={photo.id}
        source={{ uri: photoUri(photo.name) }}
        style={[StyleSheet.absoluteFill, { backgroundColor: theme.color.fill, borderRadius: size.borderRadius }]}
        transition={0}
      />
      {children}
    </View>
  );
}

/** The photos chosen for the form, each with a way to take it out, and the tile that adds more. */
export function PhotoStrip({ locked, onAdd, onRemove, photos, preparing }: { locked: boolean; onAdd: () => void; onRemove: (id: string) => void; photos: readonly DraftPhoto[]; preparing: boolean }) {
  const theme = useAppTheme();
  const { t } = useI18n();
  const size = useTile(theme.frame);
  return (
    <View style={styles.strip}>
      {photos.map((photo, index) => (
        <Photo key={photo.id} label={t('feedback.photo', { number: index + 1 })} photo={photo} size={size}>
          {locked ? null : (
            // The ring stands right against the cross's own edge of paper, which parts the two.
            <FocusRing gap={0} radius={CROSS / 2} style={styles.remove}>
              {(focus) => (
                <PressableScale
                  {...focus}
                  accessibilityLabel={t('feedback.removePhoto', { number: index + 1 })}
                  accessibilityRole="button"
                  hitSlop={9}
                  onPress={() => onRemove(photo.id)}
                  style={[styles.removeButton, { backgroundColor: theme.scheme === 'dark' ? theme.color.light : theme.color.navy, borderColor: theme.color.paper }]}
                >
                  <Icon color={theme.scheme === 'dark' ? theme.color.navy : theme.color.onNavy} ios="xmark" md="close" size={14} />
                </PressableScale>
              )}
            </FocusRing>
          )}
        </Photo>
      ))}
      {locked || photos.length >= FEEDBACK_PHOTO_LIMIT ? null : (
        <PressableScale
          accessibilityLabel={t('feedback.addPhotos')}
          accessibilityRole="button"
          accessibilityState={{ busy: preparing, disabled: preparing }}
          disabled={preparing}
          onPress={onAdd}
          style={[size, styles.add, { backgroundColor: theme.color.raised, borderColor: theme.color.controlBorder }]}
        >
          {preparing ? <ActivityIndicator color={theme.color.link} /> : <Icon color={theme.color.link} ios="camera" md="photo_camera" size={26} />}
          <Text style={face(theme, 'semibold')} tone="link" variant="label">
            {t('feedback.add')}
          </Text>
        </PressableScale>
      )}
    </View>
  );
}

/** The photos once the words are in: those that arrived, and on each that did not, the one thing to do about it. */
export function PhotosLeft({ busy, inset, onRemove, onRetry, photos }: { busy: string | null; inset: number; onRemove: (id: string) => void; onRetry: (id: string) => void; photos: readonly DraftPhoto[] }) {
  const theme = useAppTheme();
  const { t } = useI18n();
  const size = useTile(inset);
  return (
    <View style={styles.strip}>
      {photos.map((photo, index) => {
        const number = index + 1;
        if (photo.sent) return <Photo key={photo.id} label={t('feedback.photoSent', { number })} photo={photo} size={size} />;
        const over = isFinal(photo.problem);
        const sending = busy === photo.id;
        return (
          <PressableScale
            accessibilityLabel={t(over ? 'feedback.removePhoto' : 'feedback.retryPhoto', { number })}
            accessibilityRole="button"
            accessibilityState={{ busy: sending, disabled: busy !== null }}
            disabled={busy !== null}
            key={photo.id}
            onPress={() => (over ? onRemove(photo.id) : onRetry(photo.id))}
          >
            <Photo label={t('feedback.photo', { number })} photo={photo} size={size}>
              <View style={[StyleSheet.absoluteFill, styles.over, { backgroundColor: theme.color.scrimTitle, borderRadius: size.borderRadius }]}>
                {sending ? (
                  <ActivityIndicator color={theme.color.onNavy} />
                ) : (
                  <Icon color={theme.color.onNavy} ios={over ? 'xmark' : 'arrow.clockwise'} md={over ? 'close' : 'refresh'} size={22} />
                )}
                <Text style={[face(theme, 'semibold'), styles.centred]} tone="onNavy" variant="label">
                  {t(sending ? 'feedback.photoSending' : over ? 'feedback.remove' : 'common.retry')}
                </Text>
              </View>
            </Photo>
          </PressableScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  add: { alignItems: 'center', borderWidth: 1.5, gap: space.xs, justifyContent: 'center' },
  centred: { textAlign: 'center' },
  over: { alignItems: 'center', gap: 3, justifyContent: 'center' },
  remove: { position: 'absolute', right: -CROSS_OUT, top: -CROSS_OUT },
  removeButton: { alignItems: 'center', borderRadius: corners.pill, borderWidth: 2, height: CROSS, justifyContent: 'center', width: CROSS },
  strip: { columnGap: GAP, flexDirection: 'row', flexWrap: 'wrap', rowGap: space.md },
});
