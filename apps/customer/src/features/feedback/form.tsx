import type { FeedbackCategory, TripDetail } from '@citius/backend/customer';
import { Text, useAppTheme, useLargeText } from '@citius/ui';
import { type ComponentRef, type RefObject, useEffect, useRef, useState } from 'react';
import { Keyboard, type ScrollViewInstance, StyleSheet, type TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { StatusBarBackdrop } from '@/components/journeys/top-backdrop';
import { statusVeilRange, veilIn } from '@/components/status-veil';
import { CompactBar, PinnedBack } from '@/components/trip/compact-bar';
import { useTripScroll } from '@/components/trip/use-trip-scroll';
import { useI18n } from '@/i18n/i18n';

import { AnswerField } from './answer-field';
import { answerCount } from './draft';
import { Foot, FootButton, NotSent, SendingPanel } from './foot';
import { FOOT_OVERLAP } from './foot-overlap';
import { FormHeader, HEADER_GAP } from './form-header';
import { PhotoStrip } from './photo-strip';
import { PrivacyNote } from './privacy-note';
import { problemShown } from './problems';
import { QUESTIONS } from './questions';
import type { Feedback } from './use-feedback';
import { useFieldInSight } from './use-field-in-sight';

/** The bar over the page is this tall under the clock: its button, and the space above and below it. */
const BAR = 60;
/** How far the page moves before the bar is in: by then the back button at its top has met it. */
const BAR_FROM = 110;

/** The six questions in their groups, then the photos and what to leave out of them. */
function Questions({
  feedback: { addPhotos, draft, preparing, removePhoto, unreadable },
  first,
  locked,
  onAnswer,
  onField,
  onLeave,
  room,
}: {
  feedback: Feedback;
  first: RefObject<ComponentRef<typeof TextInput> | null>;
  locked: boolean;
  onAnswer: (category: FeedbackCategory, text: string) => void;
  onField: (box: ComponentRef<typeof View> | null) => void;
  onLeave: (box: ComponentRef<typeof View> | null) => void;
  room: number | null;
}) {
  const { t } = useI18n();
  return (
    <View style={styles.groups}>
      {QUESTIONS.map(({ questions, title }) => (
        <View key={title} style={styles.group}>
          <Text accessibilityRole="header" variant="section">
            {t(title)}
          </Text>
          {questions.map(({ category, label, prompt }) => (
            <AnswerField category={category} key={category} label={t(label)} locked={locked} onChange={onAnswer} onBlur={onLeave} onFocus={onField} prompt={t(prompt)} ref={category === 'overall' ? first : undefined} room={room} value={draft.comments[category]} />
          ))}
        </View>
      ))}
      <View style={styles.photos}>
        <Text accessibilityRole="header" variant="section">
          {t('feedback.photos')}
        </Text>
        <Text tone="quiet" variant="secondary">
          {t('feedback.photosHint')}
        </Text>
        <View style={styles.strip}>
          <PhotoStrip locked={locked} onAdd={() => void addPhotos()} onRemove={removePhoto} photos={draft.photos} preparing={preparing} />
        </View>
        {unreadable ? (
          <Text accessibilityLiveRegion="polite" accessibilityRole="alert" tone="danger" variant="secondary">
            {t('feedback.photoUnreadable')}
          </Text>
        ) : null}
      </View>
      <PrivacyNote />
    </View>
  );
}

/** At the foot: how the sending goes, why it did not, or the way to send. */
function FootState({ feedback: { draft, preparing, sending, unsure }, need, onBack, onSend, open }: { feedback: Feedback; need: boolean; onBack: () => void; onSend: () => void; open: boolean }) {
  const { t } = useI18n();
  if (sending && sending.step !== 'photo') return <SendingPanel sending={sending} />;
  const shown = problemShown({ open, problem: draft.problem, unsure });
  if (shown) return <NotSent onBack={onBack} onRetry={onSend} shown={shown} />;
  return (
    <>
      {need ? (
        <Text accessibilityLiveRegion="assertive" accessibilityRole="alert" style={styles.need} tone="now" variant="secondary">
          {t('feedback.needOne')}
        </Text>
      ) : null}
      <FootButton disabled={preparing} label={t('feedback.send')} onPress={onSend} />
    </>
  );
}

/** The form's six questions, its photos, and at its foot the way to send them or how that is going. */
export function FeedbackForm({ detail, feedback, onBack }: { detail: TripDetail; feedback: Feedback; onBack: () => void }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const large = useLargeText();
  const { t } = useI18n();
  const { draft, sending } = feedback;
  const { destination } = detail.trip;
  const open = detail.feedback?.state === 'open';
  const locked = sending !== null || !open;
  const [need, setNeed] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const first = useRef<ComponentRef<typeof TextInput>>(null);
  const { onScroll, onSheet, scrollY, sheetTop } = useTripScroll();
  useEffect(() => {
    sheetTop.set(BAR_FROM);
  }, [sheetTop]);
  // What lies over the end of the page's own view: the foot's fade, or the phone's own bar.
  const cover = large ? insets.bottom : FOOT_OVERLAP;
  const { inset, onDrag, onDrop, onField, onLeave, onRoom, onStill, onType, room } = useFieldInSight({ barBottom: insets.top + BAR, cover, offset: () => scrollY.get(), scroll });

  const send = () => {
    if (!feedback.unsure && !answerCount(draft.comments)) {
      setNeed(true);
      first.current?.focus();
      return;
    }
    setNeed(false);
    Keyboard.dismiss();
    void feedback.send();
  };
  const answer = (category: FeedbackCategory, text: string) => {
    if (text.trim()) setNeed(false);
    onType();
    feedback.setComment(category, text);
  };

  const foot = (
    <Foot inPage={large}>
      <FootState feedback={feedback} need={need} onBack={onBack} onSend={send} open={open} />
    </Foot>
  );

  return (
    <View style={{ backgroundColor: theme.color.paper, flex: 1 }}>
      <PinnedBack paper scrollY={scrollY} sheetTop={sheetTop} />
      <Animated.ScrollView
        contentContainerStyle={{ paddingHorizontal: theme.frame }}
        contentInsetAdjustmentBehavior="never"
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={onRoom}
        onLayout={onRoom}
        onMomentumScrollEnd={onStill}
        onScroll={onScroll}
        onScrollBeginDrag={onDrag}
        onScrollEndDrag={onDrop}
        onTouchStart={onDrop}
        ref={scroll}
        scrollEventThrottle={16}
        testID="feedback-form"
      >
        <View style={{ height: insets.top + HEADER_GAP }} />
        <FormHeader destination={destination} photo={detail.trip.cover} />
        <Questions feedback={feedback} first={first} locked={locked} onAnswer={answer} onField={onField} onLeave={onLeave} room={room} />
        {large ? foot : null}
        {/* Room for the page's end to clear what stands at the foot, or the keyboard. */}
        <View style={{ height: Math.max(large ? 0 : FOOT_OVERLAP, inset + 16) }} />
      </Animated.ScrollView>
      <StatusBarBackdrop scrollY={scrollY} stops={veilIn(statusVeilRange(HEADER_GAP))} />
      <CompactBar onSheet={onSheet} scrollY={scrollY} sheetTop={sheetTop} title={large ? destination : t('feedback.title', { destination })} />
      {large ? null : foot}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 18 },
  groups: { gap: 34, marginTop: 34 },
  need: { paddingBottom: 8 },
  photos: { gap: 8 },
  strip: { marginTop: 4 },
});
