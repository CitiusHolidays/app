import type { DestinationPhoto } from '@citius/backend/customer';
import { SkeletonBlock, SkeletonLine, SkeletonPulse, SkeletonSection, useAppTheme } from '@citius/ui';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RoundBackButton } from '@/components/round-button';

import { FormHeader, HEADER_GAP } from './form-header';

/** The form on its way: its real top when the trip is known from the list, and a place for each question's box. `back` is the way out until then. */
export function FeedbackSkeleton({ back, label, trip }: { back: ReactNode; label: string; trip: { cover: DestinationPhoto | null; destination: string } | undefined }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const box = { borderRadius: theme.radius.inner, height: 96 };
  return (
    <View style={[styles.page, { backgroundColor: theme.color.paper, paddingHorizontal: theme.frame, paddingTop: insets.top + HEADER_GAP }]}>
      {trip ? <FormHeader back={<RoundBackButton onPaper />} destination={trip.destination} photo={trip.cover} /> : back}
      <SkeletonPulse>
        <View accessibilityLabel={label} accessible style={styles.groups}>
          {trip ? null : <SkeletonLine variant="display" width="60%" />}
          {[1, 3].map((questions) => (
            <View key={questions} style={styles.group}>
              <SkeletonSection width="50%" />
              {Array.from({ length: questions }, (_, question) => (
                <View key={question} style={styles.field}>
                  <SkeletonLine variant="bodyStrong" width="40%" />
                  <SkeletonBlock style={box} />
                </View>
              ))}
            </View>
          ))}
        </View>
      </SkeletonPulse>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 7 },
  group: { gap: 18 },
  groups: { gap: 34, marginTop: 34 },
  page: { flex: 1, overflow: 'hidden' },
});
