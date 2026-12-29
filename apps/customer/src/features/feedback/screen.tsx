import type { TripDetail } from '@citius/backend/customer';
import { Button, MessageScreen } from '@citius/ui';

import { useI18n } from '@/i18n/i18n';
import { closeScreen } from '@/lib/navigation';
import { useAnnounce } from '@/lib/use-announce';

import { FeedbackForm } from './form';
import { newerWords } from './draft';
import { problemShown } from './problems';
import { FeedbackSkeleton } from './skeleton';
import { Elsewhere, PhotosNotSent, Thanks } from './thanks';
import { type Feedback, useFeedback } from './use-feedback';

/** With a full stop when it has no end of its own. */
const sentence = (line: string) => (/[.!?।]$/.test(line) ? line : `${line}.`);

/** What VoiceOver is told as the page changes under it; Android reads its live regions itself. */
function spoken({ t, tn }: ReturnType<typeof useI18n>, { draft, sending, stage, unsure }: Feedback, open: boolean) {
  if (stage === 'thanks') return newerWords(draft).length ? `${t('feedback.sentTitle')}. ${t('feedback.newerTitle')}` : t('feedback.sentTitle');
  if (stage === 'elsewhere') return t('feedback.elsewhereTitle');
  if (stage === 'photosLeft') return sending ? t('feedback.photoSending') : tn('feedback.photosNotSent', draft.photos.filter((photo) => !photo.sent).length);
  if (sending?.step === 'check') return t('feedback.checking');
  if (sending?.step === 'words') return t('feedback.sendingWords');
  if (sending?.step === 'photos') {
    const photo = t('feedback.sendingPhoto', { number: sending.photo, total: sending.of });
    return sending.photo === 1 ? `${t('feedback.wordsArrived')}. ${photo}` : photo;
  }
  const shown = stage === 'form' ? problemShown({ open, problem: draft.problem, unsure }) : null;
  if (!shown) return null;
  const body = typeof shown.body === 'string' ? t(shown.body) : shown.body.text;
  return [t(shown.title), body, shown.kept ? t('feedback.keptBody') : null].filter((line) => line !== null).map(sentence).join(' ');
}

/** One trip's feedback, wherever it stands: being written, on its way, arrived, or no longer asked for. */
export function FeedbackScreen({ detail }: { detail: TripDetail }) {
  const i18n = useI18n();
  const { t } = i18n;
  const feedback = useFeedback(detail.trip.tripId, detail.feedback);
  const { draft, loaded, sending, stage } = feedback;
  useAnnounce(spoken(i18n, feedback, detail.feedback?.state === 'open'));
  if (!loaded) return <FeedbackSkeleton back={null} label={t('common.loading')} trip={detail.trip} />;
  switch (stage) {
    case 'closed':
      return (
        <MessageScreen
          actions={<Button label={t('feedback.backToTrip')} onPress={closeScreen} variant="secondary" />}
          icon={{ ios: 'lock', md: 'lock' }}
          text={t('feedback.closedBody')}
          title={t('feedback.closedTitle')}
        />
      );
    case 'elsewhere':
      return <Elsewhere detail={detail} draft={draft} onBack={closeScreen} onForget={feedback.forgetNewer} />;
    case 'photosLeft':
      return <PhotosNotSent busy={sending?.step === 'photo' ? sending.photoId : null} detail={detail} draft={draft} onBack={closeScreen} onForget={feedback.forgetNewer} onRemove={feedback.removePhoto} onRetry={(only) => void feedback.send(only)} />;
    case 'thanks':
      return <Thanks detail={detail} draft={draft} onBack={closeScreen} onForget={feedback.forgetNewer} />;
    default:
      return <FeedbackForm detail={detail} feedback={feedback} onBack={closeScreen} />;
  }
}
