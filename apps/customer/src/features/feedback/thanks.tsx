import type { TripDetail } from '@citius/backend/customer';
import { Button, capTop, FADE_IN, PlaneGlyph, space, Surface, Text, useAppTheme, useLargeText } from '@citius/ui';
import type { ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { StatusBarBackdrop, useScrollY } from '@/components/journeys/top-backdrop';
import { WINDOW } from '@/components/journeys/window-art';
import { statusVeilRange, veilIn } from '@/components/status-veil';
import { useI18n } from '@/i18n/i18n';

import { type FeedbackDraft, newerWords, photosLeft } from './draft';
import { Mark } from './mark';
import { NewerWords } from './newer-words';
import { PhotosLeft } from './photo-strip';
import { PlaceWindow } from './place-window';
import { isFinal, PHOTO_PROBLEM } from './problems';

const PLANE = 19;
/** How far under the clock the window starts. */
const TOP = 2;

/** The window's unit: `most` where the screen has the height for it, and no more than `share` of a smaller one. */
function useUnit(most: number, share: number) {
  const { height } = useWindowDimensions();
  return Math.min(useLargeText() ? 2.6 : most, (height * share) / WINDOW.height);
}

/** The page once the words are in: the trip's window with its shade up, thanks by name, and `children`. */
function ThanksPage({ children, detail, plane, title, unit }: { children: ReactNode; detail: TripDetail; plane: boolean; title?: string; unit: number }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const name = (detail.me?.fullName ?? detail.trip.travellerName)?.trim().split(/\s+/)[0];
  const { fontSize, lineHeight } = theme.type.display;
  const { onScroll, scrollY } = useScrollY();
  return (
    <View style={{ backgroundColor: theme.color.paper, flex: 1 }}>
      <Animated.ScrollView contentContainerStyle={{ paddingHorizontal: theme.frame }} contentInsetAdjustmentBehavior="never" onScroll={onScroll} scrollEventThrottle={16}>
        <View style={{ height: insets.top + TOP }} />
        <PlaceWindow photo={detail.trip.cover} sent style={styles.window} unit={unit} />
        <Animated.View entering={FADE_IN}>
          <View style={styles.title}>
            <Text accessibilityRole="header" style={styles.name} variant="display">
              {title ?? (name ? t('feedback.thanksName', { name }) : t('feedback.thanks'))}
            </Text>
            {plane ? <PlaneGlyph height={PLANE} style={{ marginTop: capTop(fontSize, lineHeight) }} /> : null}
          </View>
          {children}
        </Animated.View>
        <View style={{ height: insets.bottom + space.xl }} />
      </Animated.ScrollView>
      <StatusBarBackdrop scrollY={scrollY} stops={veilIn(statusVeilRange(TOP))} />
    </View>
  );
}

/** All of it has arrived. Without its counts when it was sent from another phone, which this one knows nothing more of. */
export function Thanks({ detail, draft, onBack, onForget }: { detail: TripDetail; draft: FeedbackDraft; onBack: () => void; onForget: () => void }) {
  const { t, tn } = useI18n();
  const large = useLargeText();
  const newer = newerWords(draft).length > 0;
  // Smaller when there are words to read under it.
  const most = useUnit(6.4, 0.52);
  const unit = newer ? Math.min(most, 3.6) : most;
  const photos = draft.photos.filter((photo) => photo.sent).length;
  const answers = tn('feedback.answers', draft.answered);
  return (
    <ThanksPage detail={detail} plane={!large} unit={unit}>
      {draft.answered ? (
        <View accessible style={styles.count}>
          <Mark kind="done" size={16} />
          <Text style={styles.grow} tone="success" variant="secondary">
            {photos ? t('feedback.sentBoth', { answers, photos: tn('feedback.photoCount', photos) }) : t('feedback.sentAnswers', { answers })}
          </Text>
        </View>
      ) : (
        <Text style={styles.body} tone="quiet">
          {t('feedback.elsewhereShort')}
        </Text>
      )}
      <NewerWords draft={draft} onForget={onForget} />
      <View style={styles.actions}>
        <Button label={t('feedback.backToTrip')} onPress={onBack} variant={newer ? 'secondary' : 'primary'} />
      </View>
    </ThanksPage>
  );
}

/** Citius has this traveller's feedback from another phone: what was written here was not sent, and is theirs to keep. */
export function Elsewhere({ detail, draft, onBack, onForget }: { detail: TripDetail; draft: FeedbackDraft; onBack: () => void; onForget: () => void }) {
  const { t } = useI18n();
  return (
    <ThanksPage detail={detail} plane={false} title={t('feedback.elsewhereTitle')} unit={useUnit(4.6, 0.38)}>
      <Text style={styles.body} tone="quiet">
        {t(newerWords(draft).length ? 'feedback.elsewhereBody' : 'feedback.elsewhereShort')}
      </Text>
      {draft.photos.length ? (
        <Text style={styles.body} tone="quiet">
          {t('feedback.elsewherePhotos')}
        </Text>
      ) : null}
      <NewerWords draft={draft} onForget={onForget} />
      <View style={styles.actions}>
        <Button label={t('feedback.backToTrip')} onPress={onBack} variant="secondary" />
      </View>
    </ThanksPage>
  );
}

/** The words are in and some photos are not: each can be tried again alone, or all of them in one go. */
export function PhotosNotSent({ busy, detail, draft, onBack, onForget, onRemove, onRetry }: { busy: string | null; detail: TripDetail; draft: FeedbackDraft; onBack: () => void; onForget: () => void; onRemove: (id: string) => void; onRetry: (only: string | null) => void }) {
  const theme = useAppTheme();
  const { t, tn } = useI18n();
  const unit = useUnit(4.6, 0.38);
  const left = photosLeft(draft);
  const again = left.filter((photo) => !isFinal(photo.problem));
  // The reason they share, or that of the first with one: a tile has no room for its own.
  const problem = left.find((photo) => photo.problem)?.problem;
  const reason = problem?.code === 'says' ? problem.text : problem && problem.code !== 'network' ? t(PHOTO_PROBLEM[problem.code]) : tn('feedback.photosKept', left.length);
  return (
    <ThanksPage detail={detail} plane={false} unit={unit}>
      {/* With answers changed since, their own card says which ones Citius has. */}
      {newerWords(draft).length ? null : (
        <Text style={styles.body} tone="quiet">
          {t('feedback.wordsArrived')}
        </Text>
      )}
      <Surface style={styles.card}>
        <View accessibilityLiveRegion="polite" accessible style={styles.cardWords}>
          <Mark kind="waiting" />
          <View style={styles.grow}>
            <Text variant="bodyStrong">{tn('feedback.photosNotSent', left.length)}</Text>
            <Text tone="quiet" variant="secondary">
              {reason}
            </Text>
          </View>
        </View>
        <PhotosLeft busy={busy} inset={theme.frame + space.lg} onRemove={onRemove} onRetry={onRetry} photos={draft.photos} />
      </Surface>
      <NewerWords draft={draft} onForget={onForget} />
      <View style={styles.actions}>
        {again.length > 1 ? <Button disabled={busy !== null} label={t('feedback.retryAll')} onPress={() => onRetry(null)} /> : null}
        <Button label={t('feedback.backToTrip')} onPress={onBack} variant="secondary" />
      </View>
    </ThanksPage>
  );
}

const styles = StyleSheet.create({
  actions: { gap: 10, marginTop: 22 },
  body: { marginTop: space.sm },
  card: { gap: 14, marginTop: space.lg + 4 },
  cardWords: { flexDirection: 'row', gap: space.md },
  count: { alignItems: 'center', flexDirection: 'row', gap: 6, marginTop: space.md },
  grow: { flex: 1 },
  name: { alignSelf: 'flex-start', flexShrink: 1 },
  title: { alignItems: 'flex-start', flexDirection: 'row', gap: space.sm },
  window: { alignSelf: 'center', marginBottom: -22 },
});
